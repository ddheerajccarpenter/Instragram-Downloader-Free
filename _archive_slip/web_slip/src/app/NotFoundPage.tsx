import { Link } from 'react-router-dom';
import { Button } from '../components/Button';

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg)] px-4 text-center">
      <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-subtle)]">404</p>
      <h1 className="mt-2 text-lg font-semibold">Page not found</h1>
      <p className="mt-1 text-sm text-[var(--ink-muted)]">
        The page you requested does not exist.
      </p>
      <Link to="/" className="mt-5">
        <Button variant="secondary" size="sm">
          Return home
        </Button>
      </Link>
    </div>
  );
}
