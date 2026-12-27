import { NavLink, Outlet } from 'react-router-dom';
import { Clipboard, Laptop, LogOut, Moon, Settings, Sun } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import { Button } from './Button';

const NAV_ITEMS = [
  { to: '/', label: 'Clipboard', icon: Clipboard, end: true },
  { to: '/devices', label: 'Devices', icon: Laptop, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
];

export function AppShell() {
  const { user, signOut } = useAuth();
  const { theme, toggle } = useTheme();

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      <header className="sticky top-0 z-30 border-b bg-[var(--bg)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-6">
            <NavLink to="/" className="flex items-center gap-2 text-sm font-semibold tracking-tight">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] bg-[var(--ink)] text-[var(--bg)]">
                <Clipboard className="h-3.5 w-3.5" />
              </span>
              <span>Slip</span>
            </NavLink>
            <nav aria-label="Primary navigation" className="hidden items-center gap-1 sm:flex">
              {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2.5 text-sm transition-colors duration-150 ${
                      isActive
                        ? 'bg-[var(--elevated)] font-medium text-[var(--ink)]'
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
            ) : null}
          </div>
        </div>
        {/* Mobile navigation row */}
        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-1 border-t px-4 py-1.5 sm:hidden"
        >
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[6px] px-2 text-xs transition-colors duration-150 ${
                  isActive
                    ? 'bg-[var(--elevated)] font-medium text-[var(--ink)]'
                    : 'text-[var(--ink-muted)]'
                }`
              }
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}
