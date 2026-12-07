import { router, usePage } from '@inertiajs/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Toast } from '../types';
import { TOAST_ICONS, TOAST_STYLES } from '../lib/format';
import { subscribeNotices } from '../lib/notice';

const TOAST_LIFETIME_MS = 6000;
const MAX_VISIBLE = 3;

interface Item {
    id: number;
    toast: Toast;
}

let nextId = 1;

function ToastItem({ toast, onClose }: { toast: Toast; onClose: () => void }) {
    useEffect(() => {
        const timeout = window.setTimeout(onClose, TOAST_LIFETIME_MS);

        return () => window.clearTimeout(timeout);
    }, [onClose]);

    return (
        <div
            role={toast.kind === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex w-full items-start gap-3 rounded-xl border px-4 py-3 shadow-lg sm:max-w-md ${TOAST_STYLES[toast.kind]}`}
        >
            <span
                aria-hidden="true"
                className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-current/10 text-xs font-bold"
            >
                {TOAST_ICONS[toast.kind]}
            </span>
            <p className="flex-1 text-sm">{toast.message}</p>
            <button
                type="button"
                onClick={onClose}
                aria-label="Скрыть уведомление"
                className="opacity-60 transition hover:opacity-100"
            >
                ✕
            </button>
        </div>
    );
}

/**
 * Уведомления страницы. Сервер присылает уведомление в ответе на действие, а браузер добавляет
 * своё при сбоях сети. Показ привязан к ответам и первой загрузке, поэтому «назад» в истории не
 * показывает уведомление повторно.
 */
export default function Toasts() {
    const { props } = usePage();
    const [items, setItems] = useState<Item[]>([]);

    const push = useCallback((toast: Toast) => {
        setItems((current) => [...current.slice(1 - MAX_VISIBLE), { id: nextId++, toast }]);
    }, []);

    const close = useCallback((id: number) => {
        setItems((current) => current.filter((item) => item.id !== id));
    }, []);

    // Полная загрузка страницы: уведомление лежит в props первой страницы.
    const shownOnLoad = useRef<unknown>(null);

    useEffect(() => {
        const toast = props.toast;

        if (toast && shownOnLoad.current !== toast) {
            shownOnLoad.current = toast;
            push(toast);
        }
    }, [props.toast, push]);

    useEffect(
        () =>
            router.on('success', ({ detail }) => {
                if (detail.page.props.toast) {
                    push(detail.page.props.toast);
                }
            }),
        [push],
    );

    useEffect(() => subscribeNotices(push), [push]);

    return (
        <div
            aria-live="polite"
            aria-label="Уведомления"
            className="pointer-events-none fixed inset-x-4 top-4 z-50 flex flex-col items-center gap-2 sm:inset-x-auto sm:right-4 sm:items-end"
        >
            {items.map((item) => (
                <ToastItem key={item.id} toast={item.toast} onClose={() => close(item.id)} />
            ))}
        </div>
    );
}
