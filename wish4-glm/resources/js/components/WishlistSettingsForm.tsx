import { Form, usePage } from '@inertiajs/react';

import type { Wishlist } from '../types';
import { currencyLabel } from '../lib/format';
import Button from './Button';
import { Field, Select, TextInput } from './Field';

/** Настройки списка, доступные только владельцу: название, описание и валюта цен. */
export default function WishlistSettingsForm({ wishlist, onCancel }: { wishlist: Wishlist; onCancel: () => void }) {
    const { props } = usePage();

    return (
        <Form
            method="put"
            action={`/wishlists/${wishlist.id}`}
            options={{ preserveScroll: true }}
            onSuccess={onCancel}
            className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs"
        >
            {({ errors, processing }) => (
                <>
                    <Field label="Название" name="title" error={errors.title}>
                        <TextInput
                            id="wishlist-title"
                            name="title"
                            required
                            maxLength={100}
                            defaultValue={wishlist.title}
                            invalid={!!errors.title}
                        />
                    </Field>
                    <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
                        <Field label="Валюта" name="currency" error={errors.currency}>
                            <Select
                                id="wishlist-currency"
                                name="currency"
                                defaultValue={wishlist.currency}
                                invalid={!!errors.currency}
                            >
                                {props.currencies.map((currency) => (
                                    <option key={currency} value={currency}>
                                        {currencyLabel(currency)}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        <Field
                            label="Описание"
                            name="description"
                            error={errors.description}
                            hint="Например, дата праздника или пожелания."
                        >
                            <TextInput
                                id="wishlist-description"
                                name="description"
                                maxLength={1000}
                                defaultValue={wishlist.description ?? ''}
                                invalid={!!errors.description}
                            />
                        </Field>
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button onClick={onCancel}>Отмена</Button>
                        <Button type="submit" variant="primary" disabled={processing}>
                            {processing ? 'Сохраняю…' : 'Сохранить'}
                        </Button>
                    </div>
                </>
            )}
        </Form>
    );
}
