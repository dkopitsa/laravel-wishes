import Pusher from 'pusher-js';

import { setTimeout as delay } from 'node:timers/promises';

const JSON_ACCEPT = 'text/html, application/xhtml+xml';

/** Cookie-jar value as the browser would send it: encrypted cookies arrive quoted and URI-encoded. */
function cookieValue(raw) {
    return decodeURIComponent(raw).replace(/^"|"$/g, '');
}

/**
 * Одна вкладка браузера: сессия с cookie, запросы Inertia и подписка на каналы Reverb.
 */
export class Tab {
    constructor(app, reverb, key) {
        this.app = app;
        this.reverb = reverb;
        this.key = key;
        this.cookies = new Map();
        this.version = '';
        this.pusher = null;
        this.channels = new Map();
    }

    cookieHeader() {
        return [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    }

    remember(response) {
        for (const cookie of response.headers.getSetCookie()) {
            const [pair] = cookie.split(';');
            const index = pair.indexOf('=');

            this.cookies.set(pair.slice(0, index), pair.slice(index + 1));
        }
    }

    inertiaHeaders(extra = {}) {
        const xsrf = cookieValue(this.cookies.get('XSRF-TOKEN') ?? '');

        return {
            Accept: JSON_ACCEPT,
            Cookie: this.cookieHeader(),
            'X-Requested-With': 'XMLHttpRequest',
            ...(this.version ? { 'X-Inertia-Version': this.version } : {}),
            ...(xsrf ? { 'X-XSRF-TOKEN': xsrf } : {}),
            ...extra,
        };
    }

    async send(method, path, { body, referer } = {}) {
        const headers = this.inertiaHeaders({ 'X-Inertia': 'true', ...(referer ? { Referer: `${this.app}${referer}` } : {}) });
        const response = await fetch(`${this.app}${path}`, {
            method,
            headers: body === undefined ? headers : { ...headers, 'Content-Type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
            redirect: 'manual',
        });

        this.remember(response);

        return response;
    }

    /**
     * Первая загрузка, как в браузере: HTML несёт cookie сессии и объект страницы Inertia с версией
     * ресурсов, которую клиент затем повторяет в `X-Inertia-Version`.
     */
    async boot() {
        const response = await fetch(`${this.app}/`, { headers: { Accept: 'text/html', Cookie: this.cookieHeader() }, redirect: 'manual' });

        this.remember(response);

        const html = await response.text();
        const data = /<script data-page="app" type="application\/json">([^<]*)<\/script>/.exec(html)?.[1];

        if (response.status !== 200 || !data) {
            throw new Error(`GET /: ${response.status}, объект страницы Inertia не найден`);
        }

        this.version = JSON.parse(data).version;
    }

    /**
     * Открывает страницу и возвращает её объект Inertia: компонент, props, liveProps. Редиректы
     * проходятся как в браузере, с сохранением cookie из каждого ответа.
     */
    async visit(path) {
        for (let hop = 0; hop < 5; hop += 1) {
            const response = await this.send('GET', path);
            const location = response.headers.get('location');

            if (response.status >= 300 && response.status < 400 && location) {
                path = new URL(location, this.app).pathname;
            } else if (response.status === 409 && response.headers.has('x-inertia-location')) {
                // Версия ресурсов устарела: клиент Inertia перезагружает страницу целиком.
                await this.boot();
            } else {
                if (!response.headers.has('x-inertia')) {
                    throw new Error(`GET ${path}: ожидался ответ Inertia, получен ${response.status}`);
                }

                const page = await response.json();

                this.version = page.version;

                return { status: response.status, page };
            }
        }

        throw new Error(`GET ${path}: слишком много редиректов`);
    }

    /**
     * Отправляет форму и проходит редирект, как это делает клиент Inertia. Возвращает итоговую
     * страницу с её уведомлением либо ответ-ошибку.
     */
    async submit(method, path, body, referer = '/') {
        const response = await this.send(method, path, { body, referer });
        const location = response.headers.get('location');

        if (response.status === 409 && response.headers.has('x-inertia-location')) {
            return { status: 409, location: response.headers.get('x-inertia-location') };
        }

        if (response.status >= 300 && response.status < 400 && location) {
            const follow = await this.visit(new URL(location, this.app).pathname);

            return { status: response.status, page: follow.page };
        }

        if (response.headers.has('x-inertia')) {
            return { status: response.status, page: await response.json() };
        }

        return { status: response.status };
    }

    toast(result) {
        return result.page?.props?.toast ?? null;
    }

    /** Запрос API-клиента: просит JSON и не представляется страницей Inertia. */
    async json(method, path, body) {
        const response = await fetch(`${this.app}${path}`, {
            method,
            redirect: 'manual',
            headers: this.inertiaHeaders({ Accept: 'application/json' }),
            body: body === undefined ? undefined : JSON.stringify(body),
        });

        this.remember(response);

        return { status: response.status, body: await response.json() };
    }

    /** Как браузер, начинает сессию с первой загрузки страницы: cookie сессии и CSRF уже есть. */
    async ensureCookies() {
        if (this.cookies.size === 0) {
            await this.boot();
        }
    }

    /** Регистрирует пользователя: сервер сразу входит в его аккаунт. */
    async register(name, email = `${name}@example.com`) {
        await this.ensureCookies();

        const result = await this.submit(
            'POST',
            '/register',
            { name, email, password: 'password', password_confirmation: 'password' },
            '/register',
        );

        if (result.status !== 302 && result.status !== 303) {
            throw new Error(`регистрация «${name}» не удалась: ${result.status}`);
        }

        return result;
    }

    async login(email) {
        await this.ensureCookies();

        return this.submit('POST', '/login', { email, password: 'password' }, '/login');
    }

    /**
     * Подключается к Reverb и слушает канал, как это делает страница списка. Разрешение на приватный
     * канал спрашивает у сервера само: встроенный запрос pusher-js не умеет отправлять cookie в Node.
     */
    async listen(channel, events) {
        this.pusher ??= new Pusher(this.key, {
            cluster: 'reverb',
            wsHost: new URL(this.reverb).hostname,
            wsPort: Number(new URL(this.reverb).port),
            forceTLS: false,
            enabledTransports: ['ws'],
            channelAuthorization: {
                customHandler: ({ socketId, channelName }, callback) => {
                    this.authorize(socketId, channelName).then(
                        (data) => callback(null, data),
                        (error) => callback(error, null),
                    );
                },
            },
        });

        if (this.pusher.connection.state !== 'connected') {
            await new Promise((resolve, reject) => {
                this.pusher.connection.bind('connected', resolve);
                this.pusher.connection.bind('error', reject);
            });
        }

        const received = [];
        const known = this.channels.get(channel);
        const subscription = known ?? this.pusher.subscribe(channel);

        for (const event of events) {
            subscription.bind(event, (payload) => received.push({ event, payload }));
        }

        if (!known) {
            await new Promise((resolve, reject) => {
                subscription.bind('pusher:subscription_succeeded', resolve);
                subscription.bind('pusher:subscription_error', reject);
            });
            this.channels.set(channel, subscription);
        }

        return {
            received,
            async waitFor(event, timeoutMs = 5000) {
                const deadline = Date.now() + timeoutMs;

                while (!received.some((entry) => entry.event === event)) {
                    if (Date.now() > deadline) {
                        throw new Error(`Событие ${event} не пришло за ${timeoutMs} мс`);
                    }

                    await delay(25);
                }

                return received.find((entry) => entry.event === event);
            },
        };
    }

    /** Запрос `POST /broadcasting/auth` с cookie сессии и CSRF-токеном, как его шлёт браузер. */
    async authorize(socketId, channelName) {
        const response = await fetch(`${this.app}/broadcasting/auth`, {
            method: 'POST',
            redirect: 'manual',
            headers: {
                Cookie: this.cookieHeader(),
                'X-XSRF-TOKEN': cookieValue(this.cookies.get('XSRF-TOKEN') ?? ''),
                'X-Requested-With': 'XMLHttpRequest',
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({ socket_id: socketId, channel_name: channelName }),
        });

        if (!response.ok) {
            throw new Error(`Подписка на ${channelName} отклонена: ${response.status}`);
        }

        return response.json();
    }

    /** Пробует подписаться на канал и сообщает, разрешил ли сервер подписку. */
    async subscriptionAllowed(channel) {
        try {
            await this.listen(channel, []);

            return true;
        } catch {
            return false;
        }
    }

    close() {
        this.pusher?.disconnect();
    }
}
