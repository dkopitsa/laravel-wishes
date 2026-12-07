import type { Toast } from '../types';

type Listener = (toast: Toast) => void;

const listeners = new Set<Listener>();

/** Уведомление, которое родилось в браузере, а не пришло с ответом сервера. */
export function notify(toast: Toast): void {
    listeners.forEach((listener) => listener(toast));
}

export function subscribeNotices(listener: Listener): () => void {
    listeners.add(listener);

    return () => {
        listeners.delete(listener);
    };
}
