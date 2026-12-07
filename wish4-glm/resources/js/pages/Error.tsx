import { Link } from '@inertiajs/react';

interface Props {
    error: {
        status: number;
        message: string;
    };
}

const TITLES: Record<number, string> = {
    403: 'Доступ закрыт',
    404: 'Страница не найдена',
    419: 'Страница устарела',
    500: 'Что-то пошло не так',
};

const DETAILS: Record<number, string> = {
    404: 'Такой страницы нет: возможно, список удалён или ссылка на него изменилась.',
    419: 'Сессия закончилась. Откройте страницу заново и повторите действие.',
    500: 'Попробуйте обновить страницу чуть позже.',
};

const UNAUTHORIZED = 'This action is unauthorized.';

export default function Error({ error }: Props) {
    const detail =
        error.status === 403 && error.message !== UNAUTHORIZED
            ? error.message
            : (DETAILS[error.status] ?? error.message);

    return (
        <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-6">
            <main className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-xs">
                <p className="text-6xl font-bold text-rose-600">{error.status}</p>
                <h1 className="mt-3 text-2xl font-semibold text-zinc-900">
                    {TITLES[error.status] ?? 'Произошла ошибка'}
                </h1>
                <p className="mt-2 text-zinc-600">{detail}</p>
                <Link
                    href="/"
                    className="mt-6 inline-block rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-rose-700"
                >
                    На главную
                </Link>
            </main>
        </div>
    );
}
