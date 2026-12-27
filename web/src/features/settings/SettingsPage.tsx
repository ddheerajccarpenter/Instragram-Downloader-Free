import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { LogIn } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { updateCloudSavePreference } from '../../services/instavault';
import { clearLocalHistory } from '../../lib/localHistory';
import { Button } from '../../components/Button';

export function SettingsPage() {
  const { user, profile, refreshProfile, signOut } = useAuth();
  const { canInstall, installed, promptInstall } = usePwaInstall();

  const toggleMutation = useMutation({
    mutationFn: (enabled: boolean) => updateCloudSavePreference(user!.uid, enabled),
    onSuccess: () => void refreshProfile(),
  });

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
          Optional account sync, storage preference, and app installation.
        </p>
      </div>

      <section className="rounded-[10px] border bg-[var(--surface)] p-5">
        <h2 className="text-sm font-semibold">Google Account (Optional)</h2>
        {user ? (
          <>
            <p className="mt-1 text-sm">{user.displayName ?? 'Signed in user'}</p>
            <p className="text-xs text-[var(--ink-muted)]">{user.email ?? ''}</p>
            <Button size="sm" variant="secondary" className="mt-4" onClick={() => void signOut()}>
              Sign out
            </Button>
          </>
        ) : (
          <>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              You are using InstaVault without an account. Sign in only if you want cloud history sync, private cloud backups, or Gemini enhancement.
            </p>
            <Link to="/login" className="mt-3 inline-block">
              <Button size="sm" variant="primary">
                <LogIn className="h-3.5 w-3.5" />
                Sign in with Google
              </Button>
            </Link>
          </>
        )}
      </section>

      {user ? (
        <section className="flex items-center justify-between gap-4 rounded-[10px] border bg-[var(--surface)] p-5">
          <div>
            <h2 className="text-sm font-semibold">Cloud Media Storage</h2>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              When off, images download directly to your device without saving image files in Supabase Storage.
            </p>
          </div>
          <Button
            size="sm"
            variant={profile?.cloud_save_media ? 'primary' : 'secondary'}
            disabled={toggleMutation.isPending}
            onClick={() => toggleMutation.mutate(!profile?.cloud_save_media)}
          >
            {profile?.cloud_save_media ? 'Enabled' : 'Disabled'}
          </Button>
        </section>
      ) : (
        <section className="flex items-center justify-between gap-4 rounded-[10px] border bg-[var(--surface)] p-5">
          <div>
            <h2 className="text-sm font-semibold">Local Browser History</h2>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Clear history stored locally in this browser. Downloaded image files are unaffected.
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => clearLocalHistory()}>
            Clear local
          </Button>
        </section>
      )}

      <section className="rounded-[10px] border bg-[var(--surface)] p-5">
        <h2 className="text-sm font-semibold">Install InstaVault (PWA)</h2>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          {installed
            ? 'InstaVault is already installed on this device.'
            : 'Install InstaVault to your home screen or desktop for standalone access.'}
        </p>
        {canInstall ? (
          <Button size="sm" variant="primary" className="mt-3" onClick={() => void promptInstall()}>
            Install app
          </Button>
        ) : null}
      </section>
    </div>
  );
}
