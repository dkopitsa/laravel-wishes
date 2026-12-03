import { ApiError, createId, linkUrl, parsePrice, request } from "./api.js";

const main = document.querySelector("#main");
const nav = document.querySelector("#navigation");
const modal = document.querySelector("#modal");
const notifications = document.querySelector("#notifications");
const connection = document.querySelector("#connection");
const path = location.pathname.replace(/\/$/, "") || "/";
const sharedPath = /^\/w\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const token = path.match(sharedPath)?.[1];
const dashboard = path === "/lists";
const authPage = path === "/login" || path === "/register";
const detail = token ? `/api/lists/${token}` : null;
const authChannel = "BroadcastChannel" in window ? new BroadcastChannel("wishlist-session") : null;
const rubles = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", minimumFractionDigits: 0 });
const plural = new Intl.PluralRules("ru-RU");

let session = { user: null, csrf: null };
let sessionRevision = 0;
let current;
let renderKey;
let refreshing;
let refreshQueued = false;
let source;
let retryTimer;
let noticeTimer;
let submitting = false;
const pending = new Set();

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== false && value !== null && value !== undefined) node.setAttribute(name, value === true ? "" : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child !== null && child !== undefined && child !== false) node.append(child);
  }
  return node;
}

const paragraph = (className, text) => element("p", { class: className }, text);
const mark = (symbol = "✦") => element("span", { class: "glyph", "aria-hidden": true }, symbol);
const link = (text, href, style = "") => element("a", { href, class: style }, text);

function button(text, onClick, style = "", options = {}) {
  const control = element("button", { class: `button ${style}`, type: "button", ...options }, text);
  control.addEventListener("click", () => onClick(control));
  return control;
}

function signinPath(route = "/login") {
  const returnTo = token ? path : authPage ? authDestination() : "/lists";
  return returnTo === "/lists" ? route : `${route}?next=${encodeURIComponent(returnTo)}`;
}

function authDestination() {
  const next = new URLSearchParams(location.search).get("next");
  return next && sharedPath.test(next) ? next : "/lists";
}

function countLabel(count) {
  const suffix = { one: "подарок", few: "подарка", many: "подарков", other: "подарка" };
  return `${count} ${suffix[plural.select(count)]}`;
}

function toast(message, error = false) {
  clearTimeout(noticeTimer);
  notifications.replaceChildren(paragraph(`toast${error ? " error" : ""}`, message));
  noticeTimer = setTimeout(() => notifications.replaceChildren(), 5500);
}

async function mutate(method, url, data) {
  try {
    if (!session.csrf) await refresh();
    return await request(url, { method, data, csrf: session.csrf });
  } catch (error) {
    if ([0, 401, 404, 409, 419, 500, 503].includes(error.status)) await refresh();
    throw error;
  }
}

function renderNav() {
  const currentUser = session.user;
  nav.replaceChildren(...(currentUser ? [
    link("Мои списки", "/lists", "nav-link"),
    element("span", { class: "viewer", title: currentUser.name }, currentUser.name),
    button("Выйти", async (control) => {
      control.disabled = true;
      try {
        session = await mutate("POST", "/api/logout");
        authChannel?.postMessage("session");
        location.assign(token ? path : "/");
      } catch (error) {
        control.disabled = false;
        toast(error.message, true);
      }
    }, "secondary small"),
  ] : [
    link("Войти", signinPath(), "nav-link"),
    link("Регистрация", signinPath("/register"), "button small"),
  ]));
}

function renderLanding() {
  const target = session.user ? "/lists" : "/register";
  const cta = session.user ? "Открыть мои списки →" : "Создать список желаний →";
  main.replaceChildren(
    element("section", { class: "hero" },
      element("div", { class: "hero-copy" },
        element("h1", {}, "Желания, которыми делятся"),
        paragraph("", "Соберите подарки в одном списке, отправьте ссылку близким и сохраните сюрприз."),
        link(cta, target, "button"),
      ),
      element("img", { class: "hero-art", src: "/gifts.webp", alt: "", width: 1000, height: 1000 }),
    ),
    element("section", { class: "features", "aria-label": "Возможности" },
      feature("✦", "Соберите желания", "Добавляйте идеи, цены и ссылки на товары."),
      feature("↗", "Поделитесь списком", "Отправьте друзьям одну ссылку."),
      feature("✓", "Договоритесь о подарках", "Друзья бронируют подарки, а для владельца сохраняется сюрприз."),
    ),
  );
}

