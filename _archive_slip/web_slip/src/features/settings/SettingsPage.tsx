import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../hooks/useAuth';
import { deleteAccount, setSyncPaused, updateDisplayName } from '../../services/clipboard';
import { deleteCurrentFirebaseUser } from '../../lib/firebase';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';

export function SettingsPage() {
  const { user, account, refreshAccount, signOut } = useAuth();
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState(account?.display_name ?? '');
  const [status, setStatus] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(account?.display_name ?? '');
  }, [account?.display_name]);

  const nameMutation = useMutation({
    mutationFn: (name: string) => updateDisplayName(name),
    onSuccess: async () => {
      setStatus('Profile updated.');
      await refreshAccount();
    },
    onError: (err) => {
      setStatus(err instanceof Error ? err.message : 'Unable to save profile.');
    },
  });

  const pauseMutation = useMutation({
    mutationFn: (paused: boolean) => setSyncPaused(paused),
    onSuccess: async () => {
      await refreshAccount();
      void queryClient.invalidateQueries({ queryKey: ['clipboard-items', user?.uid] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const result = await deleteAccount();
      if (!result.firebaseUserDeleted) {
        await deleteCurrentFirebaseUser().catch(() => {});
      }
      await signOut();
    },
    onError: (err) => {
      setDeleteError(err instanceof Error ? err.message : 'Account deletion failed.');
    },
  });

  const handleSaveName = (event: FormEvent) => {
    event.preventDefault();
    setStatus(null);
    nameMutation.mutate(displayName);
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
          Account preferences, sync controls, and privacy settings.
        </p>
      </div>

      {/* Account profile */}
      <section className="rounded-[10px] border bg-[var(--surface)] p-5">
        <h2 className="text-sm font-semibold">Profile</h2>
        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{user?.email ?? 'Signed in'}</p>
        <form onSubmit={handleSaveName} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="display-name" className="mb-1 block text-xs font-medium text-[var(--ink-muted)]">
              Display name
            </label>
            <input
              id="display-name"
              type="text"
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Optional"
              className="h-9 w-full rounded-[6px] border bg-[var(--bg)] px-3 text-sm"
            />
          </div>
          <Button type="submit" variant="primary" disabled={nameMutation.isPending}>
            {nameMutation.isPending ? 'Saving...' : 'Save'}
          </Button>
        </form>
        {status ? <p className="mt-2 text-xs text-[var(--ink-muted)]">{status}</p> : null}
      </section>

      {/* Sync control */}
      <section className="flex items-center justify-between gap-4 rounded-[10px] border bg-[var(--surface)] p-5">
        <div>
          <h2 className="text-sm font-semibold">Synchronization</h2>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            Pause automatic uploads from connected devices without deleting your history.
          </p>
        </div>
        <Button
          variant={account?.sync_paused ? 'primary' : 'secondary'}
          disabled={pauseMutation.isPending}
          onClick={() => pauseMutation.mutate(!account?.sync_paused)}
        >
          {account?.sync_paused ? 'Resume sync' : 'Pause sync'}
        </Button>
      </section>

      {/* Retention & privacy */}
      <section className="rounded-[10px] border bg-[var(--surface)] p-5">
        <h2 className="text-sm font-semibold">Retention & Privacy</h2>
        <ul className="mt-2.5 space-y-1.5 text-xs text-[var(--ink-muted)]">
          <li>Every synced clipboard item expires automatically 15 days after its original capture time.</li>
          <li>Expired entries are hidden immediately and purged hourly by the backend scheduler.</li>
          <li>Likely passwords, OTP codes, API keys, and payment card numbers are blocked from cloud sync.</li>
          <li>Clipboard content is never logged in analytics, error logs, or push notifications.</li>
        </ul>
      </section>

      {/* Active entitlements (if any) */}
      {(account?.entitlements.length ?? 0) > 0 ? (
        <section className="rounded-[10px] border bg-[var(--surface)] p-5">
          <h2 className="text-sm font-semibold">Active Features</h2>
          <ul className="mt-2.5 divide-y text-sm">
            {account?.entitlements.map((ent) => (
              <li key={ent.feature_key} className="flex items-center justify-between py-2">
                <span>{ent.label}</span>
                <span className="text-xs capitalize text-[var(--ink-muted)]">{ent.source}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Danger zone */}
      <section className="rounded-[10px] border border-[var(--danger)]/30 bg-[var(--danger-bg)]/50 p-5">
        <h2 className="text-sm font-semibold text-[var(--danger)]">Delete account</h2>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          Permanently deletes your profile, registered devices, and all synced clipboard history. This cannot be undone.
        </p>
        <Button size="sm" variant="danger" className="mt-3" onClick={() => setDeleteOpen(true)}>
          Delete account permanently
        </Button>
      </section>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => {
          setDeleteOpen(false);
          setDeleteConfirmText('');
          setDeleteError(null);
        }}
        title="Delete your account?"
        description='Type DELETE below to confirm permanent removal of your account and all synced data.'
      >
        <div className="space-y-3">
          <input
            type="text"
            aria-label="Confirmation text"
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder="DELETE"
            className="h-9 w-full rounded-[6px] border bg-[var(--bg)] px-3 text-sm"
          />
          {deleteError ? <p className="text-xs text-[var(--danger)]">{deleteError}</p> : null}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={deleteConfirmText !== 'DELETE' || deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
            >
              {deleteMutation.isPending ? 'Deleting...' : 'Confirm delete'}
            </Button>
          </div>
        </div>
      </ConfirmDialog>
    </div>
  );
}
