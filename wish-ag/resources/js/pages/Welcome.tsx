import { Head, Link } from '@inertiajs/react';
import { ArrowRight, EyeOff, Gift, Share2, Sparkles, Zap } from 'lucide-react';

import AppLayout from '@/layouts/AppLayout';

interface WelcomeProps {
    is_authenticated: boolean;
}

export default function Welcome({ is_authenticated }: WelcomeProps) {
    return (
        <AppLayout>
            <Head title="Wishly — Списки желаний и совместное бронирование подарков" />

            <section className="relative overflow-hidden rounded-3xl border border-[#EAE4DC] bg-white px-6 py-14 shadow-xs sm:px-12 sm:py-20">
                <div className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[#FDECE9] blur-3xl" />
                <div className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-amber-100/70 blur-3xl" />

                <div className="relative mx-auto max-w-3xl text-center">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F3D5CF] bg-[#FEF6F4] px-3.5 py-1 text-xs font-semibold text-[#C83D2B]">
                        <Sparkles className="h-3.5 w-3.5" />
                        Сюрприз под надёжной защитой
                    </span>

                    <h1 className="mt-6 font-serif text-4xl leading-tight tracking-tight text-[#1C1917] sm:text-6xl">
                        Дарите подарки, о которых <span className="italic text-[#E14D3A]">действительно</span> мечтают
                    </h1>

                    <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-[#57534E] sm:text-lg">
                        Соберите список желаний с ценами, ссылками и фото, отправьте друзьям одну уникальную ссылку — и
                        они смогут бронировать подарки в реальном времени без дублей и спойлеров.
                    </p>

                    <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
                        {is_authenticated ? (
                            <Link
                                href="/wishlists"
                                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E14D3A] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#C83D2B] sm:w-auto"
                            >
                                <span>Перейти к моим спискам</span>
                                <ArrowRight className="h-4 w-4" />
                            </Link>
                        ) : (
                            <>
                                <Link
                                    href="/register"
                                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E14D3A] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#C83D2B] sm:w-auto"
                                >
                                    <span>Создать первый список</span>
                                    <ArrowRight className="h-4 w-4" />
                                </Link>
                                <Link
                                    href="/login"
                                    className="inline-flex w-full items-center justify-center rounded-xl border border-[#DDD5CA] bg-white px-6 py-3.5 text-sm font-semibold text-[#1C1917] transition hover:bg-[#FAF8F5] sm:w-auto"
                                >
                                    Уже есть аккаунт
                                </Link>
                            </>
                        )}
                    </div>
                </div>
            </section>

            <section className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
                <div className="rounded-2xl border border-[#EAE4DC] bg-white p-6">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FDECE9] text-[#E14D3A]">
                        <Share2 className="h-5 w-5" />
                    </div>
                    <h2 className="mt-4 text-base font-semibold text-[#1C1917]">Уникальная ссылка</h2>
                    <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
                        Каждый список получает персональную ссылку. Поделитесь ей в чате с друзьями и близкими в один
                        клик.
                    </p>
                </div>

                <div className="rounded-2xl border border-[#EAE4DC] bg-white p-6">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                        <EyeOff className="h-5 w-5" />
                    </div>
                    <h2 className="mt-4 text-base font-semibold text-[#1C1917]">Эффект сюрприза</h2>
                    <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
                        Владелец списка никогда не видит, какие подарки уже забронированы — данные о бронях даже не
                        передаются на его устройство.
                    </p>
                </div>

                <div className="rounded-2xl border border-[#EAE4DC] bg-white p-6">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                        <Zap className="h-5 w-5" />
                    </div>
                    <h2 className="mt-4 text-base font-semibold text-[#1C1917]">Мгновенно и без конфликтов</h2>
                    <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
                        Статусы и подарки обновляются у всех подключённых друзей без перезагрузки, а база данных
                        защищает от двойного бронирования.
                    </p>
                </div>
            </section>

            <section className="mt-10 flex flex-col items-center justify-between gap-4 rounded-2xl border border-[#EAE4DC] bg-[#1C1917] px-6 py-7 text-white sm:flex-row sm:px-8">
                <div className="flex items-center gap-3.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E14D3A] text-white">
                        <Gift className="h-5 w-5" />
                    </span>
                    <div>
                        <p className="text-sm font-semibold">Готовы собрать свой идеальный вишлист?</p>
                        <p className="text-xs text-stone-300">Бесплатно, быстро и без лишних сложностей.</p>
                    </div>
                </div>
                <Link
                    href={is_authenticated ? '/wishlists' : '/register'}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#1C1917] transition hover:bg-stone-100"
                >
                    <span>{is_authenticated ? 'Открыть списки' : 'Начать сейчас'}</span>
                    <ArrowRight className="h-4 w-4" />
                </Link>
            </section>
        </AppLayout>
    );
}