function feature(symbol, heading, text) {
  return element("article", { class: "feature" },
    mark(symbol), element("div", {}, element("h2", {}, heading), paragraph("", text)));
}

function empty(heading, text, action) {
  return element("section", { class: "empty" },
    mark(), element("h2", { class: "section-title" }, heading), paragraph("", text), action);
}

function renderDashboard({ lists }) {
  const add = () => openListForm();
  main.replaceChildren(
    element("div", { class: "heading" },
      element("div", {}, element("h1", {}, "Мои списки"), paragraph("", "Идеи для праздников и подарки, которые хочется получить.")),
      button("＋ Новый список", add, "", { "data-focus": "add-list" }),
    ),
    lists.length ? element("section", { class: "grid", "aria-label": "Списки желаний" },
      lists.map((list) => element("a", { class: "card list-card", href: `/w/${list.token}` },
        mark(), element("h2", {}, list.title),
        list.description && paragraph("preserve", list.description),
        element("span", { class: "count" }, countLabel(list.count), "  ↗"),
      )),
    ) : empty("Пока здесь пусто", "Создайте первый список и добавьте в него желания."),
  );
}

function renderWishlist({ list }) {
  const buttons = [
    button("Поделиться ↗", () => share(list.token), list.owned ? "secondary" : "", { "data-focus": "share" }),
  ];
  if (list.owned) {
    buttons.push(
      button("Редактировать", () => openListForm(list), "secondary", { "data-focus": "edit-list" }),
      button("Удалить", () => confirmRemoval(list), "quiet", { "data-focus": "remove-list" }),
    );
  }
  const addGift = list.owned
    ? button("＋ Добавить подарок", () => openGiftForm(list), "", { "data-focus": "add-gift" })
    : null;

  main.replaceChildren(
    session.user && link("← Мои списки", "/lists", "back"),
    element("section", { class: "list-cover" },
      element("div", { class: "heading" },
        element("div", {},
          element("span", { class: "byline" }, list.owned ? "Ваш список" : `Список пользователя ${list.owner_name}`),
          element("h1", {}, list.title),
          list.description && paragraph("preserve", list.description),
        ),
        element("div", { class: "button-row" }, buttons),
      ),
    ),
    !session.user && list.gifts.length > 0 && element("aside", { class: "notice" },
      link("Войдите", signinPath()), " или ", link("зарегистрируйтесь", signinPath("/register")), ", чтобы забронировать подарок."),
    element("div", { class: "section-head" },
      element("div", {},
        element("h2", { class: "section-title" }, "Подарки"),
        paragraph("count", countLabel(list.gifts.length))),
      addGift,
    ),
    list.gifts.length ? element("section", { class: "grid", "aria-label": "Подарки" },
      list.gifts.map((gift) => renderGift(list, gift)),
    ) : empty("Подарков пока нет", list.owned
      ? "Добавьте первое желание, чтобы поделиться им с близкими."
      : "Загляните сюда позже, когда появятся идеи для подарков."),
  );
}

