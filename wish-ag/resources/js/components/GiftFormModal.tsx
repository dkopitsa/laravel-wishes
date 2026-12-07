import { useForm } from '@inertiajs/react';
import { Image as ImageIcon, Link2, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';

import type { GiftView } from '@/types';

interface GiftFormModalProps {
    open: boolean;
    onClose: () => void;
    wishlistId: number;
    gift?: GiftView | null;
}

type ImageMode = 'url' | 'file';

export default function GiftFormModal({ open, onClose, wishlistId, gift }: GiftFormModalProps) {
    const isEditing = Boolean(gift);
    const [imageMode, setImageMode] = useState<ImageMode>('url');
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);

    const { data, setData, post, processing, errors, reset, clearErrors, transform } = useForm<{
        title: string;
        description: string;
        price: string;
        currency: string;
        url: string;
        image_url: string;
        image_file: File | null;
        remove_image: boolean;
    }>({
        title: '',
        description: '',
        price: '',
        currency: 'RUB',
        url: '',
        image_url: '',
        image_file: null,
        remove_image: false,
    });

    useEffect(() => {
        if (!open) {
            return;
        }
        const initialMode: ImageMode = gift?.has_uploaded_image ? 'file' : 'url';
        setImageMode(initialMode);
        setPreviewUrl(gift?.image_url ?? null);
        setData({
            title: gift?.title ?? '',
            description: gift?.description ?? '',
            price: gift?.price ?? '',
            currency: gift?.currency ?? 'RUB',
            url: gift?.url ?? '',
            image_url: gift && !gift.has_uploaded_image ? (gift.image_url ?? '') : '',
            image_file: null,
            remove_image: false,
        });
        clearErrors();
    }, [open, gift, setData, clearErrors]);

    useEffect(() => {
        if (!data.image_file) {
            return undefined;
        }
        const objectUrl = URL.createObjectURL(data.image_file);
        setPreviewUrl(objectUrl);
        return () => URL.revokeObjectURL(objectUrl);
    }, [data.image_file]);

    if (!open) {
        return null;
    }

    function submit(event: FormEvent) {
        event.preventDefault();

        const targetUrl = gift ? `/wishlists/${wishlistId}/gifts/${gift.id}` : `/wishlists/${wishlistId}/gifts`;

        transform((current) => {
            const payload: Record<string, unknown> = {
                title: current.title,
                description: current.description,
                price: current.price,
                currency: current.currency,
                url: current.url,
                image_url: imageMode === 'url' ? current.image_url : '',
                remove_image: current.remove_image,
            };
            if (imageMode === 'file' && current.image_file) {
                payload.image_file = current.image_file;
            }
            if (gift) {
                payload._method = 'PATCH';
            }
            return payload;
        });

        post(targetUrl, {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                reset();
                onClose();
            },
        });
    }

    const activePreview = data.remove_image
        ? null
        : imageMode === 'url'
          ? data.image_url || (gift?.has_uploaded_image ? null : gift?.image_url) || null
          : previewUrl;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#1C1917]/50 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-labelledby="gift-modal-title"
        >
            <div className="my-8 w-full max-w-xl rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-xl">
                <div className="flex items-center justify-between gap-4 border-b border-[#F2EDE6] pb-4">
                    <h2 id="gift-modal-title" className="text-lg font-semibold text-[#1C1917]">
                        {isEditing ? 'Редактировать подарок' : 'Добавить подарок'}
                    </h2>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg p-1.5 text-[#78716C] transition hover:bg-[#FAF8F5] hover:text-[#1C1917]"
                        aria-label="Закрыть"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                <form onSubmit={submit} className="mt-5 flex flex-col gap-4">
                    <div>
                        <label htmlFor="gift-title" className="mb-1.5 block text-sm font-medium text-[#1C1917]">
                            Название <span className="text-[#E14D3A]">*</span>
                        </label>
                        <input
                            id="gift-title"
                            type="text"
                            required
                            maxLength={200}
                            value={data.title}
                            onChange={(e) => setData('title', e.target.value)}
                            placeholder="Например: Беспроводные наушники Sony WH-1000XM5"
                            className="w-full rounded-xl border border-[#DDD5CA] bg-[#FAF8F5]/60 px-3.5 py-2.5 text-sm text-[#1C1917] transition outline-none placeholder:text-[#A8A29E] focus:border-[#E14D3A] focus:bg-white focus:ring-2 focus:ring-[#E14D3A]/15"
                        />
                        {errors.title && <p className="mt-1.5 text-xs text-red-600">{errors.title}</p>}
                    </div>

                    <div>
                        <label htmlFor="gift-description" className="mb-1.5 block text-sm font-medium text-[#1C1917]">
                            Описание
                        </label>
                        <textarea
                            id="gift-description"
                            rows={2}
                            maxLength={2000}
                            value={data.description}
                            onChange={(e) => setData('description', e.target.value)}
                            placeholder="Цвет, размер, комплектация или комментарий для друзей..."
                            className="w-full rounded-xl border border-[#DDD5CA] bg-[#FAF8F5]/60 px-3.5 py-2.5 text-sm text-[#1C1917] transition outline-none placeholder:text-[#A8A29E] focus:border-[#E14D3A] focus:bg-white focus:ring-2 focus:ring-[#E14D3A]/15"
                        />
                        {errors.description && <p className="mt-1.5 text-xs text-red-600">{errors.description}</p>}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="sm:col-span-2">
                            <label htmlFor="gift-price" className="mb-1.5 block text-sm font-medium text-[#1C1917]">
                                Ориентировочная цена
                            </label>
                            <input
                                id="gift-price"
                                type="number"
                                min="0"
                                step="0.01"
                                value={data.price}
                                onChange={(e) => setData('price', e.target.value)}
                                placeholder="4990"
                                className="w-full rounded-xl border border-[#DDD5CA] bg-[#FAF8F5]/60 px-3.5 py-2.5 text-sm text-[#1C1917] transition outline-none placeholder:text-[#A8A29E] focus:border-[#E14D3A] focus:bg-white focus:ring-2 focus:ring-[#E14D3A]/15"
                            />
                            {errors.price && <p className="mt-1.5 text-xs text-red-600">{errors.price}</p>}
                        </div>
                        <div>
                            <label htmlFor="gift-currency" className="mb-1.5 block text-sm font-medium text-[#1C1917]">
                                Валюта
                            </label>
                            <select
                                id="gift-currency"
                                value={data.currency}
                                onChange={(e) => setData('currency', e.target.value)}
                                className="w-full rounded-xl border border-[#DDD5CA] bg-[#FAF8F5]/60 px-3 py-2.5 text-sm text-[#1C1917] transition outline-none focus:border-[#E14D3A] focus:bg-white focus:ring-2 focus:ring-[#E14D3A]/15"
                            >
                                <option value="RUB">RUB (₽)</option>
                                <option value="USD">USD ($)</option>
                                <option value="EUR">EUR (€)</option>
                            </select>
                            {errors.currency && <p className="mt-1.5 text-xs text-red-600">{errors.currency}</p>}
                        </div>
                    </div>

                    <div>
                        <label htmlFor="gift-url" className="mb-1.5 block text-sm font-medium text-[#1C1917]">
                            Ссылка на магазин
                        </label>
                        <input
                            id="gift-url"
                            type="url"
                            value={data.url}
                            onChange={(e) => setData('url', e.target.value)}
                            placeholder="https://example.com/product"
                            className="w-full rounded-xl border border-[#DDD5CA] bg-[#FAF8F5]/60 px-3.5 py-2.5 text-sm text-[#1C1917] transition outline-none placeholder:text-[#A8A29E] focus:border-[#E14D3A] focus:bg-white focus:ring-2 focus:ring-[#E14D3A]/15"
                        />
                        {errors.url && <p className="mt-1.5 text-xs text-red-600">{errors.url}</p>}
                    </div>

                    <div className="rounded-xl border border-[#EAE4DC] bg-[#FAF8F5]/60 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-sm font-medium text-[#1C1917]">
                                <ImageIcon className="h-4 w-4 text-[#78716C]" />
                                Изображение
                            </span>
                            <div className="inline-flex rounded-lg border border-[#EAE4DC] bg-white p-0.5 text-xs">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setImageMode('url');
                                        setData('image_file', null);
                                        setData('remove_image', false);
                                    }}
                                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                                        imageMode === 'url'
                                            ? 'bg-[#1C1917] text-white'
                                            : 'text-[#57534E] hover:text-[#1C1917]'
                                    }`}
                                >
                                    <Link2 className="h-3 w-3" />
                                    По ссылке
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setImageMode('file');
                                        setData('remove_image', false);
                                    }}
                                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                                        imageMode === 'file'
                                            ? 'bg-[#1C1917] text-white'
                                            : 'text-[#57534E] hover:text-[#1C1917]'
                                    }`}
                                >
                                    <Upload className="h-3 w-3" />
                                    Загрузить файл
                                </button>
                            </div>
                        </div>

                        {imageMode === 'url' ? (
                            <div className="mt-3">
                                <input
                                    type="url"
                                    value={data.image_url}
                                    onChange={(e) => {
                                        setData('image_url', e.target.value);
                                        setData('remove_image', false);
                                    }}
                                    placeholder="https://example.com/photo.jpg"
                                    className="w-full rounded-lg border border-[#DDD5CA] bg-white px-3 py-2 text-sm text-[#1C1917] outline-none placeholder:text-[#A8A29E] focus:border-[#E14D3A] focus:ring-2 focus:ring-[#E14D3A]/15"
                                />
                                {errors.image_url && <p className="mt-1.5 text-xs text-red-600">{errors.image_url}</p>}
                            </div>
                        ) : (
                            <div className="mt-3">
                                <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => {
                                        const file = e.target.files?.[0] ?? null;
                                        setData('image_file', file);
                                        setData('remove_image', false);
                                    }}
                                    className="block w-full cursor-pointer text-xs text-[#57534E] file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-[#1C1917] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-[#292524]"
                                />
                                <p className="mt-1 text-xs text-[#78716C]">PNG, JPG, WebP или GIF до 4 МБ</p>
                                {errors.image_file && (
                                    <p className="mt-1.5 text-xs text-red-600">{errors.image_file}</p>
                                )}
                            </div>
                        )}

                        {activePreview && (
                            <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-[#EAE4DC] bg-white p-2">
                                <div className="flex items-center gap-3 overflow-hidden">
                                    <img
                                        src={activePreview}
                                        alt="Предпросмотр"
                                        className="h-12 w-12 shrink-0 rounded-md object-cover"
                                    />
                                    <span className="truncate text-xs text-[#57534E]">
                                        {data.image_file?.name ?? 'Текущее изображение'}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setData('image_file', null);
                                        setData('image_url', '');
                                        setData('remove_image', true);
                                        setPreviewUrl(null);
                                    }}
                                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                                >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Удалить
                                </button>
                            </div>
                        )}
                    </div>

                    <div className="mt-2 flex items-center justify-end gap-2.5 border-t border-[#F2EDE6] pt-4">
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-xl border border-[#EAE4DC] bg-white px-4 py-2 text-sm font-medium text-[#57534E] transition hover:bg-[#FAF8F5]"
                        >
                            Отмена
                        </button>
                        <button
                            type="submit"
                            disabled={processing}
                            className="cursor-pointer rounded-xl bg-[#E14D3A] px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#C83D2B] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {processing ? 'Сохранение…' : isEditing ? 'Сохранить' : 'Добавить подарок'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
