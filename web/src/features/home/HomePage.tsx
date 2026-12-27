import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Download, History, Sparkles, Upload } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { listHistory } from '../../services/instavault';
import { readLocalHistory } from '../../lib/localHistory';
import { Button } from '../../components/Button';

export function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [url, setUrl] = useState('');

  const historyQuery = useQuery({
    queryKey: ['iv-history', user?.uid ?? 'local'],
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
    <div className="space-y-8">
      <section className="rounded-[12px] border bg-[var(--surface)] p-6 sm:p-8">
        <p className="text-xs font-medium text-[var(--ink-subtle)]">
          {user?.displayName ? `Welcome, ${user.displayName.split(' ')[0]}` : 'InstaVault'}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          Save what inspires you.
        </h1>
        <p className="mt-2 max-w-xl text-sm text-[var(--ink-muted)]">
          Download multiple images with smart automatic filenames and enhance charts with Gemini AI. Sign in anytime to sync history across devices — login is completely optional.
        </p>

        <form onSubmit={handleGo} className="mt-5 flex flex-col gap-2 sm:flex-row">
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.instagram.com/p/..."
            aria-label="Instagram post URL"
            className="h-10 flex-1 rounded-[8px] border bg-[var(--bg)] px-3.5 text-sm placeholder:text-[var(--ink-subtle)]"
          />
          <Button type="submit" variant="primary" className="h-10 px-5">
            <Download className="h-4 w-4" />
            <span>Fetch Media</span>
          </Button>
        </form>

        <div className="mt-4 flex flex-wrap gap-2">
          <Link to="/downloader">
            <Button size="sm" variant="secondary">
              <Upload className="h-3.5 w-3.5" />
              Upload owned images
            </Button>
          </Link>
          <Link to="/enhance">
            <Button size="sm" variant="secondary">
              <Sparkles className="h-3.5 w-3.5" />
              AI Image Enhancer
            </Button>
          </Link>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--ink-muted)]" />
            <h2 className="text-sm font-semibold">
              {user ? 'Recent Cloud Downloads' : 'Recent Local Downloads'}
            </h2>
          </div>
          <Link
            to="/history"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            View all
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {historyQuery.isLoading ? (
          <div className="h-24 rounded-[10px] border bg-[var(--surface)] animate-pulse" />
        ) : recent.length === 0 ? (
          <div className="rounded-[10px] border border-dashed bg-[var(--surface)] p-8 text-center text-sm text-[var(--ink-muted)]">
            No downloads yet. Paste an Instagram link or upload images in the Downloader.
          </div>
        ) : (
          <ul className="divide-y rounded-[10px] border bg-[var(--surface)]">
            {recent.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{entry.title}</p>
                  <p className="tabular-nums text-xs text-[var(--ink-subtle)]">
                    {entry.media_count} item{entry.media_count === 1 ? '' : 's'} · {entry.status} ·{' '}
                    {new Date(entry.created_at).toLocaleDateString()}
                  </p>
                </div>
                <Link
                  to={
                    entry.source_url
                      ? `/downloader?url=${encodeURIComponent(entry.source_url)}`
                      : '/history'
                  }
                >
                  <Button size="sm" variant="ghost">
                    Open
                  </Button>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
