import { Head, Link, router } from '@inertiajs/react';
import { BookmarkCheck, Calendar, Check, Copy, ExternalLink, Gift, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

import WishlistFormModal from '@/components/WishlistFormModal';
import AppLayout from '@/layouts/AppLayout';
import { formatDate, formatPrice, type MyReservationItem, type WishlistSummary } from '@/types';

interface IndexProps {
    wishlists: WishlistSummary[];
    my_reservations: MyReservationItem[];
}

export default function Index({ wishlists, my_reservations }: IndexProps) {
    const [modalOpen, setModalOpen] = useState(false);
    const [editingWishlist, setEditingWishlist] = useState<WishlistSummary | null>(null);
    const [copiedId, setCopiedId] = useState<number | null>(null);
    const [cancellingId, setCancellingId] = useState<number | null>(null);

    function openCreate() {
        setEditingWishlist(null);
        setModalOpen(true);
    }

    function openEdit(wishlist: WishlistSummary) {
        setEditingWishlist(wishlist);
        setModalOpen(true);
    }

    async function copyShareLink(wishlist: WishlistSummary) {
        try {
            await navigator.clipboard.writeText(wishlist.share_url);
            setCopiedId(wishlist.id);
            window.setTimeout(() => {
                setCopiedId((current) => (current === wishlist.id ? null : current));
            }, 2000);
        } catch {
            window.prompt('Скопируйте ссылку на список:', wishlist.share_url);
        }
    }

    function deleteWishlist(wishlist: WishlistSummary) {
        if (!window.confirm(`Удалить список «${wishlist.title}» и все его подарки?`)) {
            return;
        }
        router.delete(`/wishlists/${wishlist.id}`, {
            preserveScroll: true,
        });
    }

    function cancelReservation(item: MyReservationItem) {
        if (cancellingId === item.gift_id) {
            return;
        }
        setCancellingId(item.gift_id);
        router.delete(`/w/${item.wishlist_share_token}/gifts/${item.gift_id}/reservation`, {
            preserveScroll: true,
            onFinish: () => setCancellingId(null),
        });
    }

    return (
        <AppLayout>
            <Head title="Мои списки желаний — Wishly" />

            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                    <h1 className="font-serif text-3xl tracking-tight text-[#1C1917] sm:text-4xl">
                        Мои списки желаний
                    </h1>
                    <p className="mt-1.5 text-sm text-[#78716C]">
                        Создавайте списки, добавляйте подарки и делитесь ссылкой с друзьями
                    </p>
                </div>
                <button
                    type="button"
                    onClick={openCreate}
                    className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#E14D3A] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#C83D2B]"
                >
                    <Plus className="h-4 w-4" />
                    <span>Новый список</span>
                </button>
            </div>

            {wishlists.length === 0 ? (
                <div className="mt-8 rounded-2xl border border-dashed border-[#D6CEC2] bg-white/70 px-6 py-14 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDECE9] text-[#E14D3A]">
                        <Gift className="h-6 w-6" />
                    </div>
                    <h2 className="mt-4 text-base font-semibold text-[#1C1917]">У вас пока нет списков желаний</h2>
                    <p className="mx-auto mt-1.5 max-w-sm text-sm text-[#78716C]">
                        Создайте первый список, добавьте туда идеи подарков и отправьте друзьям ссылку.
                    </p>
                    <button
                        type="button"
                        onClick={openCreate}
                        className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#1C1917] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#292524]"
                    >
                        <Plus className="h-4 w-4" />
                        <span>Создать список</span>
                    </button>
                </div>
            ) : (
                <div className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                    {wishlists.map((wishlist) => {
                        const formattedDate = formatDate(wishlist.event_date);
                        const isCopied = copiedId === wishlist.id;

                        return (
                            <article
                                key={wishlist.id}
                                className="flex flex-col justify-between rounded-2xl border border-[#EAE4DC] bg-white p-5 shadow-2xs transition hover:border-[#D6CEC2] hover:shadow-sm"
                            >
                                <div>
                                    <div className="flex items-start justify-between gap-2">
                                        <Link
                                            href={`/w/${wishlist.share_token}`}
                                            className="text-lg font-semibold text-[#1C1917] transition hover:text-[#E14D3A]"
                                        >
                                            {wishlist.title}
                                        </Link>
                                        <div className="flex shrink-0 items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() => openEdit(wishlist)}
                                                className="cursor-pointer rounded-lg p-1.5 text-[#78716C] transition hover:bg-[#FAF8F5] hover:text-[#1C1917]"
                                                title="Редактировать"
                                                aria-label="Редактировать список"
                                            >
                                                <Pencil className="h-4 w-4" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => deleteWishlist(wishlist)}
                                                className="cursor-pointer rounded-lg p-1.5 text-[#78716C] transition hover:bg-red-50 hover:text-red-600"
                                                title="Удалить"
                                                aria-label="Удалить список"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </button>
                                        </div>
                                    </div>

                                    {wishlist.description && (
                                        <p className="mt-2 line-clamp-2 text-sm text-[#57534E]">
                                            {wishlist.description}
                                        </p>
                                    )}

                                    <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-[#78716C]">
                                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF8F5] px-2.5 py-1 font-medium text-[#57534E]">
                                            <Gift className="h-3.5 w-3.5 text-[#E14D3A]" />
                                            {wishlist.gifts_count} {pluralizeGifts(wishlist.gifts_count)}
                                        </span>
                                        {formattedDate && (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF8F5] px-2.5 py-1">
                                                <Calendar className="h-3.5 w-3.5" />
                                                {formattedDate}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="mt-5 flex items-center gap-2 border-t border-[#F2EDE6] pt-4">
                                    <Link
                                        href={`/w/${wishlist.share_token}`}
                                        className="flex-1 rounded-xl bg-[#1C1917] px-3.5 py-2 text-center text-xs font-semibold text-white transition hover:bg-[#292524]"
                                    >
                                        Открыть список
                                    </Link>
                                    <button
                                        type="button"
                                        onClick={() => void copyShareLink(wishlist)}
                                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                                            isCopied
                                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                                : 'border-[#EAE4DC] bg-white text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#1C1917]'
                                        }`}
                                    >
                                        {isCopied ? (
                                            <>
                                                <Check className="h-3.5 w-3.5" />
                                                <span>Скопировано</span>
                                            </>
                                        ) : (
                                            <>
                                                <Copy className="h-3.5 w-3.5" />
                                                <span>Ссылка</span>
                                            </>
                                        )}
                                    </button>
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}

            <section className="mt-12">
                <div className="flex items-center gap-2.5">
                    <BookmarkCheck className="h-5 w-5 text-emerald-600" />
                    <h2 className="text-xl font-semibold text-[#1C1917]">Мои бронирования</h2>
                </div>
                <p className="mt-1 text-sm text-[#78716C]">Подарки, которые вы забронировали в списках друзей</p>

                {my_reservations.length === 0 ? (
                    <div className="mt-4 rounded-2xl border border-[#EAE4DC] bg-white/60 px-6 py-8 text-center text-sm text-[#78716C]">
                        Вы пока не бронировали подарки из чужих списков. Перейдите по ссылке друга, чтобы выбрать
                        подарок.
                    </div>
                ) : (
                    <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                        {my_reservations.map((item) => {
                            const price = formatPrice(item.gift_price, item.gift_currency);

                            return (
                                <div
                                    key={item.id}
                                    className="flex items-center justify-between gap-4 rounded-2xl border border-[#EAE4DC] bg-white p-4 shadow-2xs"
                                >
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate font-semibold text-[#1C1917]">{item.gift_title}</p>
                                        <p className="mt-0.5 truncate text-xs text-[#78716C]">
                                            Список «{item.wishlist_title}» · {item.wishlist_owner_name}
                                        </p>
                                        {price && (
                                            <p className="mt-1.5 text-sm font-semibold text-[#1C1917]">{price}</p>
                                        )}
                                    </div>
                                    <div className="flex shrink-0 items-center gap-2">
                                        <Link
                                            href={`/w/${item.wishlist_share_token}`}
                                            className="inline-flex items-center gap-1 rounded-lg border border-[#EAE4DC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#57534E] transition hover:bg-[#FAF8F5] hover:text-[#1C1917]"
                                        >
                                            <ExternalLink className="h-3.5 w-3.5" />
                                            <span>Список</span>
                                        </Link>
                                        <button
                                            type="button"
                                            disabled={cancellingId === item.gift_id}
                                            onClick={() => cancelReservation(item)}
                                            className="cursor-pointer rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                                        >
                                            {cancellingId === item.gift_id ? 'Отмена…' : 'Отменить'}
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>

            <WishlistFormModal open={modalOpen} onClose={() => setModalOpen(false)} wishlist={editingWishlist} />
        </AppLayout>
    );
}

function pluralizeGifts(count: number): string {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) {
        return 'подарок';
    }
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
        return 'подарка';
    }
    return 'подарков';
}
