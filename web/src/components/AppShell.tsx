import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  Download,
  FolderOpen,
  History,
  Home,
  LogIn,
  LogOut,
  Moon,
  Settings,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { Button } from './Button';

const NAV = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/downloader', label: 'Downloader', icon: Download, end: false },
  { to: '/enhance', label: 'Enhance', icon: Sparkles, end: false },
  { to: '/history', label: 'History', icon: History, end: false },
  { to: '/saved', label: 'Saved', icon: FolderOpen, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
];

export function AppShell() {
  const { user, signOut } = useAuth();
  const { theme, toggle } = useTheme();
  const { canInstall, promptInstall } = usePwaInstall();

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      <header className="sticky top-0 z-30 border-b bg-[var(--bg)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-5">
            <NavLink to="/" className="flex items-center gap-2 text-sm font-semibold tracking-tight">
              <img src="/icons/icon.svg" alt="" className="h-6 w-6 rounded-[6px]" />
              <span>InstaVault</span>
            </NavLink>
            <nav aria-label="Main navigation" className="hidden items-center gap-0.5 md:flex">
              {NAV.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium transition-colors duration-150 ${
                      isActive
                        ? 'bg-[var(--elevated)] text-[var(--ink)]'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover-surface'
                    }`
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {canInstall ? (
              <Button size="sm" variant="secondary" onClick={() => void promptInstall()}>
                Install
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              onClick={toggle}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            {user ? (
              <Button variant="ghost" size="sm" onClick={() => void signOut()} aria-label="Sign out">
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            ) : (
              <Link to="/login">
                <Button variant="secondary" size="sm">
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Sign in</span>
                </Button>
              </Link>
            )}
          </div>
        </div>

        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-0.5 overflow-x-auto border-t px-2 py-1.5 md:hidden"
        >
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `inline-flex h-8 shrink-0 items-center gap-1 rounded-[6px] px-2.5 text-[11px] font-medium ${
                  isActive ? 'bg-[var(--elevated)] text-[var(--ink)]' : 'text-[var(--ink-muted)]'
                }`
              }
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}
