import { Form } from '@inertiajs/react';

import type { Gift, Wishlist } from '../types';
import { formatPrice } from '../lib/format';
import Badge from './Badge';
import Button from './Button';

interface GiftCardProps {
    gift: Gift;
    wishlist: Wishlist;
    canBook: boolean;
    onEdit?: (gift: Gift) => void;
}

function Placeholder() {
    return (
        <div
            className="flex size-full items-center justify-center bg-linear-to-br from-rose-50 via-white to-amber-50 text-5xl"
            aria-hidden="true"
        >
            🎁
        </div>
    );
}

export default function GiftCard({ gift, wishlist, canBook, onEdit }: GiftCardProps) {
    const giftUrl = `/wishlists/${wishlist.id}/gifts/${gift.id}`;
    const reservationUrl = `${giftUrl}/reservation`;
    const price = formatPrice(gift.price, wishlist.currency);

    const ownerActions = (
        <div className="flex gap-2">
            {onEdit && (
                <Button className="flex-1" onClick={() => onEdit(gift)}>
                    Изменить
                </Button>
            )}
            <Form
                method="delete"
                action={giftUrl}
                options={{ preserveScroll: true }}
                onBefore={() => window.confirm(`Удалить «${gift.title}»?`)}
                className="flex-1"
            >
                {({ processing }) => (
                    <Button type="submit" variant="danger" className="w-full" disabled={processing}>
                        Удалить
                    </Button>
                )}
            </Form>
        </div>
    );

    const bookingActions = (() => {
        if (gift.reservation === 'mine') {
            return (
                <div className="space-y-2">
                    <Badge tone="success">Вы забронировали</Badge>
                    <Form method="delete" action={reservationUrl} options={{ preserveScroll: true }}>
                        {({ processing }) => (
                            <Button type="submit" className="w-full" disabled={processing}>
                                Снять бронь
                            </Button>
                        )}
                    </Form>
                </div>
            );
        }

        if (gift.reservation === 'taken') {
            return <Badge tone="muted">Уже забронирован</Badge>;
        }

        return (
            <Form method="post" action={reservationUrl} options={{ preserveScroll: true }}>
                {({ processing }) => (
                    <Button type="submit" variant="primary" className="w-full" disabled={processing}>
                        {processing ? 'Бронирую…' : 'Забронировать'}
                    </Button>
                )}
            </Form>
        );
    })();

    const guestBadge = (
        <Badge tone={gift.reservation === 'taken' ? 'muted' : 'outline'}>
            {gift.reservation === 'taken' ? 'Забронирован' : 'Свободен'}
        </Badge>
    );

    return (
        <article className="flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xs">
            <div className="aspect-[4/3] overflow-hidden bg-zinc-100">
                {gift.image ? (
                    <img src={gift.image} alt="" loading="lazy" className="size-full object-cover" />
                ) : (
                    <Placeholder />
                )}
            </div>
            <div className="flex flex-1 flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-3">
                    <h3 className="font-semibold text-zinc-900">{gift.title}</h3>
                    {price && (
                        <span className="shrink-0 rounded-full bg-zinc-100 px-2.5 py-0.5 text-sm font-medium text-zinc-700">
                            {price}
                        </span>
                    )}
                </div>
                {gift.description && <p className="line-clamp-3 text-sm text-zinc-600">{gift.description}</p>}
                {gift.link && (
                    <a
                        href={gift.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-medium text-rose-700 hover:underline"
                    >
                        Открыть в магазине ↗
                    </a>
                )}
                <div className="mt-auto pt-2">
                    {wishlist.is_owner ? ownerActions : canBook ? bookingActions : guestBadge}
                </div>
            </div>
        </article>
    );
}
