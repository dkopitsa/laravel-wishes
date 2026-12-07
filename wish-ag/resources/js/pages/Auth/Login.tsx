import { Head, Link, useForm } from '@inertiajs/react';
import { LogIn } from 'lucide-react';
import type { FormEvent } from 'react';

import AppLayout from '@/layouts/AppLayout';

interface LoginProps {
    redirect: string | null;
}

export default function Login({ redirect }: LoginProps) {
    const { data, setData, post, processing, errors } = useForm({
        email: '',
        password: '',
        remember: true,
        redirect: redirect ?? '',
    });

    function submit(event: FormEvent) {
        event.preventDefault();
        post('/login');
    }

    const registerHref = redirect ? `/register?redirect=${encodeURIComponent(redirect)}` : '/register';

    return (
        <AppLayout>
            <Head title="Вход — Wishly" />

            <div className="mx-auto max-w-md py-6 sm:py-12">
                <div className="rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-xs sm:p-8">
                    <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDECE9] text-[#E14D3A]">
                            <LogIn className="h-5 w-5" />
                        </span>
                        <div>
                            <h1 className="text-xl font-semibold text-[#1C1917]">Вход в аккаунт</h1>
                            <p className="text-sm text-[#78716C]">Управляйте списками и бронируйте подарки</p>
                        </div>
                    </div>

                    <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
                        <div>
                            <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-[#1C1917]">
                                Email
                            </label>
                            <input
                                id="email"
                                type="email"
                                required
                                autoComplete="email"
                                value={data.email}
                                onChange={(e) => setData('email', e.target.value)}
                                placeholder="you@example.com"
                                className="w-full rounded-xl border border-[#DDD5CA] bg-[#FAF8F5]/60 px-3.5 py-2.5 text-sm text-[#1C1917] transition outline-none focus:border-[#E14D3A] focus:bg-white focus:ring-2 focus:ring-[#E14D3A]/15"
                            />
                            {errors.email && <p className="mt-1.5 text-xs text-red-600">{errors.email}</p>}
                        </div>

                        <div>
                            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-[#1C1917]">
                                Пароль
                            </label>
                            <input
                                id="password"
                                type="password"
                                required
                                autoComplete="current-password"
                                value={data.password}
                                onChange={(e) => setData('password', e.target.value)}
                                className="w-full rounded-xl border border-[#DDD5CA] bg-[#FAF8F5]/60 px-3.5 py-2.5 text-sm text-[#1C1917] transition outline-none focus:border-[#E14D3A] focus:bg-white focus:ring-2 focus:ring-[#E14D3A]/15"
                            />
                            {errors.password && <p className="mt-1.5 text-xs text-red-600">{errors.password}</p>}
                        </div>

                        <label className="flex cursor-pointer items-center gap-2 text-sm text-[#57534E]">
                            <input
                                type="checkbox"
                                checked={data.remember}
                                onChange={(e) => setData('remember', e.target.checked)}
                                className="h-4 w-4 rounded border-[#DDD5CA] accent-[#E14D3A]"
                            />
                            <span>Запомнить меня</span>
                        </label>

                        <button
                            type="submit"
                            disabled={processing}
                            className="mt-2 w-full cursor-pointer rounded-xl bg-[#E14D3A] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#C83D2B] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {processing ? 'Входим…' : 'Войти'}
                        </button>
                    </form>

                    <p className="mt-6 text-center text-sm text-[#78716C]">
                        Нет аккаунта?{' '}
                        <Link href={registerHref} className="font-semibold text-[#E14D3A] hover:underline">
                            Зарегистрироваться
                        </Link>
                    </p>
                </div>
            </div>
        </AppLayout>
    );
}
