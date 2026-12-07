import { Form, Link } from '@inertiajs/react';

import Button from '../../components/Button';
import { Field, TextInput } from '../../components/Field';
import withLayout from '../../layouts/withLayout';

export default function Login() {
    return (
        <div className="mx-auto max-w-md py-8">
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900">Вход</h1>
            <Form
                action="/login"
                method="post"
                className="mt-6 space-y-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs"
            >
                {({ errors, processing }) => (
                    <>
                        <Field label="Email" name="email" error={errors.email}>
                            <TextInput
                                id="email"
                                name="email"
                                type="email"
                                autoComplete="email"
                                required
                                invalid={!!errors.email}
                            />
                        </Field>
                        <Field label="Пароль" name="password" error={errors.password}>
                            <TextInput
                                id="password"
                                name="password"
                                type="password"
                                autoComplete="current-password"
                                required
                                invalid={!!errors.password}
                            />
                        </Field>
                        <label className="flex items-center gap-2 text-sm text-zinc-700">
                            <input
                                type="checkbox"
                                name="remember"
                                className="size-4 rounded border-zinc-300 accent-rose-600"
                            />
                            Запомнить меня
                        </label>
                        <Button type="submit" variant="primary" className="w-full" disabled={processing}>
                            {processing ? 'Входим…' : 'Войти'}
                        </Button>
                    </>
                )}
            </Form>
            <p className="mt-4 text-sm text-zinc-600">
                Нет аккаунта?{' '}
                <Link href="/register" className="font-medium text-rose-700 hover:underline">
                    Зарегистрируйтесь
                </Link>
            </p>
        </div>
    );
}

Login.layout = withLayout;
