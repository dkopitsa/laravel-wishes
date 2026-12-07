import { useForm } from '@inertiajs/react';
import { X } from 'lucide-react';
import { useEffect, type FormEvent } from 'react';

interface WishlistFormModalProps {
    open: boolean;
    onClose: () => void;
    wishlist?: {
        id: number;
        title: string;
        description: string | null;
        event_date: string | null;
    } | null;
}

export default function WishlistFormModal({ open, onClose, wishlist }: WishlistFormModalProps) {
    const isEditing = Boolean(wishlist);

    const { data, setData, post, patch, processing, errors, reset, clearErrors } = useForm({
        title: wishlist?.title ?? '',
        description: wishlist?.description ?? '',
        event_date: wishlist?.event_date ?? '',
    });

    useEffect(() => {
        if (open) {
            setData({
                title: wishlist?.title ?? '',
                description: wishlist?.description ?? '',
                event_date: wishlist?.event_date ?? '',
            });
            clearErrors();
        }
    }, [open, wishlist, setData, clearErrors]);

    if (!open) {
        return null;
    }

    function submit(event: FormEvent) {
        event.preventDefault();
        if (wishlist) {
            patch(`/wishlists/${wishlist.id}`, {
                preserveScroll: true,
                onSuccess: () => {
                    onClose();
                },
            });
        } else {
            post('/wishlists', {
                onSuccess: () => {
                    reset();
                    onClose();
                },
            });
        }
    }

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-labelledby="wishlist-modal-title"
        >
            <div className="w-full max-w-lg rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-xl">
                <div className="flex items-center justify-between gap-4 border-b border-[#F2EDE6] pb-4">
                    <h2 id="wishlist-modal-title" className="text-lg font-semibold text-[#1C1917]">
                        {isEditing ? 'Редактировать список желаний' : 'Новый список желаний'}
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
                        <label htmlFor="wishlist-title" className="mb-1.5 block text-sm font-medium text-[#1C1917]">
                            Название списка <span className="text-[#E14D3A]">*</span>
                        </label>
                        <input
                            id="wishlist-title"
                            type="text"
                            required
                            maxLength={160}
                            value={data.title}
                            onChange={(e) => setData('title', e.target.value)}
                            placeholder="Например: День рождения 2026"
                            className="w-full rounded-xl border border-[#DDD5CA] bg-[#FAF8F5]/60 px-3.5 py-2.5 text-sm text-[#1C1917] transition outline-none placeholder:text-[#A8A29E] focus:border-[#E14D3A] focus:bg-white focus:ring-2 focus:ring-[#E14D3A]/15"
                        />
                        {errors.title && <p className="mt-1.5 text-xs text-red-600">{errors.title}</p>}
                    </div>

                    <div>
                        <label
                            htmlFor="wishlist-description"
                            className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                        >
                            Описание
                        </label>
                        <textarea
                            id="wishlist-description"
                            rows={3}
                            maxLength={2000}
                            value={data.description}
                            onChange={(e) => setData('description', e.target.value)}
                            placeholder="Пожелания по цвету, размерам или доставке..."
                            className="w-full rounded-xl border border-[#DDD5CA] bg-[#FAF8F5]/60 px-3.5 py-2.5 text-sm text-[#1C1917] transition outline-none placeholder:text-[#A8A29E] focus:border-[#E14D3A] focus:bg-white focus:ring-2 focus:ring-[#E14D3A]/15"
                        />
                        {errors.description && <p className="mt-1.5 text-xs text-red-600">{errors.description}</p>}
                    </div>

                    <div>
                        <label
                            htmlFor="wishlist-event-date"
                            className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                        >
                            Дата события <span className="text-xs font-normal text-[#78716C]">(необязательно)</span>
                        </label>
                        <input
                            id="wishlist-event-date"
                            type="date"
                            value={data.event_date}
                            onChange={(e) => setData('event_date', e.target.value)}
                            className="w-full rounded-xl border border-[#DDD5CA] bg-[#FAF8F5]/60 px-3.5 py-2.5 text-sm text-[#1C1917] transition outline-none focus:border-[#E14D3A] focus:bg-white focus:ring-2 focus:ring-[#E14D3A]/15"
                        />
                        {errors.event_date && <p className="mt-1.5 text-xs text-red-600">{errors.event_date}</p>}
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
                            {processing ? 'Сохранение…' : isEditing ? 'Сохранить изменения' : 'Создать список'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
