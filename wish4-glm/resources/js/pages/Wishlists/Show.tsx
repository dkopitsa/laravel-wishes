import { Head, Link, Form, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';

import Button from '../../components/Button';
import GiftCard from '../../components/GiftCard';
import GiftFormDialog from '../../components/GiftFormDialog';
import LiveRefresh from '../../components/LiveRefresh';
import ShareBox from '../../components/ShareBox';
import WishlistSettingsForm from '../../components/WishlistSettingsForm';
import withLayout from '../../layouts/withLayout';
import { plural } from '../../lib/format';
import type { Gift, Wishlist } from '../../types';

const DELETE_QUESTION = 'Удалить список вместе с подарками? Это нельзя отменить.';

type GiftDialog = { mode: 'create' } | { mode: 'edit'; id: number };

interface Props {
    wishlist: Wishlist;
    gifts: Gift[];
    can_book: boolean;
}

export default function Show({ wishlist, gifts, can_book }: Props) {
    const { props } = usePage();
    const user = props.auth.user;
    const [editing, setEditing] = useState(false);
    const [dialog, setDialog] = useState<GiftDialog | null>(null);

    // Подарок, который изменяли, исчез из списка (например, удалён в другой вкладке) — окно больше не к чему применять.
    const editingGift = dialog?.mode === 'edit' ? (gifts.find((gift) => gift.id === dialog.id) ?? null) : null;

    useEffect(() => {
        if (dialog?.mode === 'edit' && !editingGift) {
            setDialog(null);
        }
    }, [dialog, editingGift]);

    return (
        <>
            <Head title={`${wishlist.title} — Вишлист`} />
            <div className="space-y-8">
                <header className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                            <p className="text-sm text-zinc-500">
                                {wishlist.is_owner ? 'Ваш список' : `Список пользователя ${wishlist.owner_name}`}
                            </p>
                            <h1 className="text-3xl font-bold tracking-tight text-zinc-900">{wishlist.title}</h1>
                        </div>
                        <LiveRefresh realtime={props.realtime} />
                    </div>

                    {wishlist.is_owner ? (
                        editing ? (
                            <WishlistSettingsForm wishlist={wishlist} onCancel={() => setEditing(false)} />
                        ) : (
                            <>
                                <p className="whitespace-pre-line text-zinc-600">
                                    {wishlist.description ?? 'Без описания'}
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    <Button onClick={() => setEditing(true)}>Изменить список</Button>
                                    <Form
                                        method="delete"
                                        action={`/wishlists/${wishlist.id}`}
                                        onBefore={() => window.confirm(DELETE_QUESTION)}
                                    >
                                        {({ processing }) => (
                                            <Button type="submit" variant="danger" disabled={processing}>
                                                Удалить список
                                            </Button>
                                        )}
                                    </Form>
                                </div>
                            </>
                        )
                    ) : (
                        wishlist.description && (
                            <p className="whitespace-pre-line text-zinc-600">{wishlist.description}</p>
                        )
                    )}

                    {!editing && (
                        <div className="space-y-2">
                            <h2 className="text-sm font-medium text-zinc-700">
                                {wishlist.is_owner ? 'Ссылка для близких' : 'Поделиться списком'}
                            </h2>
                            <ShareBox wishlist={wishlist} />
                        </div>
                    )}

                    <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
                        {wishlist.is_owner
                            ? 'Брони на подарки от вас скрыты: близкие сами выберут, что подарят, а список при этом обновляется у всех мгновенно.'
                            : 'Забронированный подарок видят все, кроме владельца списка. Бронь можно снять в любой момент.'}
                    </p>
                </header>

                <section className="space-y-4" aria-label="Подарки">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="text-xl font-semibold text-zinc-900">
                            Подарки{' '}
                            <span className="text-base font-normal text-zinc-500">
                                · {gifts.length} {plural(gifts.length, ['подарок', 'подарка', 'подаров'])}
                            </span>
                        </h2>
                        {wishlist.is_owner && (
                            <Button variant="primary" onClick={() => setDialog({ mode: 'create' })}>
                                Добавить подарок
                            </Button>
                        )}
                    </div>

                    {gifts.length === 0 ? (
                        <p className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center text-zinc-600">
                            {wishlist.is_owner
                                ? 'В списке пока нет подарков. Добавьте первый.'
                                : 'В списке пока нет подарков — загляните позже.'}
                        </p>
                    ) : (
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            {gifts.map((gift) => (
                                <GiftCard
                                    key={gift.id}
                                    gift={gift}
                                    wishlist={wishlist}
                                    canBook={can_book}
                                    onEdit={
                                        wishlist.is_owner
                                            ? (selected) => setDialog({ mode: 'edit', id: selected.id })
                                            : undefined
                                    }
                                />
                            ))}
                        </div>
                    )}

                    {!wishlist.is_owner && !can_book && (
                        <p className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-600">
                            {user ? (
                                'Бронировать подарки из этого списка нельзя.'
                            ) : (
                                <>
                                    Чтобы забронировать подарок,{' '}
                                    <Link href="/login" className="font-medium text-rose-700 hover:underline">
                                        войдите
                                    </Link>{' '}
                                    или{' '}
                                    <Link href="/register" className="font-medium text-rose-700 hover:underline">
                                        зарегистрируйтесь
                                    </Link>
                                    .
                                </>
                            )}
                        </p>
                    )}
                </section>
            </div>

            {dialog && (
                <GiftFormDialog
                    key={dialog.mode === 'edit' ? dialog.id : 'create'}
                    wishlist={wishlist}
                    gift={editingGift}
                    onClose={() => setDialog(null)}
                />
            )}
        </>
    );
}

Show.layout = withLayout;
