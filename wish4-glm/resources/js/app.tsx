import '../css/app.css';
import { createInertiaApp, router } from '@inertiajs/react';
import { echo } from '@inertiajs/react/echo';
import { configureEcho } from '@laravel/echo-react';

import { notify } from './lib/notice';

// Адрес Reverb и ключ приложение читает из VITE_REVERB_* при сборке: секрет сервера в браузер не попадает.
configureEcho({
    broadcaster: 'reverb',
    namespace: false,
});

void createInertiaApp({
    live: echo(),
    serverHead: true,
    progress: {
        color: '#e11d48',
    },
});

// Потеря сети при отправке запроса — не поломанная страница, а уведомление: форма остаётся заполненной,
// а повтор безопасен, потому что бронирование на сервере идемпотентно.
router.on('networkError', () => {
    notify({ kind: 'error', message: 'Не получилось связаться с сервером. Проверьте соединение и повторите.' });

    return false;
});

if (import.meta.env.DEV && typeof document !== 'undefined') {
    document.addEventListener('laravel:restarted', (event) => {
        event.preventDefault();
        router.reload();
    });
}
