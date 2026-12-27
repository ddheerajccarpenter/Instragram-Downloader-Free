import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { LogIn } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { updateCloudSavePreference } from '../../services/instavault';
import { clearLocalHistory } from '../../lib/localHistory';
import { Seo } from '../../components/Seo';
import { Surface } from '../../components/Surface';
import { Switch } from '../../components/liquid-glass/controls/Switch';
import { toast } from '../../components/liquid-glass/glass-toast';
import { Button } from '../../components/Button';
import { Skeleton } from '../../components/Skeleton';
import { PageTransition } from '../../components/PageTransition';

export function SettingsPage() {
  const { user, authReady, profile, refreshProfile, signOut } = useAuth();
  const { canInstall, installed, promptInstall } = usePwaInstall();
  const [avatarFailed, setAvatarFailed] = useState(false);

  const toggleMutation = useMutation({
    mutationFn: (enabled: boolean) => updateCloudSavePreference(user!.uid, enabled),
    onSuccess: () => {
      toast('Storage preference saved');
      void refreshProfile();
    },
  });

  const displayName = user?.displayName?.trim() || user?.email?.split('@')[0] || 'Signed in user';
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <PageTransition>
      <Seo route="settings" />
      <div className="max-w-2xl space-y-5">
        <div>
          <h1 className="text-balance text-xl font-semibold">Settings</h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Account sync, storage preferences, and app installation.
          </p>
        </div>

        <Surface className="p-5">
          <h2 className="text-sm font-medium text-[var(--ink)]">Google account</h2>
          {!authReady ? (
            <div className="mt-3 flex items-center gap-3">
              <Skeleton className="h-10 w-10 rounded-full" />
              <div className="space-y-2">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-3 w-48" />
              </div>
            </div>
          ) : user ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3">
                {user.photoURL && !avatarFailed ? (
                  <img
                    src={user.photoURL}
                    alt=""
                    onError={() => setAvatarFailed(true)}
                    className="img-outline h-10 w-10 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--elevated)] text-sm font-semibold">
                    {initial}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{displayName}</p>
                  <p className="truncate text-xs text-[var(--ink-muted)] [overflow-wrap:anywhere]">
                    {user.email ?? ''}
                  </p>
                </div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
          ) : (
            <>
              <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
                Using InstaVault locally without an account. Sign in only if you want cloud history sync and private backups.
              </p>
              <Button asChild size="sm" variant="primary" className="mt-3">
                <Link to="/login">
                  <LogIn className="h-3.5 w-3.5" />
                  Sign in with Google
                </Link>
              </Button>
            </>
          )}
        </Surface>

        {user ? (
          <Surface className="p-5">
            <Switch
              checked={Boolean(profile?.cloud_save_media)}
              onChange={(checked) => toggleMutation.mutate(checked)}
              disabled={toggleMutation.isPending}
              label="Cloud media storage"
              description="When off, images download directly to your device without saving copies in Supabase Storage."
            />
          </Surface>
        ) : (
          <Surface className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="min-w-0">
              <h2 className="text-sm font-medium text-[var(--ink)]">Local browser history</h2>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Clear records stored in this browser. Downloaded files are unaffected.
              </p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                clearLocalHistory();
                toast('Local history cleared');
              }}
            >
              Clear local
            </Button>
          </Surface>
        )}

        <Surface className="p-5">
          <h2 className="text-sm font-medium text-[var(--ink)]">Install app</h2>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {installed
              ? 'InstaVault is installed on this device.'
              : 'Install InstaVault to your home screen or desktop for standalone access.'}
          </p>
          {canInstall ? (
            <Button size="sm" variant="primary" className="mt-3" onClick={() => void promptInstall()}>
              Install app
            </Button>
          ) : null}
        </Surface>
      </div>
    </PageTransition>
  );
}
