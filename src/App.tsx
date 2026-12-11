import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RequireAuth } from './auth/RequireAuth';
import { RouteMeta } from './components/RouteMeta';
import { LandingPage } from './pages/LandingPage';

// Code-split heavy and secondary routes so the landing page ships a minimal
// initial bundle. The workspace pulls in @xyflow/react + @webcontainer/api.
const WorkspacePage = lazy(() =>
  import('./pages/WorkspacePage').then((m) => ({ default: m.WorkspacePage })),
);
const DesignSystemPage = lazy(() =>
  import('./pages/DesignSystemPage').then((m) => ({ default: m.DesignSystemPage })),
);
const LoginPage = lazy(() =>
  import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const SignupPage = lazy(() =>
  import('./pages/auth/SignupPage').then((m) => ({ default: m.SignupPage })),
);
const DashboardPage = lazy(() =>
  import('./pages/app/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/app/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const TemplatesPage = lazy(() =>
  import('./pages/TemplatesPage').then((m) => ({ default: m.TemplatesPage })),
);
const PricingPage = lazy(() =>
  import('./pages/PricingPage').then((m) => ({ default: m.PricingPage })),
);
const EnterprisePage = lazy(() =>
  import('./pages/EnterprisePage').then((m) => ({ default: m.EnterprisePage })),
);
const DocsPage = lazy(() => import('./pages/docs/DocsPage').then((m) => ({ default: m.DocsPage })));
const DocDetailPage = lazy(() =>
  import('./pages/docs/DocsPage').then((m) => ({ default: m.DocDetailPage })),
);
const ChangelogPage = lazy(() =>
  import('./pages/ChangelogPage').then((m) => ({ default: m.ChangelogPage })),
);
const AboutPage = lazy(() =>
  import('./pages/marketing/CompanyPages').then((m) => ({ default: m.AboutPage })),
);
const CareersPage = lazy(() =>
  import('./pages/marketing/CompanyPages').then((m) => ({ default: m.CareersPage })),
);
const BlogPage = lazy(() =>
  import('./pages/marketing/CompanyPages').then((m) => ({ default: m.BlogPage })),
);
const BlogPostPage = lazy(() =>
  import('./pages/marketing/CompanyPages').then((m) => ({ default: m.BlogPostPage })),
);
const ContactPage = lazy(() =>
  import('./pages/ContactPage').then((m) => ({ default: m.ContactPage })),
);
const SecurityPage = lazy(() =>
  import('./pages/marketing/TrustPages').then((m) => ({ default: m.SecurityPage })),
);
const StatusPage = lazy(() =>
  import('./pages/marketing/TrustPages').then((m) => ({ default: m.StatusPage })),
);
const RoadmapPage = lazy(() =>
  import('./pages/marketing/TrustPages').then((m) => ({ default: m.RoadmapPage })),
);
const TermsPage = lazy(() =>
  import('./pages/legal/LegalPages').then((m) => ({ default: m.TermsPage })),
);
const PrivacyPage = lazy(() =>
  import('./pages/legal/LegalPages').then((m) => ({ default: m.PrivacyPage })),
);
const LicensePage = lazy(() =>
  import('./pages/legal/LegalPages').then((m) => ({ default: m.LicensePage })),
);
const OpenSourcePage = lazy(() =>
  import('./pages/marketing/OpenSourcePages').then((m) => ({ default: m.OpenSourcePage })),
);
const ContributingPage = lazy(() =>
  import('./pages/marketing/OpenSourcePages').then((m) => ({ default: m.ContributingPage })),
);
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
);

function RouteFallback() {
  return (
    <div className="min-h-screen bg-background text-on-background flex items-center justify-center">
      <div className="flex flex-col items-center gap-3" role="status" aria-live="polite">
        <span
          className="w-8 h-8 rounded-full border-2 border-primary/30 border-t-primary animate-spin"
          aria-hidden="true"
        />
        <span className="font-mono text-mono-sm text-on-surface-muted">Loading…</span>
      </div>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <RouteMeta />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* Public / marketing */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/templates" element={<TemplatesPage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/enterprise" element={<EnterprisePage />} />
          <Route path="/docs" element={<DocsPage />} />
          <Route path="/docs/:slug" element={<DocDetailPage />} />
          <Route path="/changelog" element={<ChangelogPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/careers" element={<CareersPage />} />
          <Route path="/blog" element={<BlogPage />} />
          <Route path="/blog/:slug" element={<BlogPostPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/security" element={<SecurityPage />} />
          <Route path="/status" element={<StatusPage />} />
          <Route path="/roadmap" element={<RoadmapPage />} />
          <Route path="/licensing" element={<LicensePage />} />
          {/* Backwards-compatible alias for the earlier /license URL. */}
          <Route path="/license" element={<Navigate to="/licensing" replace />} />
          <Route path="/contributing" element={<ContributingPage />} />
          <Route path="/open-source" element={<OpenSourcePage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/design" element={<DesignSystemPage />} />

          {/* Auth */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />

          {/* App — workspace stays public so the landing CTA keeps working */}
          <Route path="/workspace" element={<WorkspacePage />} />
          <Route
            path="/dashboard"
            element={
              <RequireAuth>
                <DashboardPage />
              </RequireAuth>
            }
          />
          <Route
            path="/settings"
            element={
              <RequireAuth>
                <SettingsPage />
              </RequireAuth>
            }
          />

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
