import type { Toast, User } from './index';

declare module '@inertiajs/core' {
    export interface InertiaConfig {
        sharedPageProps: {
            auth: { user: User | null };
            /** Одноразовое уведомление с сервера: попадает только в ответ на действие. */
            toast: Toast | null;
            /** Отправляет ли сервер события в Reverb. Без этого страницы обновляются опросом. */
            realtime: boolean;
            currencies: string[];
        };
    }
}
