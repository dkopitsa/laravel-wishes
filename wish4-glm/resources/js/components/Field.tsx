import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

interface FieldProps {
    label: string;
    name: string;
    error?: string;
    hint?: string;
    children: ReactNode;
}

export function Field({ label, name, error, hint, children }: FieldProps) {
    return (
        <div>
            <label htmlFor={name} className="mb-1 block text-sm font-medium text-zinc-700">
                {label}
            </label>
            {children}
            {error ? (
                <p className="mt-1 text-sm text-red-600" role="alert">
                    {error}
                </p>
            ) : (
                hint && <p className="mt-1 text-xs text-zinc-500">{hint}</p>
            )}
        </div>
    );
}

const CONTROL =
    'w-full rounded-xl border bg-white px-3 py-2 text-sm text-zinc-900 shadow-xs placeholder-zinc-400 transition focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-200';

const INVALID = 'border-red-400';

type InputProps = InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean };

export function TextInput({ invalid, className = '', ...props }: InputProps) {
    return (
        <input
            className={`${CONTROL} ${invalid ? INVALID : 'border-zinc-300'} ${className}`}
            aria-invalid={invalid || undefined}
            {...props}
        />
    );
}

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean };

export function Textarea({ invalid, className = '', ...props }: TextareaProps) {
    return (
        <textarea
            className={`${CONTROL} resize-y ${invalid ? INVALID : 'border-zinc-300'} ${className}`}
            aria-invalid={invalid || undefined}
            {...props}
        />
    );
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean };

export function Select({ invalid, className = '', ...props }: SelectProps) {
    return (
        <select
            className={`${CONTROL} ${invalid ? INVALID : 'border-zinc-300'} ${className}`}
            aria-invalid={invalid || undefined}
            {...props}
        />
    );
}
