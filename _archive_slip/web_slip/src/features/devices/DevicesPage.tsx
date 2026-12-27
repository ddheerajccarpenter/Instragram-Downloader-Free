import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Laptop, ShieldOff, Smartphone } from 'lucide-react';
import { listDevices, renameDevice, revokeDevice } from '../../services/clipboard';
import { getWebDeviceId } from '../../lib/device';
import { formatRelativeTime } from '../../lib/sensitive';
import type { Device } from '../../lib/schemas';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';

export function DevicesPage() {
  const queryClient = useQueryClient();
  const currentDeviceId = getWebDeviceId();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [revokeTarget, setRevokeTarget] = useState<Device | null>(null);

  const devicesQuery = useQuery({
    queryKey: ['devices'],
    queryFn: listDevices,
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => renameDevice(id, name),
    onSuccess: () => {
      setEditingId(null);
      void queryClient.invalidateQueries({ queryKey: ['devices'] });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: revokeDevice,
    onSuccess: () => {
      setRevokeTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['devices'] });
    },
  });

  const devices = devicesQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Devices</h1>
        <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
          Manage phones and browsers connected to your clipboard (up to 20 active devices).
        </p>
      </div>

      {devicesQuery.isLoading ? (
        <div className="space-y-2" role="status" aria-busy="true">
          {[0, 1].map((i) => (
            <div key={i} className="h-16 rounded-[8px] border bg-[var(--surface)] animate-pulse" />
          ))}
        </div>
      ) : devicesQuery.isError ? (
        <div className="rounded-[10px] border border-[var(--danger)]/30 bg-[var(--danger-bg)] p-6 text-center text-sm text-[var(--danger)]">
          Unable to load devices.
        </div>
      ) : devices.length === 0 ? (
        <div className="rounded-[10px] border border-dashed bg-[var(--surface)] px-6 py-10 text-center text-sm text-[var(--ink-muted)]">
          No devices registered yet.
        </div>
      ) : (
        <ul role="list" className="divide-y rounded-[10px] border bg-[var(--surface)]">
          {devices.map((device) => {
            const isCurrent = device.id === currentDeviceId;
            const revoked = Boolean(device.revoked_at);
            const editing = editingId === device.id;

            return (
              <li key={device.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border bg-[var(--bg)] text-[var(--ink-muted)]">
                    {device.platform === 'android' ? (
                      <Smartphone className="h-4 w-4" />
                    ) : (
                      <Laptop className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    {editing ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (draftName.trim()) {
                            renameMutation.mutate({ id: device.id, name: draftName });
                          }
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={draftName}
                          maxLength={80}
                          onChange={(e) => setDraftName(e.target.value)}
                          aria-label="Device name"
                          className="h-8 rounded-[6px] border bg-[var(--bg)] px-2.5 text-sm"
                          autoFocus
                        />
                        <Button type="submit" size="sm" variant="primary" disabled={renameMutation.isPending}>
                          Save
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                          Cancel
                        </Button>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{device.name}</span>
                        {isCurrent ? (
                          <span className="rounded-full bg-[var(--elevated)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-muted)]">
                            This browser
                          </span>
                        ) : null}
                        {revoked ? (
                          <span className="rounded-full bg-[var(--danger-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--danger)]">
                            Revoked
                          </span>
                        ) : null}
                      </div>
                    )}
                    <p className="mt-0.5 tabular-nums text-xs text-[var(--ink-subtle)]">
                      {device.platform === 'android' ? 'Android' : 'Web'} · Last active{' '}
                      {formatRelativeTime(device.last_seen_at)}
                    </p>
                  </div>
                </div>

                {!revoked && !editing ? (
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setEditingId(device.id);
                        setDraftName(device.name);
                      }}
                    >
                      Rename
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => setRevokeTarget(device)}
                    >
                      <ShieldOff className="h-3.5 w-3.5" />
                      <span>Revoke</span>
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title={`Revoke "${revokeTarget?.name ?? 'device'}"?`}
        description="This device will be blocked immediately from pushing or pulling clipboard entries."
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setRevokeTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={revokeMutation.isPending}
            onClick={() => revokeTarget && revokeMutation.mutate(revokeTarget.id)}
          >
            {revokeMutation.isPending ? 'Revoking...' : 'Revoke device'}
          </Button>
        </div>
      </ConfirmDialog>
    </div>
  );
}
