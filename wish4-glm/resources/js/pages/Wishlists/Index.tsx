import { Form, Link, usePage } from '@inertiajs/react';

import Button from '../../components/Button';
import { Field, Select, TextInput } from '../../components/Field';
import withLayout from '../../layouts/withLayout';
import { copyText, currencyLabel, plural } from '../../lib/format';
import { notify } from '../../lib/notice';
import type { WishlistSummary } from '../../types';

async function copyLink(url: string): Promise<void> {
    const copied = await copyText(url);

    notify(
        copied
            ? { kind: 'success', message: 'Ссылка скопирована.' }
            : { kind: 'error', message: 'Не удалось скопировать ссылку.' },
    );
}

function WishlistCard({ wishlist }: { wishlist: WishlistSummary }) {
    const manageUrl = `/wishlists/${wishlist.id}`;

    return (
        <article className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
            <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-semibold text-zinc-900">
                    <Link href={manageUrl} className="hover:text-rose-700 hover:underline">
                        {wishlist.title}
                    </Link>
                </h2>
                <span className="shrink-0 rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs text-zinc-600">
                    {wishlist.gifts_count} {plural(wishlist.gifts_count, ['подарок', 'подарка', 'подаров'])}
                </span>
            </div>
            <p className="line-clamp-2 min-h-10 text-sm text-zinc-600">{wishlist.description ?? 'Без описания'}</p>
            <div className="mt-auto flex flex-wrap gap-2">
                <Link
                    href={manageUrl}
                    className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-rose-700"
                >
                    Открыть список
                </Link>
                <Button onClick={() => void copyLink(wishlist.share_url)}>Скопировать ссылку</Button>
            </div>
        </article>
    );
}

interface Props {
    wishlists: WishlistSummary[];
}

export default function Index({ wishlists }: Props) {
    const { props } = usePage();

    return (
        <div className="space-y-8">
            <header>
                <h1 className="text-3xl font-bold tracking-tight text-zinc-900">Мои списки</h1>
                <p className="mt-2 max-w-2xl text-zinc-600">
                    Создайте список подарков и отправьте ссылку близким. Они забронируют подарки сами, а вы не увидите
                    ничего, что испортит сюрприз.
                </p>
            </header>

            <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs sm:p-6">
                <h2 className="text-lg font-semibold text-zinc-900">Новый список</h2>
                <Form action="/wishlists" method="post" resetOnSuccess className="mt-4 grid gap-4 sm:grid-cols-3">
                    {({ errors, processing }) => (
                        <>
                            <Field label="Название" name="title" error={errors.title}>
                                <TextInput
                                    id="new-wishlist-title"
                                    name="title"
                                    required
                                    maxLength={100}
                                    placeholder="День рождения"
                                    invalid={!!errors.title}
                                />
                            </Field>
                            <Field label="Валюта" name="currency" error={errors.currency}>
                                <Select
                                    id="new-wishlist-currency"
                                    name="currency"
                                    defaultValue="RUB"
                                    invalid={!!errors.currency}
                                >
                                    {props.currencies.map((currency) => (
                                        <option key={currency} value={currency}>
                                            {currencyLabel(currency)}
                                        </option>
                                    ))}
                                </Select>
                            </Field>
                            <Field label="Описание" name="description" error={errors.description}>
                                <TextInput
                                    id="new-wishlist-description"
                                    name="description"
                                    maxLength={1000}
                                    placeholder="Когда празднуем и что важно"
                                    invalid={!!errors.description}
                                />
                            </Field>
                            <div className="sm:col-span-3">
                                <Button type="submit" variant="primary" disabled={processing}>
                                    {processing ? 'Создаём…' : 'Создать список'}
                                </Button>
                            </div>
                        </>
                    )}
                </Form>
            </section>

            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Списки">
                {wishlists.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-zinc-300 p-8 text-center text-zinc-600 sm:col-span-2 lg:col-span-3">
                        У вас пока нет списков. Создайте первый — например, к ближайшему празднику.
                    </p>
                ) : (
                    wishlists.map((wishlist) => <WishlistCard key={wishlist.id} wishlist={wishlist} />)
                )}
            </section>
        </div>
    );
}

Index.layout = withLayout;