function renderGift(list, gift) {
  const image = linkUrl(gift.image_url, true);
  const external = linkUrl(gift.product_url);
  const picture = element("div", { class: "gift-image" }, element("span", { "aria-hidden": true }, "✧"));
  if (image) {
    const img = element("img", { src: image, alt: "", loading: "lazy", referrerpolicy: "no-referrer" });
    img.addEventListener("error", () => img.remove());
    picture.append(img);
  }

  let actions;
  let availability;
  if (list.owned) {
    actions = [
      button("Изменить", () => openGiftForm(list, gift), "secondary small", { "data-focus": `edit-${gift.id}` }),
      button("Удалить", () => confirmRemoval(list, gift), "quiet small danger-text", { "data-focus": `remove-${gift.id}` }),
    ];
  } else if (session.user && (gift.availability === "free" || gift.availability === "mine")) {
    const mine = gift.availability === "mine";
    if (mine) availability = element("span", { class: "badge" }, "✓ Ваша бронь");
    actions = button(mine ? "Отменить бронь" : "Забронировать", (control) => reserve(gift, control), mine ? "secondary small" : "small",
      { disabled: pending.has(gift.id), "data-focus": `reservation-${gift.id}` });
  } else if (session.user && gift.availability === "taken") {
    availability = element("span", { class: "badge taken" }, "Уже забронирован");
  }

  return element("article", { class: "card" }, picture, element("div", { class: "gift-content" },
    element("h3", {}, gift.title),
    gift.description && paragraph("preserve", gift.description),
    gift.price_kopecks !== null && paragraph("price", rubles.format(gift.price_kopecks / 100)),
    external && element("a", { class: "store-link", href: external, target: "_blank", rel: "noopener noreferrer" }, "Открыть товар ↗"),
    availability,
    actions && element("div", { class: "button-row" }, actions),
  ));
}

async function reserve(gift, control) {
  if (pending.has(gift.id)) return;
  pending.add(gift.id);
  control.disabled = true;
  const base = `${detail}/gifts/${gift.id}/reservation`;
  const cancel = gift.availability === "mine";
  try {
    await mutate(cancel ? "DELETE" : "PUT", cancel ? `${base}/${gift.reservation_id}` : base);
    toast(cancel ? "Бронь отменена." : "Подарок забронирован за вами.");
  } catch (error) {
    toast(error.message, true);
  } finally {
    pending.delete(gift.id);
    control.disabled = false;
    await refresh();
    const updated = main.querySelector(`[data-focus="reservation-${gift.id}"]`);
    if (updated) updated.disabled = false;
  }
}

async function share(shareToken) {
  const url = new URL(`/w/${shareToken}`, location.origin).href;
  try {
    await navigator.clipboard.writeText(url);
    toast("Ссылка скопирована.");
  } catch {
    const copy = field("Ссылка на список", "share-link", { value: url, readonly: true });
    const input = copy.querySelector("input");
    input.addEventListener("focus", () => input.select());
    openDialog("Поделиться списком", copy, element("div", { class: "form-actions" }, button("Готово", () => modal.close())));
    input.focus();
    input.select();
  }
}

function field(title, id, options = {}, hint = null) {
  const { multi, ...attributes } = options;
  const control = element(multi ? "textarea" : "input", {
    id, name: id, "aria-describedby": hint ? `${id}-hint` : null, ...attributes,
  });
  if (options.value !== undefined) control.value = options.value;
  return element("div", { class: "field" }, element("label", { for: id }, title), control,
    hint && element("small", { id: `${id}-hint` }, hint));
}

function form(fields, action, handle, { inDialog = false, danger = false } = {}) {
  const errorBox = element("p", { class: "form-error", role: "alert", hidden: true });
  const submit = element("button", { class: danger ? "button danger" : "button", type: "submit" }, action);
  const cancel = inDialog ? button("Отмена", () => modal.close(), "secondary") : null;
  const node = element("form", {}, element("div", { class: "fields" }, fields), errorBox,
    element("div", { class: "form-actions button-row" }, submit, cancel));
  node.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorBox.hidden = true;
    submit.disabled = true;
    if (cancel) cancel.disabled = true;
    submitting = inDialog;
    try {
      await handle(Object.fromEntries(new FormData(node)));
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
    } finally {
      submit.disabled = false;
      if (cancel) cancel.disabled = false;
      submitting = false;
    }
  });
  return node;
}

modal.addEventListener("cancel", (event) => {
  if (submitting) event.preventDefault();
});

function openDialog(heading, ...children) {
  modal.replaceChildren(element("h2", { class: "section-title", id: "modal-heading" }, heading), ...children);
  modal.showModal();
}

function contentFields(item) {
  return [
    field("Название", "title", { required: true, maxlength: 120, value: item?.title ?? "" }),
    field("Описание", "description", { multi: true, maxlength: 1000, value: item?.description ?? "" }),
  ];
}

