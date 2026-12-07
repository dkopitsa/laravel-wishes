import { Link, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';

import Toasts from '../components/Toasts';

const LINK = 'rounded-lg px-3 py-1.5 text-sm font-medium transition';

/** Общая рамка страниц: шапка с навигацией, содержимое и уведомления. */
export default function AppLayout({ children }: { children: ReactNode }) {
    const { props, url } = usePage();
    const user = props.auth.user;

    return (
        <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900">
            <header className="border-b border-zinc-200 bg-white">
                <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
                    <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                        <span aria-hidden="true">🎁</span>
                        <span>Вишлист</span>
                    </Link>
                    <div className="flex items-center gap-1 sm:gap-2">
                        {user ? (
                            <>
                                <Link
                                    href="/wishlists"
                                    className={`${LINK} ${url.startsWith('/wishlists') ? 'bg-rose-50 text-rose-700' : 'text-zinc-700 hover:bg-zinc-100'}`}
                                >
                                    Мои списки
                                </Link>
                                <span className="hidden max-w-40 truncate px-2 text-sm text-zinc-500 md:inline">
                                    {user.name}
                                </span>
                                <Link
                                    method="post"
                                    href="/logout"
                                    as="button"
                                    className={`${LINK} text-zinc-700 hover:bg-zinc-100`}
                                >
                                    Выйти
                                </Link>
                            </>
                        ) : (
                            <>
                                <Link href="/login" className={`${LINK} text-zinc-700 hover:bg-zinc-100`}>
                                    Войти
                                </Link>
                                <Link href="/register" className={`${LINK} bg-rose-600 text-white hover:bg-rose-700`}>
                                    Регистрация
                                </Link>
                            </>
                        )}
                    </div>
                </nav>
            </header>
            <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:py-10">{children}</main>
            <Toasts />
        </div>
    );
}
