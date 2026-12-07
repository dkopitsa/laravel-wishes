import '../css/app.css';
import { createInertiaApp, router } from '@inertiajs/react';
import { configureEcho, echo, echoIsConfigured } from '@laravel/echo-react';

const reverbKey = import.meta.env.VITE_REVERB_APP_KEY as string | undefined;

if (typeof window !== 'undefined' && reverbKey) {
    configureEcho({
        broadcaster: 'reverb',
        namespace: false,
    });

    router.on('before', (event) => {
        if (!echoIsConfigured()) {
            return;
        }
        const socketId = echo().socketId();
        if (socketId) {
            event.detail.visit.headers['X-Socket-ID'] = socketId;
        }
    });
}

void createInertiaApp({
    serverHead: true,
    progress: {
        color: '#E14D3A',
    },
});

if (import.meta.env.DEV && typeof document !== 'undefined') {
    document.addEventListener('laravel:restarted', (event) => {
        event.preventDefault();
        router.reload();
    });
}