function openListForm(list) {
  const id = createId();
  openDialog(list ? "Редактировать список" : "Новый список", form(contentFields(list), "Сохранить", async (values) => {
    if (list) {
      await mutate("PUT", detail, values);
      modal.close();
      await refresh();
      toast("Список обновлён.");
    } else {
      const result = await mutate("POST", "/api/lists", { id, ...values });
      location.assign(`/w/${result.token}`);
    }
  }, { inDialog: true }));
}

function openGiftForm(list, gift) {
  const id = createId();
  const price = gift?.price_kopecks == null ? "" : String(gift.price_kopecks / 100).replace(".", ",");
  const fields = [
    ...contentFields(gift),
    field("Цена, ₽", "price_kopecks", { inputmode: "decimal", maxlength: 12, value: price }),
    field("Ссылка на товар", "product_url", { type: "url", maxlength: 2048, value: gift?.product_url ?? "" }),
    field("Изображение", "image_url", { type: "url", maxlength: 2048, value: gift?.image_url ?? "" },
      "Прямая HTTPS-ссылка на изображение."),
  ];
  openDialog(gift ? "Редактировать подарок" : "Добавить подарок", form(fields, "Сохранить", async (values) => {
    const url = `/api/lists/${list.token}/gifts`;
    const data = { ...values, price_kopecks: parsePrice(values.price_kopecks) };
    await mutate(gift ? "PUT" : "POST", gift ? `${url}/${gift.id}` : url, gift ? data : { id, ...data });
    modal.close();
    await refresh();
    toast(gift ? "Подарок обновлён." : "Подарок добавлен.");
  }, { inDialog: true }));
}

function confirmRemoval(list, gift) {
  openDialog(gift ? "Удалить подарок?" : "Удалить список?",
    paragraph("dialog-description", gift ? `«${gift.title}» будет удалён из списка.` : `Список «${list.title}» и все его подарки будут удалены.`),
    form([], "Удалить", async () => {
      try {
        await mutate("DELETE", gift ? `${detail}/gifts/${gift.id}` : detail);
      } catch (error) {
        if (error.status !== 404) throw error;
      }
      modal.close();
      if (!gift) {
        location.assign("/lists");
      } else {
        await refresh();
        toast("Подарок удалён.");
      }
    }, { inDialog: true, danger: true }),
  );
}

function renderAuth() {
  if (session.user) {
    location.replace(authDestination());
    return;
  }
  const signup = path === "/register";
  const title = signup ? "Создать аккаунт" : "Войти";
  const nextParam = authDestination() === "/lists" ? "" : `?next=${encodeURIComponent(authDestination())}`;
  document.title = `${title} · Вишлист`;
  main.replaceChildren(element("section", { class: "auth" },
    element("h1", {}, title),
    form([
      signup && field("Имя", "name", { required: true, maxlength: 80, autocomplete: "name" }),
      field("Электронная почта", "email", { type: "email", required: true, maxlength: 254, autocomplete: "email" }),
      field("Пароль", "password", { type: "password", required: true, minlength: signup ? 12 : null,
        maxlength: 72, autocomplete: signup ? "new-password" : "current-password" }, signup ? "Минимум 12 символов." : null),
    ], title, async (values) => {
      try {
        session = await mutate("POST", signup ? "/api/register" : "/api/login", values);
      } catch (error) {
        if (!signup && error.status === 422) throw new Error("Проверьте адрес электронной почты и пароль.");
        throw error;
      }
      authChannel?.postMessage("session");
      location.assign(authDestination());
    }),
    element("p", { class: "alternate" }, signup ? "Уже есть аккаунт? " : "Ещё нет аккаунта? ",
      link(signup ? "Войти" : "Зарегистрироваться", (signup ? "/login" : "/register") + nextParam)),
  ));
}

function render(error = null) {
  const key = JSON.stringify([session.user, current, error?.status]);
  if (key === renderKey) return;
  renderKey = key;
  const focusKey = document.activeElement?.dataset.focus;
  renderNav();
  if (path === "/") {
    renderLanding();
  } else if (authPage) {
    if (error) renderRetry(error);
    else renderAuth();
  } else if (detail && current?.list) {
    document.title = `${current.list.title} · Вишлист`;
    renderWishlist(current);
  } else if (dashboard && current) {
    document.title = "Мои списки · Вишлист";
    renderDashboard(current);
  } else if (error?.status === 404 || (!dashboard && !detail)) {
    main.replaceChildren(empty("Страница недоступна", "Проверьте адрес или попросите новую ссылку.", link("На главную", "/", "button")));
  } else if (error) {
    renderRetry(error);
  }
  if (focusKey) main.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
}

