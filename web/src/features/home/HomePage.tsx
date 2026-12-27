import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Download, History, Link2, Upload } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { listHistory } from '../../services/instavault';
import { readLocalHistory } from '../../lib/localHistory';
import { Seo } from '../../components/Seo';
import { Surface } from '../../components/Surface';
import { Input } from '../../components/Input';
import { Button } from '../../components/Button';
import { HistoryListSkeleton } from '../../components/Skeleton';
import { PageTransition } from '../../components/PageTransition';

const plural = new Intl.PluralRules('en-US');

function itemLabel(count: number): string {
  return plural.select(count) === 'one' ? '1 file' : `${count.toLocaleString()} files`;
}

export function HomePage() {
  const { user, authReady } = useAuth();
  const navigate = useNavigate();
  const [url, setUrl] = useState('');

  const historyQuery = useQuery({
    queryKey: ['iv-history', user?.uid ?? 'local'],
    enabled: authReady,
    queryFn: () => (user ? listHistory() : Promise.resolve(readLocalHistory())),
  });

  const recent = (historyQuery.data ?? []).slice(0, 5);

  const handleGo = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) return;
    navigate(`/downloader?url=${encodeURIComponent(trimmed)}`);
  };

  return (
    <PageTransition>
      <Seo route="home" />
      <div className="space-y-8">
        <Surface className="p-5 sm:p-8">
          <h1 className="text-balance text-2xl font-semibold text-[var(--ink)] sm:text-[28px]">
            Save what inspires you.
          </h1>
          <p className="mt-2 max-w-xl text-pretty text-sm text-[var(--ink-muted)]">
            Download Instagram carousel images as separate files with clean, numbered names. No account required for local use.
          </p>

          <form onSubmit={handleGo} className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <Input
                type="url"
                inputSize="lg"
                clearable
                onClear={() => setUrl('')}
                start={<Link2 className="h-4 w-4" />}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                enterKeyHint="go"
                placeholder="https://www.instagram.com/p/..."
                aria-label="Instagram post URL"
              />
            </div>
            <Button type="submit" variant="primary" className="h-11 shrink-0 px-5">
              <Download className="h-4 w-4" />
              <span>Fetch Media</span>
            </Button>
          </form>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button asChild size="sm" variant="secondary">
              <Link to="/downloader">
                <Upload className="h-3.5 w-3.5" />
                Upload owned images
              </Link>
            </Button>
          </div>
        </Surface>

        <section className="space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[var(--ink-subtle)]" strokeWidth={1.75} />
              <h2 className="text-sm font-medium text-[var(--ink)]">
                {user ? 'Recent cloud downloads' : 'Recent local downloads'}
              </h2>
            </div>
            <Link
              to="/history"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--ink-muted)] transition-colors duration-150 hover:text-[var(--ink)]"
            >
              View all
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          {!authReady || historyQuery.isLoading ? (
            <HistoryListSkeleton rows={3} />
          ) : recent.length === 0 ? (
            <Surface className="flex flex-col items-center gap-3 px-6 py-10 text-center text-sm text-[var(--ink-muted)]">
              <p className="text-pretty">No downloads yet. Paste an Instagram link or upload images to start.</p>
              <Button asChild size="sm" variant="secondary">
                <Link to="/downloader">Open Fetch</Link>
              </Button>
            </Surface>
          ) : (
            <Surface className="divide-y overflow-hidden">
              {recent.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-3 px-4 py-3.5 text-sm sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-[var(--ink)]" title={entry.title}>
                      {entry.title}
                    </p>
                    <p className="mt-0.5 tabular-nums text-xs text-[var(--ink-subtle)]">
                      {itemLabel(entry.media_count)} · {entry.status} ·{' '}
                      {new Date(entry.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <Button asChild size="sm" variant="ghost" className="shrink-0">
                    <Link
                      to={
                        entry.source_url
                          ? `/downloader?url=${encodeURIComponent(entry.source_url)}`
                          : '/history'
                      }
                    >
                      Open
                    </Link>
                  </Button>
                </div>
              ))}
            </Surface>
          )}
        </section>

        <section className="grid gap-4 border-t border-[var(--border)] pt-6 sm:grid-cols-3">
          <div>
            <h2 className="text-sm font-medium text-[var(--ink)]">Separate files, no ZIP</h2>
            <p className="mt-1 text-pretty text-xs leading-relaxed text-[var(--ink-muted)]">
              Each carousel slide saves as its own image file so you can open, share, and sort them directly.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-medium text-[var(--ink)]">Clean numbered names</h2>
            <p className="mt-1 text-pretty text-xs leading-relaxed text-[var(--ink-muted)]">
              Titles turn into readable filenames like <code className="font-mono">morning_habits_01.jpg</code> without duplicates.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-medium text-[var(--ink)]">Local-first privacy</h2>
            <p className="mt-1 text-pretty text-xs leading-relaxed text-[var(--ink-muted)]">
              Use everything locally without signing up. Google sign-in is optional for synced cloud history.
            </p>
          </div>
        </section>
      </div>
    </PageTransition>
  );
}
