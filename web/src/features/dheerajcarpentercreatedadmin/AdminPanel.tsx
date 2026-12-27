import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getSupabaseClient } from '../../lib/supabase';
import { Button } from '../../components/Button';

type AdminStats = {
  total_profiles: number;
  total_history: number;
  total_saved_media: number;
  total_saved_bytes: number;
  server_time: string;
};

function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg)] px-4 text-center">
      <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-subtle)]">404</p>
      <h1 className="mt-2 text-lg font-semibold">Page not found</h1>
      <p className="mt-1 text-sm text-[var(--ink-muted)]">The page you requested does not exist.</p>
      <Link to="/" className="mt-5">
        <Button size="sm" variant="secondary">
          Return home
        </Button>
      </Link>
    </div>
  );
}

export default function AdminPanel() {
  const { user, authReady } = useAuth();

  const adminCheck = useQuery({
    queryKey: ['iv-admin-check', user?.uid],
    enabled: Boolean(user),
    retry: false,
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.rpc('instavault_is_admin');
      if (error) return false;
      return data === true;
    },
  });

  const statsQuery = useQuery({
    queryKey: ['iv-admin-stats', user?.uid],
    enabled: Boolean(user && adminCheck.data === true),
    retry: false,
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.rpc('instavault_admin_stats');
      if (error) throw new Error(error.message);
      return data as AdminStats;
    },
  });

  if (!authReady || (user && adminCheck.isLoading)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-sm text-[var(--ink-muted)]">
        Loading...
      </div>
    );
  }

  if (!user || adminCheck.data !== true) {
    return <NotFound />;
  }

  const stats = statsQuery.data;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <Link to="/">
              <Button size="sm" variant="ghost">
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </Button>
            </Link>
            <span className="h-4 w-px bg-[var(--border)]" />
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
              <ShieldCheck className="h-4 w-4 text-[var(--ok)]" />
              InstaVault Admin
            </span>
          </div>
          <span className="text-xs text-[var(--ink-muted)]">{user.email}</span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <h1 className="text-xl font-semibold tracking-tight">Overview</h1>
        {statsQuery.isLoading ? (
          <div className="h-24 rounded-[10px] border bg-[var(--surface)] animate-pulse" />
        ) : statsQuery.isError ? (
          <div className="rounded-[10px] border border-[var(--danger)]/30 bg-[var(--danger-bg)] p-4 text-sm text-[var(--danger)]">
            Unable to load admin statistics.
          </div>
        ) : stats ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              { label: 'Accounts', value: stats.total_profiles },
              { label: 'History Records', value: stats.total_history },
              { label: 'Saved Media', value: stats.total_saved_media },
              {
                label: 'Storage Used',
                value: `${(stats.total_saved_bytes / (1024 * 1024)).toFixed(2)} MB`,
              },
            ].map((card) => (
              <div key={card.label} className="rounded-[10px] border bg-[var(--surface)] p-4">
                <p className="text-xs text-[var(--ink-muted)]">{card.label}</p>
                <p className="mt-1 tabular-nums text-2xl font-semibold">{card.value}</p>
              </div>
            ))}
          </div>
        ) : null}
        <p className="text-xs text-[var(--ink-subtle)]">
          Admin authorization is stored exclusively in Supabase (`private.instavault_admins`) and checked server-side on every request.
        </p>
      </main>
    </div>
  );
}
