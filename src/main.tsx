import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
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
              <Suspense fallback={<p role="status">正在读取轨迹…</p>}>
                <RouteStudies />
              </Suspense>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </HashRouter>
    </HelmetProvider>
  </React.StrictMode>
);
