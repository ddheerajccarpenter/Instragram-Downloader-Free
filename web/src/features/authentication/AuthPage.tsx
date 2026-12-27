import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Loader2 } from 'lucide-react';
import { signInWithGoogle } from '../../lib/firebase';
import { POST_LOGIN_RELOAD_KEY, useAuth } from '../../hooks/useAuth';
import { Seo } from '../../components/Seo';
import { Surface } from '../../components/Surface';
import { Button } from '../../components/Button';
import { PageBootSkeleton } from '../../components/Skeleton';
import { PageTransition } from '../../components/PageTransition';

export function AuthPage() {
  const { configured } = useAuth();
  const [busy, setBusy] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
      setRedirecting(true);
      try {
        sessionStorage.setItem(POST_LOGIN_RELOAD_KEY, '1');
      } catch {
        // Ignore storage errors and still reload once.
      }
      // Single refresh after sign-in so all account info, cloud history, and server roles load fresh.
      window.location.replace('/');
    } catch (err) {
      setRedirecting(false);
      setError(
        err instanceof Error ? err.message.replace(/^Firebase:\s*/i, '') : 'Google sign-in failed.',
      );
      setBusy(false);
    }
  };

  if (redirecting) {
    return <PageBootSkeleton />;
  }

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center px-4 py-12">
      <Seo route="login" />
      <PageTransition>
        <div className="w-full max-w-sm space-y-6">
          <div className="flex flex-col items-center text-center">
            <img src="/icons/icon.svg" alt="InstaVault" className="mb-3 h-10 w-10 rounded-[10px]" />
            <h1 className="text-xl font-semibold tracking-tight">Sign in to InstaVault</h1>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Sync history across devices and store private backups.
            </p>
          </div>

          <Surface className="p-6">
            {!configured ? (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-[var(--warn)]/30 bg-[var(--warn-bg)] p-3 text-xs text-[var(--warn)]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Configure your Firebase and Supabase environment variables to enable Google Sign-In.
                </span>
              </div>
            ) : null}

            {error ? (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]"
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
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              <span>{busy ? 'Signing in...' : 'Continue with Google'}</span>
            </Button>

            <p className="mt-3 text-center text-xs text-[var(--ink-subtle)]">
              Accounts are optional — local downloading works without signing in.
            </p>

            <div className="mt-4 border-t pt-4 text-center">
              <Button asChild variant="ghost" size="sm">
                <Link to="/">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Continue without signing in
                </Link>
              </Button>
            </div>
          </Surface>
        </div>
      </PageTransition>
    </div>
  );
}
