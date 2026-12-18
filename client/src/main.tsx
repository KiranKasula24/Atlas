import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { LoadingState } from '@/components/shared/states';
import { Shell } from '@/app/shell';
import { AuthPage } from '@/features/auth/auth-page';
import { Library } from '@/features/repositories/library';
import { RepositoryLayout } from '@/features/repositories/repository-layout';
import { queryClient } from '@/lib/queries';
import '@fontsource-variable/plus-jakarta-sans/wght.css';
import '@fontsource-variable/geist-mono/wght.css';
import './styles/theme.css';

const Overview = lazy(() =>
  import('@/features/overview/overview').then(({ Overview }) => ({
    default: Overview,
  })),
);
const Explorer = lazy(() =>
  import('@/features/explorer/explorer').then(({ Explorer }) => ({
    default: Explorer,
  })),
);
const Impact = lazy(() =>
  import('@/features/impact/impact').then(({ Impact }) => ({
    default: Impact,
  })),
);

const root = document.getElementById('root');
if (!root) throw new Error('Atlas mount point is missing.');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<AuthPage key="login" />} />
            <Route
              path="/register"
              element={<AuthPage key="register" register />}
            />
            <Route element={<Shell />}>
              <Route path="/repositories" element={<Library />} />
              <Route path="/repositories/:id" element={<RepositoryLayout />}>
                <Route index element={<Navigate to="overview" replace />} />
                <Route
                  path="overview"
                  element={
                    <Suspense fallback={<LoadingState />}>
                      <Overview />
                    </Suspense>
                  }
                />
                <Route
                  path="explore"
                  element={
                    <Suspense fallback={<LoadingState />}>
                      <Explorer />
                    </Suspense>
                  }
                />
                <Route
                  path="impact"
                  element={
                    <Suspense fallback={<LoadingState />}>
                      <Impact />
                    </Suspense>
                  }
                />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/repositories" replace />} />
          </Routes>
        </BrowserRouter>
        <Toaster theme="light" position="bottom-right" />
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
);
