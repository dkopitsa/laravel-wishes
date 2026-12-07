import { useConnectionStatus } from '@laravel/echo-react';
import type { ConnectionStatus } from 'laravel-echo';

import { useGiftsPolling } from '../lib/useGiftsPolling';

/** Редкая страховка при живом WebSocket на случай потерянного события. */
const CONNECTED_POLL_MS = 60_000;
/** Частый опрос, когда WebSocket нет: страница всё равно остаётся свежей. */
const FALLBACK_POLL_MS = 4_000;

type State = 'live' | 'polling' | ConnectionStatus;

const LABELS: Record<State, { text: string; dot: string }> = {
    live: { text: 'Обновляется в реальном времени', dot: 'bg-emerald-500' },
    connected: { text: 'Обновляется в реальном времени', dot: 'bg-emerald-500' },
    connecting: { text: 'Подключаемся…', dot: 'bg-amber-400' },
    reconnecting: { text: 'Связь прервалась, переподключаемся…', dot: 'bg-amber-400' },
    disconnected: { text: 'Соединение потеряно, обновляем опросом', dot: 'bg-zinc-400' },
    failed: { text: 'Соединение потеряно, обновляем опросом', dot: 'bg-zinc-400' },
    polling: { text: 'Обновляется опросом', dot: 'bg-zinc-400' },
};

function Poll({ intervalMs }: { intervalMs: number }) {
    useGiftsPolling(intervalMs);

    return null;
}

function StatusPill({ state }: { state: State }) {
    const { text, dot } = LABELS[state];

    return (
        <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs text-zinc-600 ring-1 ring-zinc-200">
            <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
            {text}
        </p>
    );
}

function Realtime() {
    const status = useConnectionStatus();
    const connected = status === 'connected';

    return (
        <>
            <Poll intervalMs={connected ? CONNECTED_POLL_MS : FALLBACK_POLL_MS} />
            <StatusPill state={connected ? 'live' : status} />
        </>
    );
}

/** Держит список свежим и показывает, как именно он сейчас обновляется. */
export default function LiveRefresh({ realtime }: { realtime: boolean }) {
    if (!realtime) {
        return (
            <>
                <Poll intervalMs={FALLBACK_POLL_MS} />
                <StatusPill state="polling" />
            </>
        );
    }

    return <Realtime />;
}
