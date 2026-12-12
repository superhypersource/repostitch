import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { getDoc } from '../business/docs';
import { setTelemetryRoute, startWebVitalsObserver } from '../services/telemetry';

const STATIC_META: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'RepoStitch — Stitch Open-Source Repos into One Live Frontend',
    description:
      'Paste GitHub repositories, stitch their components onto a canvas, and run the combined Vite + React + Tailwind app in your browser.',
  },
  '/templates': {
    title: 'Templates — RepoStitch',
    description: 'Start from a running product. Search and remix multi-repo templates stitched from open source.',
  },
  '/pricing': {
    title: 'Pricing — RepoStitch',
    description: 'Free, Pro, Team and Enterprise. Transparent limits, annual savings, and an MIT-licensed core.',
  },
  '/enterprise': {
    title: 'Enterprise — RepoStitch',
    description: 'SSO, SCIM, audit logs, self-hosting and a 99.95% SLA. Open-core infrastructure your security team can approve.',
  },
  '/docs': {
    title: 'Documentation — RepoStitch',
    description: 'Guides for stitching repos, self-hosting, the HTTP API, CLI and enterprise identity.',
  },
  '/changelog': {
    title: 'Changelog — RepoStitch',
    description: 'Every release, what changed, and the security notes.',
  },
  '/about': {
    title: 'About — RepoStitch',
    description: 'The team, principles and story behind the open-core repo stitcher.',
  },
  '/careers': {
    title: 'Careers — RepoStitch',
    description: 'Remote-first roles building developer tools that ship weekly.',
  },
  '/blog': {
    title: 'Blog — RepoStitch',
    description: 'Engineering, design and the business of open core.',
  },
  '/contact': {
    title: 'Contact — RepoStitch',
    description: 'Talk to sales, support, security or the team. We reply within one business day.',
  },
  '/security': {
    title: 'Security — RepoStitch',
    description: 'Threat model, controls, compliance posture and responsible disclosure.',
  },
  '/status': {
    title: 'Status — RepoStitch',
    description: 'Live service status and incident history.',
  },
  '/roadmap': {
    title: 'Roadmap — RepoStitch',
    description: 'The public now, next and later roadmap for the open core.',
  },
  '/open-source': {
    title: 'Open Source — RepoStitch',
    description: 'Open-core, not open-washed. MIT repositories, governance and ways to contribute.',
  },
  '/contributing': {
    title: 'Contributing — RepoStitch',
    description: 'Setup, standards, DCO and the path from issue to merge.',
  },
  '/licensing': {
    title: 'License — RepoStitch',
    description: 'The MIT license and the open-core boundary.',
  },
  '/terms': {
    title: 'Terms of Service — RepoStitch',
    description: 'The terms that govern use of the hosted service.',
  },
  '/privacy': {
    title: 'Privacy Policy — RepoStitch',
    description: 'What we collect, how we use it, and your rights.',
  },
  '/design': {
    title: 'Design System — RepoStitch',
    description: 'Tokens, primitives and a living style guide for the open design system.',
  },
  '/login': {
    title: 'Sign in — RepoStitch',
    description: 'Sign in to your RepoStitch workspace.',
  },
  '/signup': {
    title: 'Create an account — RepoStitch',
    description: 'Start free. Upgrade only when you ship.',
  },
  '/dashboard': {
    title: 'Dashboard — RepoStitch',
    description: 'Projects, usage and recent activity for your organization.',
  },
  '/settings': {
    title: 'Settings — RepoStitch',
    description: 'Account, team, billing, SSO/SCIM, audit log and API keys.',
  },
  '/workspace': {
    title: 'Stitch Canvas — RepoStitch',
    description: 'Wire repositories onto the canvas and run the combined frontend in your browser.',
  },
};

function setMeta(selector: string, attr: 'content' | 'href', value: string) {
  const el = document.head.querySelector(selector);
  if (el) el.setAttribute(attr, value);
}

interface PageMeta {
  title: string;
  description: string;
}

const NOT_FOUND_META: PageMeta = {
  title: 'Page not found — RepoStitch',
  description: 'This route did not resolve. Browse the documentation, templates or pricing instead.',
};

function applyMeta(meta: PageMeta, pathname: string) {
  document.title = meta.title;
  setMeta('meta[name="description"]', 'content', meta.description);
  setMeta('meta[property="og:title"]', 'content', meta.title);
  setMeta('meta[property="og:description"]', 'content', meta.description);
  setMeta('meta[name="twitter:title"]', 'content', meta.title);
  setMeta('meta[name="twitter:description"]', 'content', meta.description);

  const canonical = `https://superhypersource.github.io/repostitch${pathname === '/' ? '/' : pathname}`;
  setMeta('link[rel="canonical"]', 'href', canonical);
  setMeta('meta[property="og:url"]', 'content', canonical);
}

/**
 * Keeps document title, description, canonical and social tags in sync with
 * client-side navigation. The static index.html provides the first paint; this
 * handles every subsequent route change.
 *
 * Blog copy is imported on demand so article bodies never enter the initial
 * landing bundle; the generic meta renders first and is upgraded when the
 * article metadata resolves.
 */
export function RouteMeta() {
  const { pathname } = useLocation();

  useEffect(() => {
    startWebVitalsObserver(pathname);
    setTelemetryRoute(pathname);
  }, [pathname]);

  useEffect(() => {
    let cancelled = false;

    const staticMeta = STATIC_META[pathname];
    if (staticMeta) {
      applyMeta(staticMeta, pathname);
      return;
    }

    if (pathname.startsWith('/docs/')) {
      const doc = getDoc(pathname.replace('/docs/', ''));
      if (doc) {
        applyMeta({ title: `${doc.title} — RepoStitch Docs`, description: doc.description }, pathname);
        return;
      }
    }

    if (pathname.startsWith('/blog/')) {
      applyMeta(
        { title: 'Blog — RepoStitch', description: 'Engineering, design and the business of open core.' },
        pathname
      );
      const slug = pathname.replace('/blog/', '');
      void import('../business/content').then(({ getBlogPost }) => {
        if (cancelled) return;
        const post = getBlogPost(slug);
        if (post) {
          applyMeta({ title: `${post.title} — RepoStitch Blog`, description: post.excerpt }, pathname);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    applyMeta(NOT_FOUND_META, pathname);
  }, [pathname]);

  return null;
}
