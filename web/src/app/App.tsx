import { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { AuthProvider } from '../hooks/useAuth';
import { GlassStyles, GlassSurfaceProvider } from '../components/liquid-glass';
import { GlassToaster } from '../components/liquid-glass/glass-toast';
import { AppShell } from '../components/AppShell';
import { PageBootSkeleton } from '../components/Skeleton';
import { AuthPage } from '../features/authentication/AuthPage';
import { HomePage } from '../features/home/HomePage';
import { DownloaderPage } from '../features/downloader/DownloaderPage';
import { HistoryPage } from '../features/history/HistoryPage';
import { SavedMediaPage } from '../features/saved/SavedMediaPage';
import { SettingsPage } from '../features/settings/SettingsPage';

// Isolated lazy chunk; backend strictly verifies `private.instavault_admins`.
// AI Image Enhancer lives exclusively inside this protected admin workspace.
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
      <GlassStyles />
      <GlassSurfaceProvider surface="hybrid">
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <BrowserRouter>
              <Routes>
                <Route element={<AppShell />}>
                  <Route index element={<HomePage />} />
                  <Route path="downloader" element={<DownloaderPage />} />
                  <Route path="history" element={<HistoryPage />} />
                  <Route path="saved" element={<SavedMediaPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                </Route>
                <Route path="login" element={<AuthPage />} />
                <Route
                  path="dheerajcarpentercreatedadmin"
                  element={
                    <Suspense fallback={<PageBootSkeleton />}>
                      <AdminPanel />
                    </Suspense>
                  }
                />
                <Route path="*" element={<AppShell />} />
              </Routes>
            </BrowserRouter>
            <GlassToaster side="top" align="end" />
          </AuthProvider>
        </QueryClientProvider>
      </GlassSurfaceProvider>
    </MotionConfig>
  );
}
