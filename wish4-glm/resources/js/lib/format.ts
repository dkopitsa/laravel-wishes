import type { Toast } from '@/types';

const CURRENCY_SYMBOLS: Record<string, string> = {
    RUB: '₽',
    USD: '$',
    EUR: '€',
    GBP: '£',
    BYN: 'Br',
    KZT: '₸',
};

export function currencyLabel(code: string): string {
    const symbol = CURRENCY_SYMBOLS[code];

    return symbol ? `${code} (${symbol})` : code;
}

/** Форматирует цену в валюте списка. Неизвестный код валюты не ломает показ: число остаётся. */
export function formatPrice(price: string | null | undefined, currency: string): string | null {
    if (price === null || price === undefined || price === '') {
        return null;
    }

    const amount = Number(price);

    if (!Number.isFinite(amount)) {
        return null;
    }

    try {
        return new Intl.NumberFormat('ru-RU', {
            style: 'currency',
            currency,
            minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
        }).format(amount);
    } catch {
        return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(amount)} ${currency}`;
    }
}

/** Убирает хвостовые нули у цены из базы (`9990.00` → `9990`, `9990.50` → `9990.5`) для поля формы. */
export function priceInputValue(price: string | null | undefined): string {
    if (price === null || price === undefined || price === '') {
        return '';
    }

    const amount = Number(price);

    return Number.isFinite(amount) ? String(amount) : price;
}

export const TOAST_STYLES: Record<Toast['kind'], string> = {
    success: 'border-emerald-300 bg-emerald-50 text-emerald-900',
    error: 'border-red-300 bg-red-50 text-red-900',
    info: 'border-sky-300 bg-sky-50 text-sky-900',
};

export const TOAST_ICONS: Record<Toast['kind'], string> = {
    success: '✓',
    error: '!',
    info: 'i',
};

/** Русская форма слова после числа: `plural(3, ['подарок', 'подарка', 'подаров'])`. */
export function plural(count: number, forms: [one: string, few: string, many: string]): string {
    const abs = Math.abs(count) % 100;
    const last = abs % 10;

    if (abs > 10 && abs < 20) {
        return forms[2];
    }

    if (last > 1 && last < 5) {
        return forms[1];
    }

    if (last === 1) {
        return forms[0];
    }

    return forms[2];
}

/** Копирует текст в буфер обмена и сообщает, удалось ли. */
export async function copyText(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);

        return true;
    } catch {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.className = 'fixed -top-full opacity-0';
        document.body.append(area);
        area.select();

        const copied = document.execCommand('copy');
        area.remove();

        return copied;
    }
}