function renderRetry(error) {
  main.replaceChildren(empty("Не удалось загрузить страницу", error.message, button("Повторить", () => refresh())));
}

function discardPrivateView() {
  current = undefined;
  renderKey = undefined;
  if (dashboard || detail) {
    if (modal.open) modal.close();
    main.replaceChildren(paragraph("loading", "Загружаем…"));
  }
}

async function load() {
  const started = sessionRevision;
  try {
    const nextSession = await request("/api/session");
    if (started !== sessionRevision) return;
    if (session.csrf && session.csrf !== nextSession.csrf) discardPrivateView();
    session = nextSession;
    if (dashboard && !session.user) {
      location.replace("/login");
      return;
    }
    if (dashboard || detail) {
      const next = await request(detail ?? "/api/lists");
      if (started !== sessionRevision) return;
      current = next;
      session.user = current.user;
    }
    render();
  } catch (error) {
    if (started !== sessionRevision) return;
    if (error.status === 401 && dashboard) {
      location.replace("/login");
    } else if (error.status === 404) {
      current = null;
      stopLive();
      status("");
      render(error);
    } else if (!current) {
      render(error);
    } else if (!session.user && dashboard) {
      current = null;
      location.replace("/login");
    } else {
      if (!session.user && current?.list) {
        current.list.owned = false;
        for (const gift of current.list.gifts) {
          delete gift.availability;
          delete gift.reservation_id;
        }
      }
      render();
      status("Связь прервалась · пробуем восстановить");
    }
  }
}

function refresh() {
  refreshQueued = true;
  refreshing ??= (async () => {
    while (refreshQueued) {
      refreshQueued = false;
      await load();
    }
  })().finally(() => { refreshing = undefined; });
  return refreshing;
}

function status(message) {
  connection.textContent = message;
  connection.hidden = !message;
}

function enableFallback() {
  retryTimer ??= setInterval(refresh, 6000);
}

function stopLive() {
  source?.close();
  source = undefined;
  clearInterval(retryTimer);
  retryTimer = undefined;
}

function startLive() {
  if (source || current === null || (!detail && (!dashboard || !session.user))) return;
  if (!("EventSource" in window)) {
    status("Проверяем обновления каждые 6 секунд");
    enableFallback();
    return;
  }
  const stream = new EventSource(detail ? `/api/live/${token}` : "/api/live");
  source = stream;
  let renewal = false;
  stream.addEventListener("open", () => {
    renewal = false;
    clearInterval(retryTimer);
    retryTimer = undefined;
    status("");
  });
  stream.addEventListener("change", refresh);
  stream.addEventListener("renew", () => { renewal = true; });
  stream.addEventListener("unavailable", () => {
    status("Связь прервалась · пробуем восстановить");
    enableFallback();
  });
  stream.addEventListener("error", () => {
    if (!renewal) status("Связь прервалась · пробуем восстановить");
    renewal = false;
    enableFallback();
    if (stream.readyState === EventSource.CLOSED) {
      source = undefined;
      // Some HTTP failures close EventSource without a built-in retry.
      setTimeout(() => {
        if (!document.hidden) startLive();
      }, 7000);
    }
  });
}

async function resync() {
  await refresh();
  startLive();
}

if (path === "/") render();
await resync();
if (authChannel) authChannel.onmessage = () => {
  sessionRevision += 1;
  session = { user: null, csrf: null };
  discardPrivateView();
  renderNav();
  stopLive();
  resync();
};
window.addEventListener("offline", () => status("Нет соединения"));
window.addEventListener("online", () => { stopLive(); status(""); resync(); });
window.addEventListener("pagehide", (event) => {
  stopLive();
  if (event.persisted) {
    sessionRevision += 1;
    discardPrivateView();
  }
});
window.addEventListener("pageshow", (event) => { if (event.persisted) resync(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) resync(); });
