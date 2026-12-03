import { useEffect, useRef, useState, type FormEvent } from 'react';
type Item = { id: string; title: string };
type Gift = Item & {
    description: string;
    link: string;
    image: string;
    price: number | null;
    status?: 'free' | 'mine' | 'taken';
};
type List = { title: string; owner: boolean; gifts: Gift[] };
type Me = { email: string | null; lists: Item[] };
async function request(path: string, method = 'GET', body?: unknown) {
    const token = decodeURIComponent(
        document.cookie
            .split('; ')
            .find((x) => x.startsWith('XSRF-TOKEN='))
            ?.slice(11) ?? '',
    );
    const response = await fetch(path, {
        method,
        cache: 'no-store',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
        body: JSON.stringify(body),
    });
    if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        const messages: Record<number, string> = {
            401: 'Войдите в аккаунт.',
            404: 'Список недоступен.',
            409: 'Подарок уже забронирован или действие недоступно.',
            419: 'Сессия истекла. Обновите страницу.',
            429: 'Слишком много попыток. Попробуйте через минуту.',
        };
        throw Object.assign(
            new Error(
                messages[response.status] ||
                    Object.values(detail.errors ?? {})
                        .flat()
                        .join(' ') ||
                    detail.message ||
                    'Не удалось сохранить изменения.',
            ),
            { status: response.status },
        );
    }
    return method === 'GET' ? response.json() : undefined;
}
export default function Welcome() {
    const id = location.pathname.split('/')[2],
        path = '/lists/' + id;
    const [me, setMe] = useState<Me | null>(null),
        [list, setList] = useState<List | null>(null),
        [register, registration] = useState(false),
        [busy, working] = useState(false),
        [message, notify] = useState(''),
        [connection, network] = useState('');
    const createId = useRef(''),
        giftId = useRef(''),
        revision = useRef(0);
    async function refresh() {
        const ticket = ++revision.current;
        try {
            const account: Me = await request('/me');
            if (ticket === revision.current) setMe(account);
            const current = id && account.email ? await request(path) : null;
            if (ticket === revision.current) {
                setMe(account);
                setList(current);
                network('');
            }
        } catch (e) {
            if (ticket === revision.current) {
                if ((e as { status: number }).status === 404) setList(null);
                network(e instanceof TypeError ? 'Нет связи. Восстанавливаем соединение…' : (e as Error).message);
            }
        }
    }
    useEffect(() => {
        void refresh();
        const timer = setInterval(() => void refresh(), 15000);
        return () => clearInterval(timer);
    }, []);
    useEffect(() => {
        if (!id || !me?.email) return;
        const stream = new EventSource(path + '/events');
        stream.addEventListener('update', () => void refresh());
        stream.onerror = () => network('Восстанавливаем соединение…');
        return () => stream.close();
    }, [me?.email, id]);
    async function act(fn: () => Promise<void>) {
        if (busy) return;
        working(true);
        notify('');
        try {
            await fn();
            await refresh();
        } catch (e) {
            notify(e instanceof TypeError ? 'Нет связи. Повторите действие.' : (e as Error).message);
        } finally {
            working(false);
        }
    }
    function submit(e: FormEvent<HTMLFormElement>, fn: (data: Record<string, string>) => Promise<void>) {
        e.preventDefault();
        const form = e.currentTarget;
        const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
        void act(async () => {
            await fn(data);
            form.reset();
        });
    }
    const nameInput = (
        <label>
            Название
            <input name="title" required maxLength={120} />
        </label>
    );
    return (
        <>
            <header>
                <a href="/">Бюро желаний</a>
                {me?.email && (
                    <button
                        disabled={busy}
                        onClick={() =>
                            act(async () => {
                                await request('/logout', 'POST');
                                location.assign('/');
                            })
                        }
                    >
                        Выйти
                    </button>
                )}
            </header>
            <main>
                <div role="status">{message || connection}</div>
                {!me ? (
                    <p>Загрузка…</p>
                ) : !me.email ? (
                    <section>
                        <h1>{register ? 'Регистрация' : 'Вход'}</h1>
                        {id && <p>Войдите, чтобы открыть подарки по приглашению.</p>}
                        <form onSubmit={(e) => submit(e, (d) => request(register ? '/register' : '/login', 'POST', d))}>
                            <label>
                                Почта
                                <input type="email" name="email" autoComplete="email" required />
                            </label>
                            <label>
                                Пароль
                                <input
                                    type="password"
                                    autoComplete={register ? 'new-password' : 'current-password'}
                                    name="password"
                                    minLength={register ? 12 : 1}
                                    required
                                />
                            </label>
                            {register && <small>Минимум 12 символов</small>}
                            <button disabled={busy}>{register ? 'Создать аккаунт' : 'Войти'}</button>
                        </form>
                        <button className="quiet" onClick={() => registration(!register)}>
                            {register ? 'Уже есть аккаунт' : 'Зарегистрироваться'}
                        </button>
                    </section>
                ) : !id ? (
                    <>
                        <h1>Мои списки</h1>
                        <form
                            onSubmit={(e) =>
                                submit(e, async (d) => {
                                    createId.current ||= crypto.randomUUID();
                                    await request('/lists/' + createId.current, 'PUT', d);
                                    location.assign('/s/' + createId.current);
                                })
                            }
                        >
                            {nameInput}
                            <button disabled={busy}>Создать список</button>
                        </form>
                        {me.lists.map((l) => (
                            <a className="row" key={l.id} href={'/s/' + l.id}>
                                {l.title} →
                            </a>
                        ))}
                    </>
                ) : list ? (
                    <>
                        <a href="/">← Мои списки</a>
                        <h1>{list.title}</h1>
                        {list.owner && (
                            <details>
                                <summary>Управление списком</summary>
                                <label>
                                    Ссылка для друзей
                                    <input readOnly value={location.href} onFocus={(e) => e.target.select()} />
                                </label>
                                <form onSubmit={(e) => submit(e, (d) => request(path, 'PATCH', d))}>
                                    <label>
                                        Новое название
                                        <input name="title" defaultValue={list.title} required maxLength={120} />
                                    </label>
                                    <button disabled={busy}>Переименовать</button>
                                </form>
                                <button
                                    className="quiet"
                                    disabled={busy}
                                    onClick={() =>
                                        confirm('Удалить список со всеми подарками?') &&
                                        act(async () => {
                                            await request(path, 'DELETE');
                                            location.assign('/');
                                        })
                                    }
                                >
                                    Удалить список
                                </button>
                            </details>
                        )}
                        <h2>Подарки</h2>
                        {!list.gifts.length && <p>Пока нет подарков.</p>}
                        <div className="grid">
                            {list.gifts.map((g) => (
                                <article key={g.id}>
                                    {g.image && (
                                        <img src={g.image} loading="lazy" referrerPolicy="no-referrer" alt="" />
                                    )}
                                    <h3>{g.title}</h3>
                                    <p>{g.description}</p>
                                    {g.price !== null && (
                                        <strong>
                                            {(g.price / 100).toLocaleString('ru-RU', {
                                                style: 'currency',
                                                currency: 'RUB',
                                            })}
                                        </strong>
                                    )}
                                    {g.link && (
                                        <a href={g.link} target="_blank" rel="noreferrer">
                                            Посмотреть в магазине ↗
                                        </a>
                                    )}
                                    {!list.owner && (
                                        <button
                                            disabled={busy || g.status === 'taken'}
                                            onClick={() =>
                                                act(() =>
                                                    request(
                                                        path + '/gifts/' + g.id + '/reservation',
                                                        g.status === 'mine' ? 'DELETE' : 'PUT',
                                                    ),
                                                )
                                            }
                                        >
                                            {g.status === 'mine'
                                                ? 'Отменить мою бронь'
                                                : g.status === 'taken'
                                                  ? 'Забронировано'
                                                  : 'Забронировать'}
                                        </button>
                                    )}
                                </article>
                            ))}
                        </div>
                        {list.owner && (
                            <details>
                                <summary>Добавить подарок</summary>
                                <form
                                    onSubmit={(e) =>
                                        submit(e, async (d) => {
                                            giftId.current ||= crypto.randomUUID();
                                            await request(path + '/gifts/' + giftId.current, 'PUT', {
                                                ...d,
                                                price: d.price ? Math.round(Number(d.price) * 100) : null,
                                            });
                                            giftId.current = '';
                                        })
                                    }
                                >
                                    {nameInput}
                                    <label>
                                        Описание
                                        <textarea name="description" maxLength={2000} />
                                    </label>
                                    <label>
                                        Цена, ₽
                                        <input type="number" step=".01" min="0" max="999999999.99" name="price" />
                                    </label>
                                    <label>
                                        Ссылка на подарок
                                        <input type="url" name="link" placeholder="https://" />
                                    </label>
                                    <label>
                                        Ссылка на изображение
                                        <input type="url" name="image" placeholder="https://" />
                                    </label>
                                    <button disabled={busy}>Добавить</button>
                                </form>
                            </details>
                        )}
                    </>
                ) : (
                    <a href="/">К моим спискам</a>
                )}
            </main>
        </>
    );
}
