import { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Download,
  FolderOpen,
  History,
  Home,
  LogIn,
  LogOut,
  Moon,
  Settings,
  Sun,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { GlassTabBar, type GlassTabBarItem } from './liquid-glass/glass-tab-bar';
import { Button } from './Button';
import { Skeleton } from './Skeleton';

type TabRoute = 'home' | 'downloader' | 'history' | 'saved' | 'settings';

const TAB_PATHS: Record<TabRoute, string> = {
  home: '/',
  downloader: '/downloader',
  history: '/history',
  saved: '/saved',
  settings: '/settings',
};

const TABS: readonly GlassTabBarItem<TabRoute>[] = [
  { value: 'home', label: 'Home', icon: <Home strokeWidth={1.75} /> },
  { value: 'downloader', label: 'Fetch', icon: <Download strokeWidth={1.75} /> },
  { value: 'history', label: 'History', icon: <History strokeWidth={1.75} /> },
  { value: 'saved', label: 'Saved', icon: <FolderOpen strokeWidth={1.75} /> },
  { value: 'settings', label: 'Settings', icon: <Settings strokeWidth={1.75} /> },
];

function pathToTab(pathname: string): TabRoute {
  if (pathname.startsWith('/downloader')) return 'downloader';
  if (pathname.startsWith('/history')) return 'history';
  if (pathname.startsWith('/saved')) return 'saved';
  if (pathname.startsWith('/settings')) return 'settings';
  return 'home';
}

export function AppShell() {
  const { user, authReady, signOut } = useAuth();
  const { theme, toggle } = useTheme();
  const { canInstall, promptInstall } = usePwaInstall();
  const location = useLocation();
  const navigate = useNavigate();
  const [avatarFailed, setAvatarFailed] = useState(false);

  const activeTab = pathToTab(location.pathname);
  const displayName = user?.displayName?.trim() || user?.email?.split('@')[0] || 'Account';
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div className="min-h-[100dvh] text-[var(--ink)]">
      {/* Quiet minimal header — Liquid Glass reserved strictly for buttons and the bottom dock */}
      <header
        className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/85 backdrop-blur-md"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-3 sm:px-4">
          <Link to="/" className="flex shrink-0 items-center gap-2 text-sm font-semibold tracking-tight">
            <img src="/icons/icon.svg" alt="" className="size-6 rounded-[7px]" />
            <span>InstaVault</span>
          </Link>

          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            {canInstall ? (
              <Button size="sm" variant="secondary" onClick={() => void promptInstall()}>
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Install</span>
              </Button>
            ) : null}

            <Button
              variant="ghost"
              size="sm"
              className="px-2.5"
              onClick={toggle}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            {!authReady ? (
              <Skeleton className="h-8 w-20 rounded-full" />
            ) : user ? (
              <div className="flex min-w-0 items-center gap-1.5">
                <Link
                  to="/settings"
                  className="flex min-w-0 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] py-1 pl-1 pr-2.5 text-xs font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--elevated)]"
                >
                  {user.photoURL && !avatarFailed ? (
                    <img
                      src={user.photoURL}
                      alt=""
                      onError={() => setAvatarFailed(true)}
                      className="img-outline h-6 w-6 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--elevated)] text-[11px] font-semibold">
                      {initial}
                    </span>
                  )}
                  <span className="hidden max-w-[120px] truncate sm:inline">{displayName}</span>
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  className="px-2.5"
                  onClick={() => void signOut()}
                  aria-label="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </Button>
              </div>
            ) : (
              <Button asChild variant="primary" size="sm" className="px-3.5">
                <Link to="/login">
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Sign in</span>
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-3 pb-[calc(6.75rem+env(safe-area-inset-bottom,0px))] pt-5 sm:px-4 sm:pt-8">
        <Outlet />
        <footer className="mt-14 border-t border-[var(--border)] pt-5 text-xs text-[var(--ink-subtle)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>InstaVault</span>
            <nav aria-label="Footer" className="flex flex-wrap items-center gap-4">
              <Link to="/about" className="transition-colors duration-150 hover:text-[var(--ink)]">About</Link>
              <Link to="/privacy" className="transition-colors duration-150 hover:text-[var(--ink)]">Privacy</Link>
              <Link to="/terms" className="transition-colors duration-150 hover:text-[var(--ink)]">Terms</Link>
              <Link to="/contact" className="transition-colors duration-150 hover:text-[var(--ink)]">Contact</Link>
            </nav>
          </div>
        </footer>
      </main>

      {/* Floating Liquid Glass bottom dock on desktop & mobile (5 spacious tabs) */}
      <nav
        aria-label="Primary navigation"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 sm:px-4"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))' }}
      >
        <GlassTabBar
          aria-label="Primary navigation"
          items={TABS}
          value={activeTab}
          onValueChange={(next) => navigate(TAB_PATHS[next])}
          lens="liquid"
          className="pointer-events-auto"
        />
      </nav>
    </div>
  );
}
