import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import Layout from '@/components/Layout';
import Index from './pages';
import NotFound from './pages/404';
import HomePage from '@/pages/total';
import '@/styles/index.css';

const RouteStudies = lazy(() => import('./pages/route-studies'));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <HelmetProvider>
      <HashRouter>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/summary" element={<HomePage />} />
          <Route
            path="/route-studies"
            element={
              <Layout>
                <Suspense
                  fallback={
                    <p
                      role="status"
                      className="mx-auto w-full max-w-6xl text-sm text-neutral-300"
                    >
                      正在读取轨迹…
                    </p>
                  }
                >
                  <RouteStudies />
                </Suspense>
              </Layout>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </HashRouter>
    </HelmetProvider>
  </React.StrictMode>
);
