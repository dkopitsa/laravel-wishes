import { Head, Link, router } from '@inertiajs/react';
import { echoIsConfigured, useEcho, useEchoPublic, type ConnectionStatus } from '@laravel/echo-react';
import {
    AlertCircle,
    ArrowLeft,
    BookmarkCheck,
    Calendar,
    Check,
    Copy,
    ExternalLink,
    EyeOff,
    Gift as GiftIcon,
    Lock,
    Pencil,
    Plus,
    RefreshCw,
    Share2,
    Trash2,
    User as UserIcon,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import ConnectionBadge from '@/components/ConnectionBadge';
import GiftFormModal from '@/components/GiftFormModal';
import WishlistFormModal from '@/components/WishlistFormModal';
import AppLayout from '@/layouts/AppLayout';
import { formatDate, formatPrice, type GiftView, type ViewerRole, type WishlistDetail } from '@/types';

interface ShowProps {
    wishlist: WishlistDetail;
    gifts: GiftView[];
    viewerRole: ViewerRole;
    canManage: boolean;
    canReserve: boolean;
}

interface WishlistUpdatedEvent {
    wishlist_id: number;
    kind: string;
    gift_id: number | null;
}

interface ReservationChangedEvent {
    wishlist_id: number;
    gift_id: number;
    action: string;
}

function PublicWishlistSubscriber({
    shareToken,
    onEvent,
}: {
    shareToken: string;
    onEvent: (event: WishlistUpdatedEvent) => void;
}) {
    useEchoPublic<WishlistUpdatedEvent>(`wishlists.${shareToken}`, 'WishlistUpdated', onEvent);
    return null;
}

function PrivateReservationSubscriber({
    shareToken,
    onEvent,
}: {
    shareToken: string;
    onEvent: (event: ReservationChangedEvent) => void;
}) {
    useEcho<ReservationChangedEvent>(`wishlists.${shareToken}.reservations`, 'ReservationChanged', onEvent);
    return null;
}

function GiftImage({ src, alt }: { src: string | null; alt: string }) {
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        setFailed(false);
    }, [src]);

    if (!src || failed) {
        return (
            <div className="flex h-44 w-full items-center justify-center bg-gradient-to-br from-[#FDECE9] via-[#FAF5EE] to-[#F5EFE6] text-[#D6CEC2]">
                <GiftIcon className="h-12 w-12" />
            </div>
        );
    }

    return (
        <div className="h-44 w-full overflow-hidden bg-[#FAF8F5]">
            <img
                src={src}
                alt={alt}
                onError={() => setFailed(true)}
                className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            />
        </div>
    );
}

