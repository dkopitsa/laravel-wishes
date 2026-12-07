import { Form, Link } from '@inertiajs/react';

import Button from '../../components/Button';
import { Field, TextInput } from '../../components/Field';
import withLayout from '../../layouts/withLayout';

export default function Register() {
    return (
        <div className="mx-auto max-w-md py-8">
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900">Регистрация</h1>
            <Form
                action="/register"
                method="post"
                className="mt-6 space-y-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs"
            >
                {({ errors, processing }) => (
                    <>
                        <Field
                            label="Имя"
                            name="name"
                            error={errors.name}
                            hint="Его увидят те, кому вы отправите ссылку на список."
                        >
                            <TextInput
                                id="name"
                                name="name"
                                autoComplete="name"
                                required
                                maxLength={255}
                                invalid={!!errors.name}
                            />
                        </Field>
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
                        <Field label="Пароль" name="password" error={errors.password} hint="Не короче 8 символов.">
                            <TextInput
                                id="password"
                                name="password"
                                type="password"
                                autoComplete="new-password"
                                required
                                invalid={!!errors.password}
                            />
                        </Field>
                        <Field label="Пароль ещё раз" name="password_confirmation" error={errors.password}>
                            <TextInput
                                id="password-confirmation"
                                name="password_confirmation"
                                type="password"
                                autoComplete="new-password"
                                required
                            />
                        </Field>
                        <Button type="submit" variant="primary" className="w-full" disabled={processing}>
                            {processing ? 'Создаём…' : 'Создать аккаунт'}
                        </Button>
                    </>
                )}
            </Form>
            <p className="mt-4 text-sm text-zinc-600">
                Уже есть аккаунт?{' '}
                <Link href="/login" className="font-medium text-rose-700 hover:underline">
                    Войти
                </Link>
            </p>
        </div>
    );
}

Register.layout = withLayout;
