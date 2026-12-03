const app = document.querySelector('#app');
const account = document.querySelector('#account');
const toast = document.querySelector('#toast');
const dialog = document.querySelector('#dialog');
const heading = document.querySelector('#modal-heading');
const modal = document.querySelector('#modal-content');
const accountChanges = typeof BroadcastChannel === 'function' ? new BroadcastChannel('juno-account') : null;

const [, route, id] = location.pathname.split('/');
const view = route === 's' && id ? 'shared' : route === 'lists' && id ? 'list' : 'home';
const endpoint = view === 'shared' ? `/api/shared/${encodeURIComponent(id)}`
  : view === 'list' ? `/api/lists/${encodeURIComponent(id)}` : '/api/lists';
const currency = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' });
const plural = new Intl.PluralRules('ru');
let user = null;
let snapshot = null;
let rendered = '';
let source;
let retry;
let toastTimer;
let connection = '';
let generation = 0;
let loading = false;
let reloadAgain = false;

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function node(tag, attrs = {}, ...children) {
  const item = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined) item.setAttribute(key, value);
  }
  item.append(...children.filter(value => value !== null && value !== undefined));
  return item;
}

function button(label, type, action, attrs = {}) {
  const element = node('button', { type: 'button', class: `button ${type}`, ...attrs }, label);
  element.addEventListener('click', action);
  return element;
}

function link(label, href, css = 'button outline') {
  return node('a', { class: css, href }, label);
}

function message(text, isError = false) {
  clearTimeout(toastTimer);
  toast.classList.toggle('error', isError);
  toast.hidden = false;
  toast.textContent = text;
  toastTimer = setTimeout(() => { toast.hidden = true; }, isError ? 7000 : 3500);
}

function csrfCookie() {
  const entry = document.cookie.split('; ').find(part => part.startsWith('XSRF-TOKEN='));
  return entry ? decodeURIComponent(entry.slice('XSRF-TOKEN='.length)) : '';
}

const statusText = {
  401: 'Войдите в аккаунт, чтобы продолжить.',
  404: 'Список или подарок недоступен.',
  419: 'Сессия устарела. Попробуйте ещё раз.',
  429: 'Слишком много запросов. Подождите и попробуйте снова.',
};

