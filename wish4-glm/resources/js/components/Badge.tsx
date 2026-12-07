import type { ReactNode } from 'react';

type Tone = 'success' | 'muted' | 'outline';

const TONES: Record<Tone, string> = {
    success: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    muted: 'bg-zinc-100 text-zinc-500 ring-zinc-200',
    outline: 'bg-white text-zinc-700 ring-zinc-300',
};

export default function Badge({
    tone = 'outline',
    className = '',
    children,
}: {
    tone?: Tone;
    className?: string;
    children: ReactNode;
}) {
    return (
        <span
            className={`inline-flex w-full items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${TONES[tone]} ${className}`}
        >
            {children}
        </span>
    );
}
