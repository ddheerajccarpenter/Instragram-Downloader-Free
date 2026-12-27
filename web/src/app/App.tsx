import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { AuthProvider } from '../hooks/useAuth';
import { GlassStyles, GlassSurfaceProvider } from '../components/liquid-glass';
import { GlassToaster } from '../components/liquid-glass/glass-toast';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { AppShell } from '../components/AppShell';
import { PageBootSkeleton } from '../components/Skeleton';
import { initAnalytics, trackPageView } from '../lib/analytics';
import { AuthPage } from '../features/authentication/AuthPage';
import { HomePage } from '../features/home/HomePage';
import { DownloaderPage } from '../features/downloader/DownloaderPage';
import { HistoryPage } from '../features/history/HistoryPage';
import { SavedMediaPage } from '../features/saved/SavedMediaPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { AboutPage, ContactPage, PrivacyPage, TermsPage } from '../features/info/InfoPages';
import { ErrorPage } from '../features/errors/ErrorPage';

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

function RouteAnalytics() {
  const { pathname } = useLocation();

  useEffect(() => {
    initAnalytics();
  }, []);

  useEffect(() => {
    trackPageView(pathname);
  }, [pathname]);

  return null;
}

export function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <GlassStyles />
        <GlassSurfaceProvider surface="hybrid">
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <BrowserRouter>
                <RouteAnalytics />
                <Routes>
                  <Route element={<AppShell />}>
                    <Route index element={<HomePage />} />
                    <Route path="downloader" element={<DownloaderPage />} />
                    <Route path="history" element={<HistoryPage />} />
                    <Route path="saved" element={<SavedMediaPage />} />
                    <Route path="settings" element={<SettingsPage />} />
                    <Route path="about" element={<AboutPage />} />
                    <Route path="privacy" element={<PrivacyPage />} />
                    <Route path="terms" element={<TermsPage />} />
                    <Route path="contact" element={<ContactPage />} />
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
                  <Route path="400" element={<ErrorPage code={400} />} />
                  <Route path="403" element={<ErrorPage code={403} />} />
                  <Route path="404" element={<ErrorPage code={404} />} />
                  <Route path="429" element={<ErrorPage code={429} />} />
                  <Route path="500" element={<ErrorPage code={500} />} />
                  <Route path="503" element={<ErrorPage code={503} />} />
                  <Route path="505" element={<ErrorPage code={505} />} />
                  <Route path="*" element={<ErrorPage code={404} />} />
                </Routes>
              </BrowserRouter>
              <GlassToaster side="top" align="end" />
            </AuthProvider>
          </QueryClientProvider>
        </GlassSurfaceProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
