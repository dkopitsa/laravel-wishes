export interface User {
    id: number;
    name: string;
    email: string;
}

export type ToastKind = 'success' | 'error' | 'info';

/** Одноразовое уведомление: сервер присылает его после действия, браузер — при сбоях сети. */
export interface Toast {
    kind: ToastKind;
    message: string;
}

/** `mine` бывает только у вошедшего пользователя; владелец списка не получает поле вовсе. */
export type ReservationState = 'available' | 'mine' | 'taken';

export interface Gift {
    id: number;
    title: string;
    description: string | null;
    /** Десятичная строка вроде `9990.00`: цена приходит из базы без потери точности. */
    price: string | null;
    link: string | null;
    /** Адрес картинки для показа: загруженный файл или внешняя ссылка. */
    image: string | null;
    /** Внешняя ссылка на картинку, если изображение добавлено ссылкой, а не файлом. */
    image_link: string | null;
    reservation?: ReservationState;
}

export interface Wishlist {
    id: number;
    title: string;
    description: string | null;
    currency: string;
    share_url: string;
    is_owner: boolean;
    owner_name: string;
}

export interface WishlistSummary {
    id: number;
    title: string;
    description: string | null;
    currency: string;
    gifts_count: number;
    share_url: string;
}