export default function Show({ wishlist, gifts, viewerRole, canManage, canReserve }: ShowProps) {
    const [giftModalOpen, setGiftModalOpen] = useState(false);
    const [editingGift, setEditingGift] = useState<GiftView | null>(null);
    const [wishlistModalOpen, setWishlistModalOpen] = useState(false);
    const [copied, setCopied] = useState(false);
    const [pendingGifts, setPendingGifts] = useState<Record<number, boolean>>({});
    const [liveNotice, setLiveNotice] = useState<string | null>(null);
    const [listDeleted, setListDeleted] = useState(false);
    const [wsStatus, setWsStatus] = useState<ConnectionStatus | 'unconfigured'>('connecting');
    const [refreshing, setRefreshing] = useState(false);
    const noticeTimerRef = useRef<number | null>(null);

    const showLiveNotice = useCallback((message: string) => {
        setLiveNotice(message);
        if (noticeTimerRef.current !== null) {
            window.clearTimeout(noticeTimerRef.current);
        }
        noticeTimerRef.current = window.setTimeout(() => {
            setLiveNotice(null);
            noticeTimerRef.current = null;
        }, 4500);
    }, []);

    useEffect(() => {
        return () => {
            if (noticeTimerRef.current !== null) {
                window.clearTimeout(noticeTimerRef.current);
            }
        };
    }, []);

    const reloadWishlist = useCallback(
        (only: string[] = ['wishlist', 'gifts']) => {
            if (listDeleted) {
                return;
            }
            router.reload({
                only,
                onStart: () => setRefreshing(true),
                onFinish: () => setRefreshing(false),
            });
        },
        [listDeleted],
    );

    const handleWishlistEvent = useCallback(
        (event: WishlistUpdatedEvent) => {
            if (event.kind === 'wishlist_deleted') {
                setListDeleted(true);
                showLiveNotice('Владелец удалил этот список желаний.');
                return;
            }
            reloadWishlist(['wishlist', 'gifts']);
            if (event.kind === 'gift_added') {
                showLiveNotice('В список добавлен новый подарок.');
            } else if (event.kind === 'gift_deleted') {
                showLiveNotice('Один из подарков был удалён из списка.');
            } else {
                showLiveNotice('Список желаний обновился в реальном времени.');
            }
        },
        [reloadWishlist, showLiveNotice],
    );

    const handleReservationEvent = useCallback(
        (event: ReservationChangedEvent) => {
            reloadWishlist(['gifts']);
            if (event.action === 'reserved') {
                showLiveNotice('Кто-то только что забронировал подарок из этого списка.');
            } else if (event.action === 'released') {
                showLiveNotice('Один из подарков снова свободен для бронирования.');
            }
        },
        [reloadWishlist, showLiveNotice],
    );

    useEffect(() => {
        const handleOnline = () => reloadWishlist(['wishlist', 'gifts']);
        window.addEventListener('online', handleOnline);
        return () => window.removeEventListener('online', handleOnline);
    }, [reloadWishlist]);

    // Graceful polling fallback when WebSockets are disconnected or unavailable.
    useEffect(() => {
        if (wsStatus === 'connected' || listDeleted) {
            return undefined;
        }
        const timer = window.setInterval(() => {
            if (document.visibilityState === 'visible' && navigator.onLine) {
                router.reload({ only: ['wishlist', 'gifts'] });
            }
        }, 8000);
        return () => window.clearInterval(timer);
    }, [wsStatus, listDeleted]);

    async function copyShareLink() {
        try {
            await navigator.clipboard.writeText(wishlist.share_url);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
        } catch {
            window.prompt('Скопируйте ссылку на список:', wishlist.share_url);
        }
    }

    function openAddGift() {
        setEditingGift(null);
        setGiftModalOpen(true);
    }

    function openEditGift(gift: GiftView) {
        setEditingGift(gift);
        setGiftModalOpen(true);
    }

    function deleteGift(gift: GiftView) {
        if (!window.confirm(`Удалить подарок «${gift.title}»?`)) {
            return;
        }
        router.delete(`/wishlists/${wishlist.id}/gifts/${gift.id}`, {
            preserveScroll: true,
        });
    }

    function deleteWishlist() {
        if (!window.confirm(`Удалить список «${wishlist.title}» и все его подарки?`)) {
            return;
        }
        router.delete(`/wishlists/${wishlist.id}`);
    }

    function reserveGift(gift: GiftView) {
        if (pendingGifts[gift.id]) {
            return;
        }
        setPendingGifts((prev) => ({ ...prev, [gift.id]: true }));
        router.post(
            `/w/${wishlist.share_token}/gifts/${gift.id}/reservation`,
            {},
            {
                preserveScroll: true,
                onFinish: () => {
                    setPendingGifts((prev) => ({ ...prev, [gift.id]: false }));
                },
            },
        );
    }

    function cancelReservation(gift: GiftView) {
        if (pendingGifts[gift.id]) {
            return;
        }
        setPendingGifts((prev) => ({ ...prev, [gift.id]: true }));
        router.delete(`/w/${wishlist.share_token}/gifts/${gift.id}/reservation`, {
            preserveScroll: true,
            onFinish: () => {
                setPendingGifts((prev) => ({ ...prev, [gift.id]: false }));
            },
        });
    }

    const formattedDate = formatDate(wishlist.event_date);
    const echoReady = echoIsConfigured();
    const redirectParam = encodeURIComponent(`/w/${wishlist.share_token}`);

    return (
        <AppLayout liveNotice={liveNotice} onDismissLiveNotice={() => setLiveNotice(null)}>
            <Head title={`${wishlist.title} — Wishly`} />

            {echoReady && !listDeleted && (
                <PublicWishlistSubscriber shareToken={wishlist.share_token} onEvent={handleWishlistEvent} />
            )}

            {echoReady && canReserve && !listDeleted && (
                <PrivateReservationSubscriber shareToken={wishlist.share_token} onEvent={handleReservationEvent} />
            )}

            {canManage && (
                <div className="mb-4">
                    <Link
                        href="/wishlists"
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#78716C] transition hover:text-[#1C1917]"
                    >
                        <ArrowLeft className="h-4 w-4" />
                        <span>Все мои списки</span>
                    </Link>
                </div>
            )}

            {listDeleted && (
                <div
                    role="alert"
                    className="mb-6 flex flex-col items-start justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-900 sm:flex-row sm:items-center"
                >
                    <div className="flex items-center gap-3">
                        <AlertCircle className="h-5 w-5 shrink-0 text-red-600" />
                        <span>Этот список желаний был удалён владельцем.</span>
                    </div>
                    <Link
                        href="/"
                        className="rounded-lg bg-red-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
                    >
                        На главную
                    </Link>
                </div>
            )}

            <section className="rounded-3xl border border-[#EAE4DC] bg-white p-6 shadow-2xs sm:p-8">
                <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
                    <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF8F5] px-3 py-1 text-xs font-medium text-[#57534E]">
                                <UserIcon className="h-3.5 w-3.5 text-[#E14D3A]" />
                                {wishlist.owner_name}
                            </span>
                            {formattedDate && (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF8F5] px-3 py-1 text-xs font-medium text-[#57534E]">
                                    <Calendar className="h-3.5 w-3.5 text-[#78716C]" />
                                    {formattedDate}
                                </span>
                            )}
                            <ConnectionBadge
                                onReconnected={() => reloadWishlist(['wishlist', 'gifts'])}
                                onStatusChange={setWsStatus}
                            />
                        </div>

                        <h1 className="mt-3 font-serif text-3xl tracking-tight text-[#1C1917] sm:text-4xl">
                            {wishlist.title}
                        </h1>

                        {wishlist.description && (
                            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[#57534E] sm:text-base">
                                {wishlist.description}
                            </p>
                        )}
                    </div>

                    <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap lg:justify-end">
                        <button
                            type="button"
                            onClick={() => void copyShareLink()}
                            className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition ${
                                copied
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                    : 'border-[#DDD5CA] bg-white text-[#1C1917] hover:bg-[#FAF8F5]'
                            }`}
                        >
                            {copied ? (
                                <>
                                    <Check className="h-4 w-4" />
                                    <span>Ссылка скопирована</span>
                                </>
                            ) : (
                                <>
                                    <Share2 className="h-4 w-4 text-[#E14D3A]" />
                                    <span>Поделиться ссылкой</span>
                                </>
                            )}
                        </button>

                        {canManage && (
                            <>
                                <button
                                    type="button"
                                    onClick={openAddGift}
                                    className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#E14D3A] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#C83D2B]"
                                >
                                    <Plus className="h-4 w-4" />
                                    <span>Добавить подарок</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setWishlistModalOpen(true)}
                                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#EAE4DC] bg-white px-3.5 py-2.5 text-sm font-medium text-[#57534E] transition hover:bg-[#FAF8F5] hover:text-[#1C1917]"
                                    title="Редактировать список"
                                >
                                    <Pencil className="h-4 w-4" />
                                    <span className="sm:hidden">Редактировать</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={deleteWishlist}
                                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#EAE4DC] bg-white px-3.5 py-2.5 text-sm font-medium text-[#57534E] transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                                    title="Удалить список"
                                >
                                    <Trash2 className="h-4 w-4" />
                                    <span className="sm:hidden">Удалить</span>
                                </button>
                            </>
                        )}
                    </div>
                </div>

                <div className="mt-6 flex flex-col gap-3 border-t border-[#F2EDE6] pt-5 sm:flex-row sm:items-center sm:justify-between">
                    {viewerRole === 'owner' && (
                        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs font-medium text-emerald-900">
                            <EyeOff className="h-4 w-4 shrink-0 text-emerald-700" />
                            <span>Эффект сюрприза активен: статусы бронирования скрыты от вас.</span>
                        </div>
                    )}

                    {viewerRole === 'friend' && (
                        <div className="flex items-center gap-2.5 rounded-xl border border-[#EAE4DC] bg-[#FAF8F5] px-3.5 py-2 text-xs text-[#57534E]">
                            <BookmarkCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                            <span>Вы можете бронировать подарки ниже — владелец списка не увидит ваш выбор.</span>
                        </div>
                    )}

                    {viewerRole === 'guest' && (
                        <div className="flex flex-1 flex-col items-start justify-between gap-3 rounded-xl border border-[#F3D5CF] bg-[#FEF6F4] px-4 py-3 text-xs text-[#7C2D12] sm:flex-row sm:items-center">
                            <div className="flex items-center gap-2.5">
                                <Lock className="h-4 w-4 shrink-0 text-[#E14D3A]" />
                                <span>
                                    Войдите или зарегистрируйтесь, чтобы видеть статусы бронирования и забронировать
                                    подарок без спойлеров для владельца.
                                </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <Link
                                    href={`/login?redirect=${redirectParam}`}
                                    className="rounded-lg bg-[#E14D3A] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#C83D2B]"
                                >
                                    Войти
                                </Link>
                                <Link
                                    href={`/register?redirect=${redirectParam}`}
                                    className="rounded-lg border border-[#E14D3A]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#C83D2B] transition hover:bg-[#FAF8F5]"
                                >
                                    Регистрация
                                </Link>
                            </div>
                        </div>
                    )}

                    <div className="flex items-center gap-2 self-end sm:self-auto">
                        <div className="hidden items-center gap-2 rounded-lg border border-[#EAE4DC] bg-[#FAF8F5] px-2.5 py-1.5 text-xs text-[#78716C] xl:flex">
                            <span className="max-w-[230px] truncate">{wishlist.share_url}</span>
                            <button
                                type="button"
                                onClick={() => void copyShareLink()}
                                className="cursor-pointer text-[#1C1917] hover:text-[#E14D3A]"
                                aria-label="Копировать ссылку"
                            >
                                <Copy className="h-3.5 w-3.5" />
                            </button>
                        </div>
                        <button
                            type="button"
                            onClick={() => reloadWishlist(['wishlist', 'gifts'])}
                            disabled={refreshing}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#EAE4DC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#57534E] transition hover:bg-[#FAF8F5]"
                            title="Обновить список"
                        >
                            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                            <span>Обновить</span>
                        </button>
                    </div>
                </div>
            </section>

            <section className="mt-8">
                {gifts.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#D6CEC2] bg-white/70 px-6 py-14 text-center">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDECE9] text-[#E14D3A]">
                            <GiftIcon className="h-6 w-6" />
                        </div>
                        <h2 className="mt-4 text-base font-semibold text-[#1C1917]">В этом списке пока нет подарков</h2>
                        <p className="mx-auto mt-1.5 max-w-sm text-sm text-[#78716C]">
                            {canManage
                                ? 'Добавьте первый подарок с ценой, ссылкой или фотографией.'
                                : 'Как только владелец добавит подарки, они сразу появятся здесь.'}
                        </p>
                        {canManage && (
                            <button
                                type="button"
                                onClick={openAddGift}
                                className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#E14D3A] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#C83D2B]"
                            >
                                <Plus className="h-4 w-4" />
                                <span>Добавить подарок</span>
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                        {gifts.map((gift) => {
                            const price = formatPrice(gift.price, gift.currency);
                            const reservation = gift.reservation;
                            const isPending = Boolean(pendingGifts[gift.id]);

                            return (
                                <article
                                    key={gift.id}
                                    className={`group flex flex-col overflow-hidden rounded-2xl border bg-white shadow-2xs transition ${
                                        reservation?.is_reserved_by_me
                                            ? 'border-emerald-300 ring-1 ring-emerald-200'
                                            : reservation?.is_reserved
                                              ? 'border-[#EAE4DC] opacity-90'
                                              : 'border-[#EAE4DC] hover:border-[#D6CEC2] hover:shadow-sm'
                                    }`}
                                >
                                    <div className="relative">
                                        <GiftImage src={gift.image_url} alt={gift.title} />

                                        {canReserve && reservation && (
                                            <div className="absolute top-3 left-3">
                                                {reservation.is_reserved_by_me ? (
                                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white shadow-sm">
                                                        <BookmarkCheck className="h-3.5 w-3.5" />
                                                        Вы забронировали
                                                    </span>
                                                ) : reservation.is_reserved ? (
                                                    <span className="inline-flex items-center gap-1 rounded-full bg-[#1C1917]/85 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-xs">
                                                        <Lock className="h-3 w-3" />
                                                        Забронировано
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-[#1C1917] shadow-xs backdrop-blur-xs">
                                                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                                        Свободно
                                                    </span>
                                                )}
                                            </div>
                                        )}

                                        {canManage && (
                                            <div className="absolute top-3 right-3 flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => openEditGift(gift)}
                                                    className="cursor-pointer rounded-lg bg-white/95 p-1.5 text-[#57534E] shadow-xs backdrop-blur-xs transition hover:text-[#1C1917]"
                                                    title="Редактировать подарок"
                                                    aria-label="Редактировать подарок"
                                                >
                                                    <Pencil className="h-4 w-4" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => deleteGift(gift)}
                                                    className="cursor-pointer rounded-lg bg-white/95 p-1.5 text-[#57534E] shadow-xs backdrop-blur-xs transition hover:bg-red-50 hover:text-red-600"
                                                    title="Удалить подарок"
                                                    aria-label="Удалить подарок"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    <div className="flex flex-1 flex-col justify-between p-5">
                                        <div>
                                            <div className="flex items-start justify-between gap-3">
                                                <h3 className="text-base font-semibold leading-snug text-[#1C1917]">
                                                    {gift.title}
                                                </h3>
                                            </div>

                                            {price && (
                                                <p className="mt-1.5 text-lg font-bold tracking-tight text-[#1C1917]">
                                                    {price}
                                                </p>
                                            )}

                                            {gift.description && (
                                                <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
                                                    {gift.description}
                                                </p>
                                            )}
                                        </div>

                                        <div className="mt-5 flex flex-col gap-2.5 border-t border-[#F2EDE6] pt-4">
                                            {gift.url && (
                                                <a
                                                    href={gift.url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#EAE4DC] bg-[#FAF8F5] px-3.5 py-2 text-xs font-semibold text-[#1C1917] transition hover:border-[#D6CEC2] hover:bg-[#F2EDE6]"
                                                >
                                                    <ExternalLink className="h-3.5 w-3.5 text-[#78716C]" />
                                                    <span>Открыть в магазине</span>
                                                </a>
                                            )}

                                            {canReserve && reservation && (
                                                <>
                                                    {reservation.is_reserved_by_me ? (
                                                        <button
                                                            type="button"
                                                            disabled={isPending}
                                                            onClick={() => cancelReservation(gift)}
                                                            className="w-full cursor-pointer rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60"
                                                        >
                                                            {isPending ? 'Отменяем…' : 'Отменить бронь'}
                                                        </button>
                                                    ) : reservation.is_reserved ? (
                                                        <button
                                                            type="button"
                                                            disabled
                                                            className="w-full cursor-not-allowed rounded-xl bg-[#F2EDE6] px-4 py-2.5 text-sm font-medium text-[#78716C]"
                                                        >
                                                            Уже забронировано
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            disabled={isPending}
                                                            onClick={() => reserveGift(gift)}
                                                            className="w-full cursor-pointer rounded-xl bg-[#E14D3A] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#C83D2B] disabled:cursor-not-allowed disabled:opacity-60"
                                                        >
                                                            {isPending ? 'Бронируем…' : 'Забронировать подарок'}
                                                        </button>
                                                    )}
                                                </>
                                            )}

                                            {viewerRole === 'guest' && (
                                                <Link
                                                    href={`/login?redirect=${redirectParam}`}
                                                    className="w-full rounded-xl border border-[#EAE4DC] bg-white px-4 py-2 text-center text-xs font-semibold text-[#57534E] transition hover:border-[#E14D3A] hover:text-[#E14D3A]"
                                                >
                                                    Войдите, чтобы забронировать
                                                </Link>
                                            )}
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>

            {canManage && (
                <>
                    <GiftFormModal
                        open={giftModalOpen}
                        onClose={() => setGiftModalOpen(false)}
                        wishlistId={wishlist.id}
                        gift={editingGift}
                    />
                    <WishlistFormModal
                        open={wishlistModalOpen}
                        onClose={() => setWishlistModalOpen(false)}
                        wishlist={wishlist}
                    />
                </>
            )}
        </AppLayout>
    );
}
