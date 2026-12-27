import { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { AuthProvider, useAuth } from '../hooks/useAuth';
import { AppShell } from '../components/AppShell';
import { AuthPage } from '../features/authentication/AuthPage';
import { ClipboardPage } from '../features/clipboard/ClipboardPage';
import { DevicesPage } from '../features/devices/DevicesPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { NotFoundPage } from './NotFoundPage';

// Isolated lazy chunk loaded strictly on the protected route.
const AdminWorkspace = lazy(() => import('../features/dheerajcarpentercreatedadmin/AdminWorkspace'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: true,
      retry: 1,
    },
  },
});

function AuthenticatedShell() {
  const { user, authReady } = useAuth();
  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-sm text-[var(--ink-muted)]">
        Loading...
      </div>
    );
  }
  if (!user) return <AuthPage />;
  return <AppShell />;
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<AuthenticatedShell />}>
                <Route index element={<ClipboardPage />} />
                <Route path="devices" element={<DevicesPage />} />
                <Route path="settings" element={<SettingsPage />} />
              </Route>
              <Route
                path="/dheerajcarpentercreatedadmin"
                element={
                  <Suspense
                    fallback={
                      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-sm text-[var(--ink-muted)]">
                        Loading...
                      </div>
                    }
                  >
                    <AdminWorkspace />
                  </Suspense>
                }
              />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </MotionConfig>
  );
}
