import { Head, Link, useForm } from '@inertiajs/react';
import { UserPlus } from 'lucide-react';
import type { FormEvent } from 'react';

import AppLayout from '@/layouts/AppLayout';

interface RegisterProps {
    redirect: string | null;
}

export default function Register({ redirect }: RegisterProps) {
    const { data, setData, post, processing, errors } = useForm({
        name: '',
        email: '',
        password: '',
        password_confirmation: '',
        redirect: redirect ?? '',
    });

    function submit(event: FormEvent) {
        event.preventDefault();
        post('/register');
    }

    const loginHref = redirect ? `/login?redirect=${encodeURIComponent(redirect)}` : '/login';

    return (
        <AppLayout>
            <Head title="Регистрация — Wishly" />

            <div className="mx-auto max-w-md py-6 sm:py-12">
                <div className="rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-xs sm:p-8">
                    <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDECE9] text-[#E14D3A]">
                            <UserPlus className="h-5 w-5" />
                        </span>
                        <div>
                            <h1 className="text-xl font-semibold text-[#1C1917]">Регистрация</h1>
                            <p className="text-sm text-[#78716C]">Создайте аккаунт за полминуты</p>
                        </div>
                    </div>

                    <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
                        <div>
                            <label htmlFor="name" className="mb-1.5 block text-sm font-medium text-[#1C1917]">
                                Имя
                            </label>
                            <input
                                id="name"
                                type="text"
                                required
                                maxLength={100}
                                autoComplete="name"
                                value={data.name}
                                onChange={(e) => setData('name', e.target.value)}
                                placeholder="Анна"
                                className="w-full rounded-xl border border-[#DDD5CA] bg-[#FAF8F5]/60 px-3.5 py-2.5 text-sm text-[#1C1917] transition outline-none focus:border-[#E14D3A] focus:bg-white focus:ring-2 focus:ring-[#E14D3A]/15"
                            />
                            {errors.name && <p className="mt-1.5 text-xs text-red-600">{errors.name}</p>}
                        </div>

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
                                placeholder="anna@example.com"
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
                                minLength={8}
                                autoComplete="new-password"
                                value={data.password}
                                onChange={(e) => setData('password', e.target.value)}
                                placeholder="Минимум 8 символов"
                                className="w-full rounded-xl border border-[#DDD5CA] bg-[#FAF8F5]/60 px-3.5 py-2.5 text-sm text-[#1C1917] transition outline-none focus:border-[#E14D3A] focus:bg-white focus:ring-2 focus:ring-[#E14D3A]/15"
                            />
                            {errors.password && <p className="mt-1.5 text-xs text-red-600">{errors.password}</p>}
                        </div>

                        <div>
                            <label
                                htmlFor="password_confirmation"
                                className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                            >
                                Повторите пароль
                            </label>
                            <input
                                id="password_confirmation"
                                type="password"
                                required
                                minLength={8}
                                autoComplete="new-password"
                                value={data.password_confirmation}
                                onChange={(e) => setData('password_confirmation', e.target.value)}
                                className="w-full rounded-xl border border-[#DDD5CA] bg-[#FAF8F5]/60 px-3.5 py-2.5 text-sm text-[#1C1917] transition outline-none focus:border-[#E14D3A] focus:bg-white focus:ring-2 focus:ring-[#E14D3A]/15"
                            />
                        </div>

                        <button
                            type="submit"
                            disabled={processing}
                            className="mt-2 w-full cursor-pointer rounded-xl bg-[#E14D3A] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#C83D2B] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {processing ? 'Создаём аккаунт…' : 'Создать аккаунт'}
                        </button>
                    </form>

                    <p className="mt-6 text-center text-sm text-[#78716C]">
                        Уже есть аккаунт?{' '}
                        <Link href={loginHref} className="font-semibold text-[#E14D3A] hover:underline">
                            Войти
                        </Link>
                    </p>
                </div>
            </div>
        </AppLayout>
    );
}
