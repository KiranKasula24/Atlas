import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router';
import { Brand, Moth } from '@/components/shared/brand';
import { ErrorPanel, LoadingState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { postJson, type User } from '@/lib/api';
import { changeSession, useSession } from '@/lib/queries';

type Field = 'email' | 'password' | 'displayName';

export function AuthPage({ register = false }: { register?: boolean }) {
  const session = useSession();
  const navigate = useNavigate();
  const [visible, setVisible] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const auth = useMutation({
    mutationFn: (body: object) =>
      postJson<User>(register ? '/auth/register' : '/auth/login', body),
    onSuccess: async (user) => {
      await changeSession(user);
      navigate('/repositories', { replace: true });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (auth.isPending) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    const displayName = String(form.get('displayName') ?? '').trim();
    const invalid: Partial<Record<Field, string>> = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
      invalid.email = 'Enter a valid email address.';
    if (
      [...password].length < 12 ||
      new TextEncoder().encode(password).length > 72
    ) {
      invalid.password =
        'Use at least 12 characters and at most 72 UTF-8 bytes.';
    }
    if (register && (!displayName || displayName.length > 80))
      invalid.displayName = 'Enter a display name of up to 80 characters.';
    setErrors(invalid);
    auth.reset();
    const first = Object.keys(invalid)[0];
    if (first) {
      document.getElementById(first)?.focus();
      return;
    }
    auth.mutate({ email, password, ...(register ? { displayName } : {}) });
  }

  if (session.data) return <Navigate to="/repositories" replace />;

  return (
    <main className="auth-layout">
      <section className="auth-main">
        <div className="auth-brand">
          <Brand />
        </div>
        <div className="auth-form">
          {session.isPending ? (
            <LoadingState label="Checking session" />
          ) : session.isError ? (
            <ErrorPanel
              error={session.error}
              retry={() => void session.refetch()}
            />
          ) : (
            <>
              <h1>{register ? 'Create your account' : 'Sign in to Atlas'}</h1>
              <p className="auth-subtitle">
                {register
                  ? 'Create a private workspace for your repository snapshots.'
                  : 'Open your private repository workspace.'}
              </p>
              <form noValidate onSubmit={submit} className="space-y-5">
                {register && (
                  <div className="form-field">
                    <Label htmlFor="displayName">Display name</Label>
                    <Input
                      id="displayName"
                      name="displayName"
                      autoComplete="name"
                      maxLength={80}
                      required
                      aria-invalid={!!errors.displayName}
                      aria-describedby={
                        errors.displayName ? 'displayName-error' : undefined
                      }
                    />
                    {errors.displayName && (
                      <p
                        id="displayName-error"
                        className="field-error"
                        role="status"
                      >
                        {errors.displayName}
                      </p>
                    )}
                  </div>
                )}
                <div className="form-field">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    required
                    aria-invalid={!!errors.email}
                    aria-describedby={errors.email ? 'email-error' : undefined}
                  />
                  {errors.email && (
                    <p id="email-error" className="field-error" role="status">
                      {errors.email}
                    </p>
                  )}
                </div>
                <div className="form-field">
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      name="password"
                      required
                      type={visible ? 'text' : 'password'}
                      autoComplete={
                        register ? 'new-password' : 'current-password'
                      }
                      aria-invalid={!!errors.password}
                      aria-describedby={
                        errors.password
                          ? 'password-error'
                          : register
                            ? 'password-hint'
                            : undefined
                      }
                      className="pr-12"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute top-0 right-0"
                      aria-label={visible ? 'Hide password' : 'Show password'}
                      onClick={() => setVisible(!visible)}
                    >
                      {visible ? <EyeOff /> : <Eye />}
                    </Button>
                  </div>
                  {errors.password ? (
                    <p
                      id="password-error"
                      className="field-error"
                      role="status"
                    >
                      {errors.password}
                    </p>
                  ) : (
                    register && (
                      <p
                        id="password-hint"
                        className="text-muted-foreground text-xs"
                      >
                        At least 12 characters.
                      </p>
                    )
                  )}
                </div>
                {auth.isError && (
                  <ErrorPanel
                    error={auth.error}
                    title={
                      register
                        ? 'Could not create account'
                        : 'Could not sign in'
                    }
                  />
                )}
                <Button
                  type="submit"
                  disabled={auth.isPending}
                  className="w-full justify-between"
                >
                  {auth.isPending
                    ? register
                      ? 'Creating account…'
                      : 'Signing in…'
                    : register
                      ? 'Create account'
                      : 'Sign in'}
                  <ArrowRight />
                </Button>
              </form>
              <p className="auth-switch">
                {register ? 'Already have an account?' : 'New to Atlas?'}{' '}
                <Link to={register ? '/login' : '/register'}>
                  {register ? 'Sign in' : 'Create an account'}
                </Link>
              </p>
            </>
          )}
        </div>
      </section>
      <aside className="auth-illustration atlas-dots">
        <div>
          <Moth standalone />
          <h2>
            Understand before
            <br />
            you change.
          </h2>
          <p>
            Inspect repository structure, follow dependencies, and see what a
            change could affect.
          </p>
        </div>
      </aside>
    </main>
  );
}
