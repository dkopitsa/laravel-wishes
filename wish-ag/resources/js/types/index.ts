export interface AuthUser {
    id: number;
    name: string;
    email: string;
}

export interface SharedProps {
    name: string;
    auth: {
        user: AuthUser | null;
    };
    status: string | null;
    [key: string]: unknown;
}

export interface WishlistSummary {
    id: number;
    title: string;
    description: string | null;
    event_date: string | null;
    share_token: string;
    share_url: string;
    gifts_count: number;
    created_at: string;
}

export interface MyReservationItem {
    id: number;
    gift_id: number;
    gift_title: string;
    gift_price: string | null;
    gift_currency: string;
    gift_image_url: string | null;
    wishlist_title: string;
    wishlist_share_token: string;
    wishlist_owner_name: string;
    reserved_at: string;
}

export interface WishlistDetail {
    id: number;
    title: string;
    description: string | null;
    event_date: string | null;
    share_token: string;
    share_url: string;
    owner_name: string;
    created_at: string;
}

export interface ReservationView {
    is_reserved: boolean;
    is_reserved_by_me: boolean;
}

export interface GiftView {
    id: number;
    title: string;
    description: string | null;
    price: string | null;
    currency: string;
    url: string | null;
    image_url: string | null;
    has_uploaded_image: boolean;
    reservation?: ReservationView;
}

export type ViewerRole = 'owner' | 'friend' | 'guest';

export function formatPrice(price: string | null, currency: string): string | null {
    if (price === null || price === '') {
        return null;
    }
    const numeric = Number(price);
    if (Number.isNaN(numeric)) {
        return `${price} ${currency}`;
    }

    const symbols: Record<string, string> = {
        RUB: '₽',
        USD: '$',
        EUR: '€',
    };
    const symbol = symbols[currency] ?? currency;

    const formatted = new Intl.NumberFormat('ru-RU', {
        minimumFractionDigits: numeric % 1 === 0 ? 0 : 2,
        maximumFractionDigits: 2,
    }).format(numeric);

    return currency === 'USD' ? `${symbol}${formatted}` : `${formatted} ${symbol}`;
}

export function formatDate(date: string | null): string | null {
    if (!date) {
        return null;
    }
    const parsed = new Date(`${date}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) {
        return date;
    }
    return new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    }).format(parsed);
}
