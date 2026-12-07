import { useEffect } from 'react';
import type { ReactNode } from 'react';

import Button from './Button';

interface DialogProps {
    title: string;
    onClose: () => void;
    children: ReactNode;
}

/** Модальное окно поверх страницы: закрывается кнопкой, клавишей Esc или кликом мимо панели. */
export default function Dialog({ title, onClose, children }: DialogProps) {
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };

        document.addEventListener('keydown', onKeyDown);

        return () => document.removeEventListener('keydown', onKeyDown);
    }, [onClose]);

    return (
        <div className="fixed inset-0 z-40 flex items-end justify-center p-4 sm:items-center">
            <button
                type="button"
                aria-label="Закрыть окно"
                onClick={onClose}
                className="absolute inset-0 cursor-default bg-zinc-900/50 backdrop-blur-sm"
            />
            <div
                role="dialog"
                aria-modal="true"
                aria-label={title}
                className="relative max-h-full w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
            >
                <div className="mb-4 flex items-start justify-between gap-4">
                    <h2 className="text-lg font-semibold text-zinc-900">{title}</h2>
                    <Button variant="ghost" onClick={onClose} aria-label="Закрыть" className="-mr-2 px-2">
                        ✕
                    </Button>
                </div>
                {children}
            </div>
        </div>
    );
}
