import { useState, type FormEvent } from 'react';
import { Clipboard, AlertCircle } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { signInWithEmail, signInWithGoogle, signUpWithEmail } from '../../lib/firebase';
import { useAuth } from '../../hooks/useAuth';
import { Button } from '../../components/Button';

export function AuthPage() {
  const { configured } = useAuth();
  const reduce = useReducedMotion();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmail = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'signup') {
        await signUpWithEmail(email.trim(), password);
      } else {
        await signInWithEmail(email.trim(), password);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setError(msg.replace(/^Firebase:\s*/i, ''));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg)] px-4 py-12">
      <motion.div
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
        className="w-full max-w-sm"
      >
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--ink)] text-[var(--bg)]">
            <Clipboard className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Slip</h1>
          <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
            Your private clipboard synced between Android and the web. Free, with automatic 15-day expiration.
          </p>
        </div>

        <div className="rounded-[12px] border bg-[var(--surface)] p-5">
          {!configured ? (
            <div className="mb-4 flex items-start gap-2.5 rounded-[8px] border border-[var(--warn)]/30 bg-[var(--warn-bg)] p-3 text-xs text-[var(--warn)]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Add your Firebase and Supabase public keys to <code className="font-mono">web/.env.local</code> to enable sign-in.
              </span>
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="mb-4 rounded-[8px] border border-[var(--danger)]/30 bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]"
            >
              {error}
            </div>
          ) : null}

          <Button
            variant="primary"
            className="w-full"
            disabled={busy || !configured}
            onClick={() => void handleGoogle()}
          >
            Continue with Google
          </Button>

          <div className="my-4 flex items-center gap-3">
            <div className="h-px flex-1 bg-[var(--border)]" />
            <span className="text-[11px] uppercase tracking-wider text-[var(--ink-subtle)]">or</span>
            <div className="h-px flex-1 bg-[var(--border)]" />
          </div>

          <form onSubmit={(e) => void handleEmail(e)} className="space-y-3">
            <div>
              <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-[var(--ink-muted)]">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy || !configured}
                className="h-9 w-full rounded-[6px] border bg-[var(--bg)] px-3 text-sm"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="mb-1 block text-xs font-medium text-[var(--ink-muted)]">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={8}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy || !configured}
                className="h-9 w-full rounded-[6px] border bg-[var(--bg)] px-3 text-sm"
                placeholder="At least 8 characters"
              />
            </div>

            <Button type="submit" className="w-full" disabled={busy || !configured}>
              {mode === 'signup' ? 'Create account' : 'Sign in with email'}
            </Button>
          </form>

          <p className="mt-4 text-center text-xs text-[var(--ink-muted)]">
            {mode === 'signin' ? (
              <>
                New to Slip?{' '}
                <button
                  type="button"
                  className="font-medium text-[var(--ink)] underline underline-offset-2 cursor-pointer"
                  onClick={() => {
                    setError(null);
                    setMode('signup');
                  }}
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  className="font-medium text-[var(--ink)] underline underline-offset-2 cursor-pointer"
                  onClick={() => {
                    setError(null);
                    setMode('signin');
                  }}
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </div>

        <p className="mt-5 text-center text-[11px] text-[var(--ink-subtle)]">
          Guest mode stays local-only inside the Slip Android app. Cloud history expires automatically after 15 days.
        </p>
      </motion.div>
    </div>
  );
}
