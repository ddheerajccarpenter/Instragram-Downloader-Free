import { Suspense, lazy } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getSupabaseClient } from '../../lib/supabase';
import { Seo } from '../../components/Seo';
import { Surface } from '../../components/Surface';
import { Button } from '../../components/Button';
import { PageBootSkeleton, Skeleton, StatsGridSkeleton } from '../../components/Skeleton';
import { PageTransition } from '../../components/PageTransition';

const AdminEnhancerPanel = lazy(() => import('./AdminEnhancerPanel'));

type AdminStats = {
  total_profiles: number;
  total_history: number;
  total_saved_media: number;
  total_saved_bytes: number;
  server_time: string;
};

function NotFound() {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center px-4 text-center">
      <Seo route="admin" />
      <Surface className="w-full max-w-sm p-8">
        <p className="font-mono text-xs text-[var(--ink-subtle)]">404</p>
        <h1 className="mt-2 text-lg font-semibold">Page not found</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">The page you requested does not exist.</p>
        <Button asChild size="sm" variant="secondary" className="mt-5">
          <Link to="/">Return home</Link>
        </Button>
      </Surface>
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
    return <PageBootSkeleton />;
  }

  if (!user || adminCheck.data !== true) {
    return <NotFound />;
  }

  const stats = statsQuery.data;

  return (
    <div className="min-h-[100dvh] text-[var(--ink)]">
      <Seo route="admin" titleOverride="InstaVault Admin" />
      <header
        className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/85 backdrop-blur-md"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3">
            <Button asChild size="sm" variant="ghost">
              <Link to="/">
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </Link>
            </Button>
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
              <ShieldCheck className="h-4 w-4 text-[var(--ok)]" />
              InstaVault Admin
            </span>
          </div>
          <span className="truncate font-mono text-xs text-[var(--ink-muted)]">
            {user.email ?? 'Admin'}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-8 px-4 py-8">
        <PageTransition>
          <div className="space-y-8">
            <section className="space-y-3">
              <h1 className="text-xl font-semibold tracking-tight">Overview</h1>
              {statsQuery.isLoading ? (
                <StatsGridSkeleton />
              ) : statsQuery.isError ? (
                <Surface className="p-4 text-sm text-[var(--danger)]">
                  Unable to load admin statistics.
                </Surface>
              ) : stats ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    { label: 'Accounts', value: stats.total_profiles.toLocaleString() },
                    { label: 'History', value: stats.total_history.toLocaleString() },
                    { label: 'Saved media', value: stats.total_saved_media.toLocaleString() },
                    {
                      label: 'Storage used',
                      value: `${(stats.total_saved_bytes / (1024 * 1024)).toFixed(2)} MB`,
                    },
                  ].map((card) => (
                    <Surface key={card.label} className="p-4">
                      <p className="text-xs text-[var(--ink-muted)]">{card.label}</p>
                      <p className="mt-1 tabular-nums text-2xl font-semibold">{card.value}</p>
                    </Surface>
                  ))}
                </div>
              ) : null}
            </section>

            <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl" />}>
              <AdminEnhancerPanel />
            </Suspense>

            <p className="border-t pt-4 text-xs text-[var(--ink-subtle)]">
              Access is verified strictly on the server via `private.instavault_admins`. Future paid public access uses server-verified Cashfree webhooks writing to `public.instavault_entitlements`.
            </p>
          </div>
        </PageTransition>
      </main>
    </div>
  );
}
