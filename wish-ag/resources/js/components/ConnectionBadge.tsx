import { echoIsConfigured, useConnectionStatus, type ConnectionStatus } from '@laravel/echo-react';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useEffect, useRef } from 'react';

interface ConnectionBadgeProps {
    onReconnected?: () => void;
    onStatusChange?: (status: ConnectionStatus | 'unconfigured') => void;
}

function LiveConnectionBadge({ onReconnected, onStatusChange }: ConnectionBadgeProps) {
    const status = useConnectionStatus();
    const prevStatus = useRef<ConnectionStatus | null>(null);

    useEffect(() => {
        onStatusChange?.(status);

        if (status === 'connected' && prevStatus.current !== null && prevStatus.current !== 'connected') {
            onReconnected?.();
        }
        prevStatus.current = status;
    }, [status, onReconnected, onStatusChange]);

    if (status === 'connected') {
        return (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                <Wifi className="h-3.5 w-3.5" />
                <span>Live</span>
            </span>
        );
    }

    if (status === 'connecting' || status === 'reconnecting') {
        return (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                <span>Подключение…</span>
            </span>
        );
    }

    return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE4DC] bg-white px-2.5 py-1 text-xs font-medium text-[#78716C]">
            <WifiOff className="h-3.5 w-3.5" />
            <span>Автообновление</span>
        </span>
    );
}

export default function ConnectionBadge(props: ConnectionBadgeProps) {
    const { onStatusChange } = props;
    const configured = echoIsConfigured();

    useEffect(() => {
        if (!configured) {
            onStatusChange?.('unconfigured');
        }
    }, [configured, onStatusChange]);

    if (!configured) {
        return (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE4DC] bg-white px-2.5 py-1 text-xs font-medium text-[#78716C]">
                <WifiOff className="h-3.5 w-3.5" />
                <span>Автообновление</span>
            </span>
        );
    }

    return <LiveConnectionBadge {...props} />;
}
