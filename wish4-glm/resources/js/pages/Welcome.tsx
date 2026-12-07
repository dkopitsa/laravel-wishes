import { Link } from '@inertiajs/react';

import withLayout from '../layouts/withLayout';

const FEATURES = [
    {
        icon: '📝',
        title: 'Соберите список',
        text: 'Добавьте подарки с ценой, ссылкой и картинкой — близким останется только выбрать.',
    },
    {
        icon: '🔗',
        title: 'Поделитесь ссылкой',
        text: 'Одна уникальная ссылка на список. Её можно перевыпустить в любой момент.',
    },
    {
        icon: '🎁',
        title: 'Бронируйте без спойлеров',
        text: 'Друзья бронируют подарки в реальном времени, а владелец списка ничего не видит.',
    },
];

export default function Welcome() {
    return (
        <section className="mx-auto flex max-w-3xl flex-col items-center py-12 text-center sm:py-16">
            <span
                aria-hidden="true"
                className="mb-6 flex size-16 items-center justify-center rounded-3xl bg-rose-100 text-4xl"
            >
                🎁
            </span>
            <h1 className="text-4xl font-bold tracking-tight text-zinc-900 sm:text-5xl">
                Списки желаний, которыми приятно делиться
            </h1>
            <p className="mt-5 max-w-xl text-lg text-zinc-600">
                Составьте список подарков и отправьте близким одну ссылку. Они забронируют подарки в реальном времени, а
                вы узнаете о сюрпризе только в праздник.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Link
                    href="/register"
                    className="rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-rose-700"
                >
                    Создать аккаунт
                </Link>
                <Link
                    href="/login"
                    className="rounded-xl border border-zinc-300 bg-white px-5 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50"
                >
                    Войти
                </Link>
            </div>
            <ul className="mt-16 grid gap-4 text-left sm:grid-cols-3">
                {FEATURES.map((feature) => (
                    <li key={feature.title} className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
                        <span aria-hidden="true" className="text-2xl">
                            {feature.icon}
                        </span>
                        <h2 className="mt-3 font-semibold text-zinc-900">{feature.title}</h2>
                        <p className="mt-1 text-sm text-zinc-600">{feature.text}</p>
                    </li>
                ))}
            </ul>
        </section>
    );
}

Welcome.layout = withLayout;
