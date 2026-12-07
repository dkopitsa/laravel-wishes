import { Form } from '@inertiajs/react';

import type { Gift, Wishlist } from '../types';
import { priceInputValue } from '../lib/format';
import Button from './Button';
import Dialog from './Dialog';
import { Field, TextInput, Textarea } from './Field';

interface GiftFormDialogProps {
    wishlist: Wishlist;
    /** `null` добавляет подарок, иначе изменяет его. */
    gift: Gift | null;
    onClose: () => void;
}

export default function GiftFormDialog({ wishlist, gift, onClose }: GiftFormDialogProps) {
    const action = gift ? `/wishlists/${wishlist.id}/gifts/${gift.id}` : `/wishlists/${wishlist.id}/gifts`;

    return (
        <Dialog title={gift ? 'Изменить подарок' : 'Новый подарок'} onClose={onClose}>
            <Form
                action={action}
                method={gift ? 'put' : 'post'}
                options={{ preserveScroll: true }}
                onSuccess={onClose}
                className="space-y-4"
            >
                {({ errors, processing, progress }) => (
                    <>
                        <Field label="Название" name="title" error={errors.title}>
                            <TextInput
                                id="gift-title"
                                name="title"
                                required
                                maxLength={200}
                                defaultValue={gift?.title}
                                placeholder="Например, беспроводные наушники"
                                invalid={!!errors.title}
                            />
                        </Field>
                        <Field
                            label="Описание"
                            name="description"
                            error={errors.description}
                            hint="Необязательно: цвет, модель, размер."
                        >
                            <Textarea
                                id="gift-description"
                                name="description"
                                rows={3}
                                maxLength={2000}
                                defaultValue={gift?.description ?? ''}
                                invalid={!!errors.description}
                            />
                        </Field>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label={`Цена, ${wishlist.currency}`} name="price" error={errors.price}>
                                <TextInput
                                    id="gift-price"
                                    name="price"
                                    inputMode="decimal"
                                    defaultValue={priceInputValue(gift?.price)}
                                    placeholder="0"
                                    invalid={!!errors.price}
                                />
                            </Field>
                            <Field label="Ссылка на магазин" name="link" error={errors.link}>
                                <TextInput
                                    id="gift-link"
                                    name="link"
                                    type="url"
                                    defaultValue={gift?.link ?? ''}
                                    placeholder="https://"
                                    invalid={!!errors.link}
                                />
                            </Field>
                        </div>
                        <Field
                            label="Изображение"
                            name="image"
                            error={errors.image ?? errors.image_url}
                            hint="Картинка с устройства (до 4 МБ) или прямая ссылка на неё."
                        >
                            <div className="flex flex-wrap items-center gap-3">
                                {gift?.image && (
                                    <img
                                        src={gift.image}
                                        alt=""
                                        className="size-16 rounded-xl object-cover ring-1 ring-zinc-200"
                                    />
                                )}
                                <TextInput
                                    id="gift-image"
                                    name="image"
                                    type="file"
                                    accept="image/png,image/jpeg,image/gif,image/webp,image/bmp"
                                    className="py-1.5"
                                    invalid={!!errors.image}
                                />
                            </div>
                            <TextInput
                                id="gift-image-url"
                                name="image_url"
                                type="url"
                                defaultValue={gift?.image_link ?? ''}
                                placeholder="https://…/kartinka.jpg"
                                aria-label="Ссылка на изображение"
                                className="mt-2"
                                invalid={!!errors.image_url}
                            />
                        </Field>
                        {gift?.image && (
                            <label className="flex items-center gap-2 text-sm text-zinc-700">
                                <input
                                    type="checkbox"
                                    name="remove_image"
                                    value="1"
                                    className="size-4 rounded border-zinc-300 accent-rose-600"
                                />
                                Удалить текущее изображение
                            </label>
                        )}
                        {progress && <p className="text-xs text-zinc-500">Загрузка файла: {progress.percentage}%</p>}
                        <div className="flex justify-end gap-2 pt-2">
                            <Button onClick={onClose}>Отмена</Button>
                            <Button type="submit" variant="primary" disabled={processing}>
                                {processing ? 'Сохраняю…' : 'Сохранить'}
                            </Button>
                        </div>
                    </>
                )}
            </Form>
        </Dialog>
    );
}