async function request(path, { method = 'GET', data, key } = {}) {
  const headers = { Accept: 'application/json' };
  if (method !== 'GET') {
    headers['X-XSRF-TOKEN'] = csrfCookie();
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    if (key) headers['Idempotency-Key'] = key;
  }
  let response;
  try {
    response = await fetch(path, {
      method, headers, body: data === undefined ? undefined : JSON.stringify(data),
      credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new RequestError(0, 'Нет ответа от сервера. Проверьте соединение и повторите.');
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const text = (response.status === 401 && payload?.message)
      || statusText[response.status]
      || (response.status < 500 && payload?.message)
      || 'Сервис временно недоступен. Попробуйте ещё раз.';
    throw new RequestError(response.status, text);
  }
  if (payload === null) throw new RequestError(502, 'Сервер вернул неожиданный ответ.');
  return payload;
}

function requestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function write(path, method, data, key) {
  try {
    return await request(path, { method, data, key });
  } catch (error) {
    if (error.status === 419) {
      const current = (await request('/api/session')).user;
      if (current?.id !== user?.id) {
        setUser(current);
        await startView();
        throw new RequestError(401, 'Аккаунт изменился. Откройте действие заново.');
      }
      return request(path, { method, data, key });
    }
    if (key && (error.status === 0 || error.status >= 500)) {
      await new Promise(resolve => setTimeout(resolve, 500));
      return request(path, { method, data, key });
    }
    throw error;
  }
}

function setUser(next) {
  user = next;
  renderAccount();
}

function renderAccount() {
  account.replaceChildren(...(user ? [
    node('span', { class: 'account-name' }, user.name),
    ...(view === 'home' ? [] : [link('Мои списки', '/', 'button muted small')]),
    button('Выйти', 'outline small', () => confirmAction('Выйти из аккаунта?', '', 'Выйти', async () => {
      const result = await write('/api/logout', 'POST');
      setUser(result.user);
      accountChanges?.postMessage('changed');
      if (view === 'list') location.assign('/');
      else await startView();
    })),
  ] : [
    button('Войти', 'muted small', () => authForm(false)),
    button('Регистрация', 'primary small', () => authForm(true)),
  ]));
}

function pill() {
  return node('span', { class: 'live', 'data-live': '', 'aria-live': 'polite' });
}

function setConnection(next) {
  connection = next;
  document.querySelectorAll('[data-live]').forEach(label => {
    label.textContent = next;
    label.classList.toggle('online', next === 'Обновляется автоматически');
    label.hidden = !next;
  });
}

function sectionHeader(title, ...extra) {
  return node('div', { class: 'section-head' }, node('h2', {}, title), ...extra);
}

function giftCount(count) {
  const word = { one: 'подарок', few: 'подарка', many: 'подарков', other: 'подарка' }[plural.select(count)];
  return `${count} ${word}`;
}

function home() {
  const action = user ? () => editList() : () => authForm(true);
  const hero = node('section', { class: 'hero' },
    node('div', { class: 'hero-copy' },
      node('h1', {}, user ? 'Ваши списки желаний' : 'Подарки, которых ждут'),
      node('p', {}, user
        ? 'Соберите идеи для подарков и поделитесь списком с близкими.'
        : 'Соберите желания в одном месте, поделитесь ссылкой и оставьте друзьям возможность сохранить сюрприз.'),
      button(user ? '＋ Создать список' : 'Создать свой список', 'primary', action)),
    node('div', { class: 'hero-art', 'aria-hidden': 'true' },
      node('span', { class: 'spark first' }, '✦'),
      node('div', { class: 'gift-art' }, node('span', { class: 'ribbon' }), node('span', { class: 'ribbon other' })),
      node('span', { class: 'spark second' }, '✦')));
  if (!user) {
    return [hero, node('section', { class: 'guide' }, sectionHeader('Как это работает'),
      node('div', { class: 'guide-grid' },
        node('div', {}, node('strong', {}, 'Соберите идеи'), node('p', {}, 'Добавьте подарки, ссылки на магазины, цены и фото.')),
        node('div', {}, node('strong', {}, 'Поделитесь ссылкой'), node('p', {}, 'Друзья увидят список сразу. Для брони им понадобится аккаунт.')),
        node('div', {}, node('strong', {}, 'Сохраните сюрприз'), node('p', {}, 'Друзья видят, какие подарки уже заняты. Для владельца статус брони скрыт.'))))];
  }
  const items = snapshot?.lists ?? [];
  const cards = items.map(list => node('a', { class: 'list-card', href: `/lists/${list.id}` },
    node('h3', {}, list.title),
    list.description ? node('p', {}, list.description) : null,
    node('div', { class: 'card-foot' }, giftCount(list.gift_count), node('span', { class: 'card-arrow', 'aria-hidden': 'true' }, '↗'))));
  return [hero, node('section', {}, sectionHeader('Мои списки', pill()), cards.length
    ? node('div', { class: 'cards' }, ...cards)
    : node('div', { class: 'empty' }, node('strong', {}, 'Списков пока нет'),
      node('p', {}, 'Создайте первый список и добавьте подарки.')))];
}

function safeUrl(value, image = false) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || (!image && url.protocol === 'http:'))
      && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function giftCard(gift, list) {
  const placeholder = node('span', { 'aria-hidden': 'true' }, '✦');
  const picture = node('div', { class: 'gift-picture' }, placeholder);
  const image = safeUrl(gift.image_url, true);
  if (image) {
    const img = node('img', { alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', () => img.remove(), { once: true });
    img.src = image;
    picture.append(img);
  }
  const product = safeUrl(gift.product_url);
  const actions = node('div', { class: 'gift-actions row' });
  if (product) actions.append(node('a', {
    class: 'button outline small', href: product, target: '_blank', rel: 'noopener noreferrer',
  }, 'В магазин ↗'));
  let status;
  if (list.is_owner) {
    actions.append(button('Изменить', 'outline small', () => editGift(list, gift)));
  } else if (gift.reservation === 'mine') {
    status = node('span', { class: 'badge' }, 'Ваша бронь');
    actions.append(button('Отменить бронь', 'outline small', () => changeReservation(gift, false)));
  } else if (gift.reservation === 'taken') {
    status = node('span', { class: 'badge taken' }, 'Забронирован');
  } else if (gift.reservation === 'available') {
    actions.append(button('Забронировать', 'primary small', () => changeReservation(gift, true)));
  }
  return node('article', { class: 'gift-card' }, picture, node('div', { class: 'gift-details' },
    node('h3', {}, gift.title),
    gift.description ? node('p', {}, gift.description) : null,
    gift.price_kopecks == null ? null : node('p', { class: 'price' }, currency.format(gift.price_kopecks / 100)),
    status, actions.childElementCount ? actions : null));
}

function listPage(list) {
  const ownerActions = list.is_owner ? node('div', { class: 'row' },
    button('＋ Добавить подарок', 'primary', () => editGift(list)),
    button('Поделиться', 'outline', () => shareList(list)),
    button('Изменить список', 'outline', () => editList(list))) : null;
  const invitation = !list.is_owner && !user && list.gifts.length ? node('div', { class: 'empty' },
    node('p', {}, 'Войдите, чтобы проверить доступность подарков и забронировать один из них.'),
    button('Войти', 'outline', () => authForm(false))) : null;
  return [
    link(user ? '← Мои списки' : '← Главная', '/', 'back'),
    node('section', { class: 'list-head' },
      node('p', { class: 'owner-line' }, list.is_owner ? 'Ваш список' : `Список от ${list.owner_name}`),
      node('h1', { class: 'list-title' }, list.title),
      list.description ? node('p', {}, list.description) : null,
      ownerActions),
    node('section', {}, sectionHeader('Подарки', pill()),
      list.gifts.length ? node('div', { class: 'cards' }, ...list.gifts.map(gift => giftCard(gift, list)))
        : node('div', { class: 'empty' }, node('p', {}, 'В этом списке пока нет подарков.'))),
    invitation ? node('section', { class: 'guide' }, invitation) : null,
  ].filter(Boolean);
}

function paint(force = false) {
  const key = JSON.stringify([user?.id, snapshot]);
  if (!force && rendered === key) return;
  const active = document.activeElement;
  const buttons = [...app.querySelectorAll('button, a')];
  const focusIndex = buttons.indexOf(active);
  rendered = key;
  app.replaceChildren(...(view === 'home' ? home() : listPage(snapshot)));
  setConnection(connection);
  if (focusIndex >= 0 && !dialog.open) {
    const next = [...app.querySelectorAll('button, a')][focusIndex];
    if (next?.textContent === active.textContent) next.focus({ preventScroll: true });
  }
}

function problem(title, description, ...actions) {
  rendered = '';
  app.replaceChildren(node('section', { class: 'error-panel' }, node('h1', {}, title),
    node('p', {}, description), node('div', { class: 'row' }, ...actions)));
}

function stopLive() {
  source?.close();
  source = undefined;
  clearTimeout(retry);
  retry = undefined;
}

function watch() {
  if (source || retry || !navigator.onLine || document.hidden || !snapshot) return;
  setConnection('Подключаем обновления…');
  const current = new EventSource(`${endpoint}/events`);
  source = current;
  current.onopen = () => {
    if (source === current) setConnection('Обновляется автоматически');
  };
  current.addEventListener('refresh', () => {
    if (source === current) void refresh();
  });
  current.addEventListener('session', () => {
    if (source !== current) return;
    stopLive();
    void resume();
  });
  current.addEventListener('update', event => {
    if (source !== current || event.data !== '</stream>') return;
    stopLive();
    watch();
  });
  current.onerror = () => {
    if (source !== current) return;
    stopLive();
    setConnection('Восстанавливаем соединение…');
    scheduleRetry();
  };
}

function scheduleRetry() {
  if (retry || document.hidden || !navigator.onLine) return;
  retry = setTimeout(async () => {
    retry = undefined;
    if (await refresh()) watch();
  }, 3000);
}

async function startView() {
  stopLive();
  generation += 1;
  loading = false;
  reloadAgain = false;
  snapshot = null;
  connection = '';

  if (view === 'home' && !user) {
    paint();
    return;
  }
  if (view === 'list' && !user) {
    problem('Войдите в аккаунт', 'Этот список доступен владельцу.', button('Войти', 'primary', () => authForm(false)));
    return;
  }
  app.replaceChildren(node('p', { class: 'loading', role: 'status' }, 'Загружаем…'));
  rendered = '';
  if (await refresh()) watch();
}

async function refresh() {
  if (view !== 'shared' && !user) return false;
  if (loading) {
    reloadAgain = true;
    return false;
  }
  loading = true;
  const started = generation;
  try {
    const data = await request(endpoint);
    if (started !== generation) return false;
    snapshot = data;
    paint();
    return true;
  } catch (error) {
    if (started !== generation) return false;
    if (error.status === 401) {
      setUser(null);
      await startView();
    } else if (error.status === 404) {
      stopLive();
      snapshot = null;
      problem('Список недоступен', 'Проверьте ссылку или вернитесь к своим спискам.',
        link('На главную', '/', 'button primary'));
    } else {
      stopLive();
      setConnection(navigator.onLine ? 'Восстанавливаем соединение…' : 'Нет соединения');
      if (!snapshot) {
        problem('Не удалось загрузить', error.message,
          button('Повторить', 'primary', async () => { if (await refresh()) watch(); }));
      }
      scheduleRetry();
    }
    return false;
  } finally {
    if (started === generation) {
      loading = false;
      if (reloadAgain) {
        reloadAgain = false;
        queueMicrotask(() => { void refresh().then(ready => { if (ready) watch(); }); });
      }
    }
  }
}

function openDialog(title) {
  heading.textContent = title;
  modal.replaceChildren();
  if (!dialog.open) dialog.showModal();
}

function field(label, name, { value = '', textarea = false, ...attrs } = {}) {
  const input = node(textarea ? 'textarea' : 'input', { name, ...attrs });
  input.value = value ?? '';
  return node('label', { class: 'field' }, label, input);
}

function form(fields, label, submit, { extra = [], type = 'primary' } = {}) {
  const error = node('p', { class: 'form-error', role: 'alert', hidden: '' });
  const control = node('fieldset', {}, ...fields, error,
    node('div', { class: 'row' }, node('button', { type: 'submit', class: `button ${type}` }, label), ...extra));
  const formElement = node('form', {}, control);
  let previousBody;
  let key;
  formElement.addEventListener('submit', async event => {
    event.preventDefault();
    error.hidden = true;
    const values = Object.fromEntries(new FormData(formElement));
    const text = JSON.stringify(values);
    if (text !== previousBody) {
      previousBody = text;
      key = requestId();
    }
    control.disabled = true;
    dialog.querySelector('.dialog-close').disabled = true;
    try {
      await submit(values, key);
      if (formElement.isConnected) dialog.close();
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      if (!formElement.isConnected) message(err.message, true);
    } finally {
      control.disabled = false;
      dialog.querySelector('.dialog-close').disabled = false;
    }
  });
  modal.append(formElement);
  (formElement.querySelector('input, textarea') ?? formElement.querySelector('button')).focus();
}

function confirmAction(title, note, label, submit, type = 'primary') {
  openDialog(title);
  if (note) modal.append(node('p', { class: 'hint' }, note));
  form([], label, submit, { type, extra: [button('Назад', 'outline', () => dialog.close())] });
}

dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', event => {
  if (dialog.querySelector('fieldset:disabled')) event.preventDefault();
});

function authForm(register) {
  openDialog(register ? 'Создать аккаунт' : 'Войти в Juno');
  form([
    ...(register ? [field('Имя', 'name', { required: '', maxlength: '80', autocomplete: 'name' })] : []),
    field('Электронная почта', 'email', { type: 'email', required: '', maxlength: '254', autocomplete: 'username' }),
    field('Пароль', 'password', {
      type: 'password', required: '', minlength: register ? '12' : undefined,
      autocomplete: register ? 'new-password' : 'current-password',
    }),
  ], register ? 'Зарегистрироваться' : 'Войти', async values => {
    const result = await write(register ? '/api/register' : '/api/login', 'POST', values);
    setUser(result.user);
    accountChanges?.postMessage('changed');
    await startView();
  }, { extra: [button(register ? 'Уже есть аккаунт' : 'Создать аккаунт', 'muted', () => authForm(!register))] });
}

function editList(list) {
  openDialog(list ? 'Изменить список' : 'Новый список');
  const path = list ? `/api/lists/${list.id}` : '/api/lists';
  const extra = list ? [button('Удалить список', 'muted', () => {
    confirmAction('Удалить список?', 'Подарки и их брони будут удалены.', 'Удалить', async (_, key) => {
      await write(path, 'DELETE', undefined, key);
      location.assign('/');
    }, 'danger');
  })] : [];
  form([
    field('Название', 'title', { value: list?.title, required: '', maxlength: '120' }),
    field('Описание', 'description', { value: list?.description, textarea: true, rows: '3', maxlength: '2000' }),
  ], list ? 'Сохранить' : 'Создать список', async (values, key) => {
    const result = await write(path, list ? 'PATCH' : 'POST', values, key);
    if (!list) location.assign(`/lists/${result.id}`);
    else {
      void refresh();
      message('Список обновлён.');
    }
  }, { extra });
}

function editGift(list, gift) {
  openDialog(gift ? 'Изменить подарок' : 'Добавить подарок');
  const path = `/api/lists/${list.id}/gifts${gift ? `/${gift.id}` : ''}`;
  const extra = gift ? [button('Удалить подарок', 'muted', () => {
    confirmAction('Удалить подарок?', gift.title, 'Удалить', async (_, key) => {
      await write(path, 'DELETE', undefined, key);
      void refresh();
      message('Подарок удалён.');
    }, 'danger');
  })] : [];
  form([
    field('Название', 'title', { value: gift?.title, required: '', maxlength: '120' }),
    field('Описание', 'description', { value: gift?.description, textarea: true, rows: '3', maxlength: '2000' }),
    field('Цена, ₽', 'price', { value: gift?.price_kopecks == null ? '' : (gift.price_kopecks / 100).toFixed(2),
      inputmode: 'decimal', pattern: '[0-9]{1,7}([.,][0-9]{1,2})?', placeholder: '1500,00' }),
    field('Ссылка на товар', 'product_url', { value: gift?.product_url, type: 'url', maxlength: '2048', placeholder: 'https://' }),
    field('Ссылка на изображение', 'image_url', { value: gift?.image_url, type: 'url', maxlength: '2048', placeholder: 'https://' }),
  ], gift ? 'Сохранить' : 'Добавить', async ({ price, ...values }, key) => {
    const [rubles, kopecks = ''] = price.split(/[.,]/);
    values.price_kopecks = price ? Number(rubles) * 100 + Number(kopecks.padEnd(2, '0')) : null;
    await write(path, gift ? 'PATCH' : 'POST', values, key);
    void refresh();
    message(gift ? 'Подарок обновлён.' : 'Подарок добавлен.');
  }, { extra });
}

function shareList(list) {
  const url = new URL(`/s/${list.share_token}`, location.origin).href;
  openDialog('Поделиться списком');
  modal.append(node('p', { class: 'hint' }, 'Любой, у кого есть ссылка, сможет открыть список.'));
  const control = field('Ссылка', 'url', { value: url, readonly: '' });
  const input = control.querySelector('input');
  modal.append(control, node('div', { class: 'row gift-actions' }, button('Копировать', 'primary', async () => {
    try {
      await navigator.clipboard.writeText(url);
      dialog.close();
      message('Ссылка скопирована.');
    } catch {
      input.focus();
      input.select();
      message('Ссылка выделена. Скопируйте её.');
    }
  })));
  input.focus();
  input.select();
}

function changeReservation(gift, book) {
  confirmAction(book ? 'Забронировать подарок?' : 'Отменить бронь?', gift.title,
    book ? 'Забронировать' : 'Отменить бронь', async (_, key) => {
      try {
        await write(`${endpoint}/gifts/${gift.id}/reservation`, book ? 'PUT' : 'DELETE', undefined, key);
        message(book ? 'Подарок забронирован.' : 'Бронь отменена.');
      } finally {
        void refresh();
      }
    });
}

async function loadSession() {
  try {
    const result = await request('/api/session');
    const changed = result.user?.id !== user?.id;
    setUser(result.user);
    return changed;
  } catch (error) {
    if (!snapshot) problem('Не удалось подключиться', error.message, button('Повторить', 'primary', boot));
    throw error;
  }
}

async function boot() {
  try {
    await loadSession();
    await startView();
  } catch { /* The page already exposes a retry action. */ }
}

async function resume() {
  if (document.hidden) return;
  try {
    if (await loadSession()) {
      if (dialog.open && !dialog.querySelector('fieldset:disabled')) dialog.close();
      await startView();
    } else if (await refresh()) watch();
  } catch {
    setConnection('Восстанавливаем соединение…');
  }
}

window.addEventListener('offline', () => {
  stopLive();
  setConnection('Нет соединения');
});
window.addEventListener('online', resume);
window.addEventListener('pagehide', stopLive);
window.addEventListener('pageshow', event => { if (event.persisted) void resume(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopLive();
  else void resume();
});
accountChanges?.addEventListener('message', resume);
void boot();
