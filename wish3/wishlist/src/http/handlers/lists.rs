use crate::models::User;
use laravel::db;
use laravel::http::sse::EventStream;
use laravel::{
    auth::{Auth, Authenticated},
    prelude::*,
};
use serde_json::{Value, json};
use std::sync::LazyLock;
use tokio::sync::broadcast;
use uuid::Uuid;

pub async fn index(auth: Auth<User>) -> laravel::Result<Json<Value>> {
    let Some(user) = auth.user().await? else {
        return Ok(Json(json!({"lists":[],"email":null})));
    };
    let uid = user.id;
    let lists: String = db::query!(
        "SELECT coalesce(json_agg(json_build_object('id',id,'title',title) ORDER BY title,id),'[]')::text
            FROM lists
            WHERE owner_id={uid}"
    )
    .scalar()
    .await?
    .or_abort(500)?;
    Ok(Json(json!({"email":user.email,"lists":decode(&lists)?})))
}
fn decode(s: &str) -> laravel::Result<Value> {
    serde_json::from_str(s).map_err(|_| laravel::abort(500))
}
#[laravel::input]
#[validate(authenticated)]
pub struct Title {
    title: String,
}
fn title(value: &str) -> laravel::Result<&str> {
    let s = value.trim();
    if s.is_empty() || s.chars().count() > 120 {
        return Err(laravel::abort_with(
            422,
            "Название должно содержать от 1 до 120 символов",
        ));
    }
    Ok(s)
}
pub async fn store(
    Authenticated(u): Authenticated<User>,
    Params(id): Params<Uuid>,
    Valid(form): Valid<Title>,
) -> laravel::Result<()> {
    let (uid, id, t) = (u.id, id.to_string(), title(&form.title)?);
    let n = db::query!(
        "INSERT INTO lists(id,owner_id,title)
            VALUES ({id},{uid},{t})
            ON CONFLICT(id) DO UPDATE SET title=lists.title
            WHERE lists.owner_id={uid}
            AND lists.title={t}"
    )
    .update()
    .await?;
    changed(n, 409)
}
pub async fn update(
    Authenticated(u): Authenticated<User>,
    Params(id): Params<String>,
    Valid(form): Valid<Title>,
) -> laravel::Result<()> {
    let (uid, t) = (u.id, title(&form.title)?);
    changed(
        db::query!("UPDATE lists SET title={t} WHERE id={id} AND owner_id={uid}")
            .update()
            .await?,
        404,
    )?;
    let _ = EVENTS.send((id, false));
    Ok(())
}
pub async fn destroy(Authenticated(u): Authenticated<User>, Params(id): Params<String>) -> laravel::Result<()> {
    let uid = u.id;
    changed(
        db::query!("DELETE FROM lists WHERE id={id} AND owner_id={uid}")
            .delete()
            .await?,
        404,
    )?;
    let _ = EVENTS.send((id, false));
    Ok(())
}
fn changed(n: u64, status: u16) -> laravel::Result<()> {
    if n == 0 { Err(laravel::abort(status)) } else { Ok(()) }
}
pub async fn show(Authenticated(u): Authenticated<User>, Params(id): Params<String>) -> laravel::Result<Json<Value>> {
    let uid = u.id;
    let row = db::query!(
        "SELECT json_build_object(
                'title', l.title,
                'owner', l.owner_id = {uid},
                'gifts', coalesce((
                    SELECT json_agg(
                        jsonb_build_object('id', g.id, 'title', g.title, 'description', g.description,
                                           'price', g.price, 'link', g.link, 'image', g.image)
                        || CASE WHEN l.owner_id = {uid} THEN jsonb_build_object()
                                ELSE jsonb_build_object('status',
                                    CASE WHEN reserved_by IS NULL THEN 'free'
                                         WHEN reserved_by = {uid} THEN 'mine'
                                         ELSE 'taken' END)
                           END ORDER BY g.title, g.id)
                    FROM gifts g WHERE g.list_id = l.id
                ), '[]')
            )::text AS data
            FROM lists l WHERE id = {id}"
    )
    .select_one()
    .await?
    .or_abort(404)?;
    Ok(Json(decode(&row.try_get::<String>("data")?)?))
}
#[laravel::input]
#[validate(authenticated)]
pub struct Gift {
    title: String,
    description: Option<String>,
    price: Option<i64>,
    link: Option<String>,
    image: Option<String>,
}
fn valid_url(s: &str) -> bool {
    s.is_empty()
        || (s.len() <= 2048
            && url::Url::parse(s).is_ok_and(|u| {
                u.scheme() == "https" && u.host().is_some() && u.username().is_empty() && u.password().is_none()
            }))
}
pub async fn gift(
    Authenticated(u): Authenticated<User>,
    Params((list, id)): Params<(String, Uuid)>,
    Valid(form): Valid<Gift>,
) -> laravel::Result<()> {
    let (uid, id, t) = (u.id, id.to_string(), title(&form.title)?);
    let description = form.description.as_deref().unwrap_or_default();
    let link = form.link.as_deref().unwrap_or_default();
    let image = form.image.as_deref().unwrap_or_default();
    let price = form.price;
    if description.chars().count() > 2000
        || price.is_some_and(|p| !(0..=99999999999).contains(&p))
        || !valid_url(link)
        || !valid_url(image)
    {
        return Err(laravel::abort_with(422, "Проверьте цену, описание и HTTPS-ссылки"));
    }
    changed(
        db::query!(
            "INSERT INTO gifts(id,list_id,title,description,price,link,image)
            SELECT {id},id,{t},{description},{price},{link},{image}
            FROM lists
            WHERE id={list}
            AND owner_id={uid}
            ON CONFLICT(id) DO UPDATE SET title=gifts.title
            WHERE gifts.list_id={list}"
        )
        .update()
        .await?,
        404,
    )?;
    let _ = EVENTS.send((list, false));
    Ok(())
}
pub async fn reserve(
    Authenticated(u): Authenticated<User>,
    Params((list, id)): Params<(String, String)>,
) -> laravel::Result<()> {
    let uid = u.id;
    changed(
        db::query!(
            "UPDATE gifts g SET reserved_by={uid}
            FROM lists l
            WHERE l.id=g.list_id
            AND l.id={list}
            AND g.id={id}
            AND l.owner_id<>{uid}
            AND (g.reserved_by IS NULL OR g.reserved_by={uid})"
        )
        .update()
        .await?,
        409,
    )?;
    let _ = EVENTS.send((list, true));
    Ok(())
}
pub async fn release(
    Authenticated(u): Authenticated<User>,
    Params((list, id)): Params<(String, String)>,
) -> laravel::Result<()> {
    let uid = u.id;
    changed(
        db::query!(
            "UPDATE gifts g SET reserved_by=NULL
            FROM lists l
            WHERE l.id=g.list_id
            AND l.id={list}
            AND g.id={id}
            AND l.owner_id<>{uid}
            AND (g.reserved_by={uid} OR g.reserved_by IS NULL)"
        )
        .update()
        .await?,
        409,
    )?;
    let _ = EVENTS.send((list, true));
    Ok(())
}

static EVENTS: LazyLock<broadcast::Sender<(String, bool)>> = LazyLock::new(|| broadcast::channel(256).0);

pub async fn events(Authenticated(u): Authenticated<User>, Params(id): Params<String>) -> laravel::Result<EventStream> {
    let uid = u.id;
    let owner: bool = db::query!("SELECT owner_id={uid} FROM lists WHERE id={id}")
        .scalar()
        .await?
        .or_abort(404)?;
    let mut rx = EVENTS.subscribe();
    Ok(EventStream::channel(async move |sender| {
        sender.send("refresh").await?;
        loop {
            match tokio::time::timeout(std::time::Duration::from_secs(15), rx.recv()).await {
                Ok(Ok((list, private))) if list != id || (private && owner) => continue,
                _ => sender.send("refresh").await?,
            }
        }
    }))
}
