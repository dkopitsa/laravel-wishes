import { router } from '@inertiajs/react';
import { useEffect } from 'react';

const GIFTS = ['gifts'];

/**
 * Держит список подарков свежим, когда WebSocket недоступен или молчит: частый опрос вместо
 * потерянного соединения и редкая страховка при живом.
 */
export function useGiftsPolling(intervalMs: number): void {
    useEffect(() => {
        const poll = router.poll(intervalMs, { only: GIFTS }, { autoStart: true });

        return () => poll.destroy();
    }, [intervalMs]);
}
