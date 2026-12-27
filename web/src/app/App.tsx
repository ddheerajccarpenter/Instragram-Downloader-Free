import { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { AuthProvider } from '../hooks/useAuth';
import { AppShell } from '../components/AppShell';
import { AuthPage } from '../features/authentication/AuthPage';
import { HomePage } from '../features/home/HomePage';
import { DownloaderPage } from '../features/downloader/DownloaderPage';
import { EnhancePage } from '../features/enhance/EnhancePage';
import { HistoryPage } from '../features/history/HistoryPage';
import { SavedMediaPage } from '../features/saved/SavedMediaPage';
import { SettingsPage } from '../features/settings/SettingsPage';

// Isolated lazy chunk; backend verifies `private.instavault_admins`.
const AdminPanel = lazy(() => import('../features/dheerajcarpentercreatedadmin/AdminPanel'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: true,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Login is optional — everyone can use InstaVault directly */}
              <Route element={<AppShell />}>
                <Route index element={<HomePage />} />
                <Route path="downloader" element={<DownloaderPage />} />
                <Route path="enhance" element={<EnhancePage />} />
                <Route path="history" element={<HistoryPage />} />
                <Route path="saved" element={<SavedMediaPage />} />
                <Route path="settings" element={<SettingsPage />} />
              </Route>
              <Route path="login" element={<AuthPage />} />
              <Route
                path="dheerajcarpentercreatedadmin"
                element={
                  <Suspense
                    fallback={
                      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-sm text-[var(--ink-muted)]">
                        Loading...
                      </div>
                    }
                  >
                    <AdminPanel />
                  </Suspense>
                }
              />
              <Route path="*" element={<AppShell />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </MotionConfig>
  );
}
