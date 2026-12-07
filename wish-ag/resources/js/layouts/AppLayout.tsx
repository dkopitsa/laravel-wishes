import { Link, router, usePage } from '@inertiajs/react';
import { AlertTriangle, CheckCircle2, Gift, LogOut, Menu, WifiOff, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

import type { SharedProps } from '@/types';

interface AppLayoutProps {
    children: ReactNode;
    liveNotice?: string | null;
    onDismissLiveNotice?: () => void;
}

export default function AppLayout({ children, liveNotice, onDismissLiveNotice }: AppLayoutProps) {
    const page = usePage<SharedProps>();
    const user = page.props.auth.user;
    const flash = page.flash as Record<string, unknown> | undefined;
    const flashToast = typeof flash?.toast === 'string' ? flash.toast : null;
    const flashConflict = typeof flash?.conflict === 'string' ? flash.conflict : null;

    const [toast, setToast] = useState<string | null>(flashToast);
    const [conflict, setConflict] = useState<string | null>(flashConflict);
    const [networkError, setNetworkError] = useState<string | null>(null);
    const [isOffline, setIsOffline] = useState<boolean>(typeof navigator !== 'undefined' ? !navigator.onLine : false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    useEffect(() => {
        if (flashToast) {
            setToast(flashToast);
            const timer = window.setTimeout(() => setToast(null), 5000);
            return () => window.clearTimeout(timer);
        }
        return undefined;
    }, [flashToast, page.url]);

    useEffect(() => {
        if (flashConflict) {
            setConflict(flashConflict);
        }
    }, [flashConflict, page.url]);

    useEffect(() => {
        const handleOnline = () => {
            setIsOffline(false);
            setNetworkError(null);
        };
        const handleOffline = () => {
            setIsOffline(true);
        };

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        const removeNetworkErrorListener = router.on('networkError', () => {
            setNetworkError('Не удалось связаться с сервером. Проверьте подключение и попробуйте ещё раз.');
        });

        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
            removeNetworkErrorListener();
        };
    }, []);

    return (
        <div className="flex min-h-screen flex-col bg-[#FAF8F5] text-[#1C1917]">
            <header className="sticky top-0 z-30 border-b border-[#EAE4DC] bg-[#FAF8F5]/90 backdrop-blur-md">
                <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
                    <div className="flex items-center gap-6">
                        <Link
                            href={user ? '/wishlists' : '/'}
                            className="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-[#1C1917] transition hover:opacity-80"
                        >
                            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E14D3A] text-white shadow-sm">
                                <Gift className="h-5 w-5" />
                            </span>
                            <span>Wishly</span>
                        </Link>

                        {user && (
                            <nav className="hidden items-center gap-1 sm:flex">
                                <Link
                                    href="/wishlists"
                                    className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                                        page.url.startsWith('/wishlists')
                                            ? 'bg-[#1C1917] text-white'
                                            : 'text-[#57534E] hover:bg-[#EFEAE2] hover:text-[#1C1917]'
                                    }`}
                                >
                                    Мои списки
                                </Link>
                            </nav>
                        )}
                    </div>

                    <div className="hidden items-center gap-3 sm:flex">
                        {user ? (
                            <>
                                <div className="flex items-center gap-2 rounded-full border border-[#EAE4DC] bg-white px-3 py-1 text-sm">
                                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FDECE9] text-xs font-semibold text-[#C83D2B]">
                                        {user.name.slice(0, 1).toUpperCase()}
                                    </span>
                                    <span className="max-w-[160px] truncate font-medium text-[#1C1917]">
                                        {user.name}
                                    </span>
                                </div>
                                <Link
                                    href="/logout"
                                    method="post"
                                    as="button"
                                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#EAE4DC] bg-white px-3 py-1.5 text-sm font-medium text-[#57534E] transition hover:border-[#D6CEC2] hover:text-[#1C1917]"
                                >
                                    <LogOut className="h-4 w-4" />
                                    <span>Выйти</span>
                                </Link>
                            </>
                        ) : (
                            <>
                                <Link
                                    href="/login"
                                    className="rounded-lg px-3.5 py-2 text-sm font-medium text-[#57534E] transition hover:bg-[#EFEAE2] hover:text-[#1C1917]"
                                >
                                    Войти
                                </Link>
                                <Link
                                    href="/register"
                                    className="rounded-lg bg-[#1C1917] px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-[#292524]"
                                >
                                    Создать аккаунт
                                </Link>
                            </>
                        )}
                    </div>

                    <button
                        type="button"
                        onClick={() => setMobileMenuOpen((prev) => !prev)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#EAE4DC] bg-white text-[#1C1917] sm:hidden"
                        aria-label="Открыть меню"
                    >
                        {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                    </button>
                </div>

                {mobileMenuOpen && (
                    <div className="border-t border-[#EAE4DC] bg-white px-4 py-4 sm:hidden">
                        {user ? (
                            <div className="flex flex-col gap-3">
                                <div className="flex items-center gap-2.5 pb-2">
                                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FDECE9] text-sm font-semibold text-[#C83D2B]">
                                        {user.name.slice(0, 1).toUpperCase()}
                                    </span>
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold text-[#1C1917]">{user.name}</p>
                                        <p className="truncate text-xs text-[#78716C]">{user.email}</p>
                                    </div>
                                </div>
                                <Link
                                    href="/wishlists"
                                    onClick={() => setMobileMenuOpen(false)}
                                    className="rounded-lg bg-[#FAF8F5] px-3 py-2 text-sm font-medium text-[#1C1917]"
                                >
                                    Мои списки
                                </Link>
                                <Link
                                    href="/logout"
                                    method="post"
                                    as="button"
                                    className="flex items-center gap-2 rounded-lg border border-[#EAE4DC] px-3 py-2 text-left text-sm font-medium text-[#57534E]"
                                >
                                    <LogOut className="h-4 w-4" />
                                    <span>Выйти</span>
                                </Link>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-2">
                                <Link
                                    href="/login"
                                    onClick={() => setMobileMenuOpen(false)}
                                    className="rounded-lg border border-[#EAE4DC] px-3 py-2 text-center text-sm font-medium text-[#1C1917]"
                                >
                                    Войти
                                </Link>
                                <Link
                                    href="/register"
                                    onClick={() => setMobileMenuOpen(false)}
                                    className="rounded-lg bg-[#1C1917] px-3 py-2 text-center text-sm font-medium text-white"
                                >
                                    Создать аккаунт
                                </Link>
                            </div>
                        )}
                    </div>
                )}
            </header>

            <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
                {isOffline && (
                    <div
                        role="alert"
                        className="mt-4 flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
                    >
                        <WifiOff className="h-4 w-4 shrink-0" />
                        <span>Нет подключения к интернету. Изменения синхронизируются после восстановления связи.</span>
                    </div>
                )}

                {networkError && (
                    <div
                        role="alert"
                        className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
                    >
                        <div className="flex items-center gap-2.5">
                            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                            <span>{networkError}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setNetworkError(null)}
                            className="rounded-md p-1 text-red-700 hover:bg-red-100"
                            aria-label="Закрыть"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                )}

                {conflict && (
                    <div
                        role="alert"
                        className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-sm font-medium text-amber-950 shadow-sm"
                    >
                        <div className="flex items-center gap-2.5">
                            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
                            <span>{conflict}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setConflict(null)}
                            className="rounded-md p-1 text-amber-800 hover:bg-amber-100"
                            aria-label="Закрыть"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                )}

                {toast && (
                    <div
                        role="status"
                        className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 shadow-sm"
                    >
                        <div className="flex items-center gap-2.5">
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                            <span>{toast}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setToast(null)}
                            className="rounded-md p-1 text-emerald-700 hover:bg-emerald-100"
                            aria-label="Закрыть"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                )}

                {liveNotice && (
                    <div
                        role="status"
                        className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#EAE4DC] bg-white px-4 py-3 text-sm text-[#1C1917] shadow-sm"
                    >
                        <div className="flex items-center gap-2.5">
                            <span className="h-2 w-2 rounded-full bg-emerald-500" />
                            <span>{liveNotice}</span>
                        </div>
                        {onDismissLiveNotice && (
                            <button
                                type="button"
                                onClick={onDismissLiveNotice}
                                className="rounded-md p-1 text-[#78716C] hover:bg-[#FAF8F5]"
                                aria-label="Закрыть"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        )}
                    </div>
                )}
            </div>

            <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8">{children}</main>

            <footer className="border-t border-[#EAE4DC] py-6 text-center text-xs text-[#78716C]">
                <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                    Wishly — списки желаний с секретным бронированием подарков в реальном времени
                </div>
            </footer>
        </div>
    );
}
