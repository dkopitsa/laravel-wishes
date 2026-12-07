import { Head, Link } from '@inertiajs/react';
import { ArrowLeft } from 'lucide-react';

interface ErrorProps {
    error: {
        status: number;
        message: string;
    };
}

const TITLES: Record<number, string> = {
    403: 'Доступ ограничен',
    404: 'Страница или список не найдены',
    429: 'Слишком много запросов',
    500: 'Внутренняя ошибка сервера',
    503: 'Сервис временно недоступен',
};

export default function Error({ error }: ErrorProps) {
    const title = TITLES[error.status] ?? 'Произошла ошибка';

    return (
        <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-6 text-[#1C1917]">
            <Head title={`${error.status} — Wishly`} />

            <main className="w-full max-w-md rounded-2xl border border-[#EAE4DC] bg-white p-8 text-center shadow-xs">
                <p className="font-serif text-5xl text-[#E14D3A]">{error.status}</p>
                <h1 className="mt-3 text-lg font-semibold text-[#1C1917]">{title}</h1>
                <p className="mt-2 text-sm text-[#78716C]">{error.message}</p>

                <div className="mt-6">
                    <Link
                        href="/"
                        className="inline-flex items-center gap-2 rounded-xl bg-[#1C1917] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#292524]"
                    >
                        <ArrowLeft className="h-4 w-4" />
                        <span>На главную</span>
                    </Link>
                </div>
            </main>
        </div>
    );
}
