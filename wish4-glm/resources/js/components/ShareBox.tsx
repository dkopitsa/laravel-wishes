import { Form } from '@inertiajs/react';

import type { Wishlist } from '../types';
import { copyText } from '../lib/format';
import { notify } from '../lib/notice';
import Button from './Button';

const SHARE_QUESTION = 'Прежняя ссылка перестанет открывать список. Выпустить новую?';

async function copy(url: string): Promise<void> {
    const copied = await copyText(url);

    notify(
        copied
            ? { kind: 'success', message: 'Ссылка скопирована.' }
            : { kind: 'error', message: 'Не удалось скопировать ссылку.' },
    );
}

/** Ссылка на список: её отправляют близким, а владелец может перевыпустить её в любой момент. */
export default function ShareBox({ wishlist }: { wishlist: Wishlist }) {
    return (
        <div className="flex flex-wrap items-center gap-2">
            <input
                readOnly
                value={wishlist.share_url}
                onFocus={(event) => event.currentTarget.select()}
                aria-label="Ссылка на список"
                className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-700 shadow-xs"
            />
            <Button onClick={() => void copy(wishlist.share_url)}>Скопировать ссылку</Button>
            {wishlist.is_owner && (
                <Form
                    method="put"
                    action={`/wishlists/${wishlist.id}/share-token`}
                    options={{ preserveScroll: true }}
                    onBefore={() => window.confirm(SHARE_QUESTION)}
                >
                    {({ processing }) => (
                        <Button type="submit" disabled={processing}>
                            Новая ссылка
                        </Button>
                    )}
                </Form>
            )}
        </div>
    );
}
