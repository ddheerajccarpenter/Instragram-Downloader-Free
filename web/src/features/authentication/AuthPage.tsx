import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AlertCircle } from 'lucide-react';
import { signInWithGoogle } from '../../lib/firebase';
import { useAuth } from '../../hooks/useAuth';
import { Button } from '../../components/Button';

export function AuthPage() {
  const { configured } = useAuth();
  const reduce = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message.replace(/^Firebase:\s*/i, '') : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg)] px-4 py-12">
      <motion.div
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
        className="w-full max-w-sm"
      >
        <div className="mb-8 flex flex-col items-center text-center">
          <img src="/icons/icon.svg" alt="InstaVault" className="mb-4 h-12 w-12 rounded-[12px]" />
          <h1 className="text-2xl font-semibold tracking-tight">InstaVault</h1>
          <p className="mt-1.5 text-sm text-[var(--ink-muted)]">Save what inspires you.</p>
          <p className="mt-2 text-xs text-[var(--ink-subtle)]">
            Multi-image downloads, smart automatic filenames, Gemini AI enhancement, and private cloud history.
          </p>
        </div>

        <div className="rounded-[12px] border bg-[var(--surface)] p-5">
          {!configured ? (
            <div className="mb-4 flex items-start gap-2 rounded-[8px] border border-[var(--warn)]/30 bg-[var(--warn-bg)] p-3 text-xs text-[var(--warn)]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Add your Firebase and Supabase keys to <code className="font-mono">web/.env.local</code> to enable Google Sign-In.
              </span>
            </div>
          ) : null}

          {error ? (
            <div role="alert" className="mb-4 rounded-[8px] border border-[var(--danger)]/30 bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]">
              {error}
            </div>
          ) : null}

          <Button
            variant="primary"
            className="w-full"
            disabled={busy || !configured}
            onClick={() => void handleGoogle()}
          >
            {busy ? 'Signing in...' : 'Continue with Google'}
          </Button>
        </div>

        <p className="mt-5 text-center text-[11px] text-[var(--ink-subtle)]">
          Your download history and saved media are strictly private to your Google account.
        </p>
      </motion.div>
    </div>
  );
}
