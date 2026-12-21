import type { ReactNode } from 'react';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import { SkipLink } from './SkipLink';
import { ConnectGitHubModal } from '../modals/ConnectGitHubModal';
import { GeminiKeyModal } from '../modals/GeminiKeyModal';

export interface MarketingLayoutProps {
  children: ReactNode;
  /** Hide the global footer (e.g. docs pages with their own layout) */
  hideFooter?: boolean;
}

/**
 * Standard marketing/product page frame: sticky header, content, footer, and header modals.
 */
export function MarketingLayout({ children, hideFooter = false }: MarketingLayoutProps) {
  return (
    <div className="min-h-screen relative overflow-x-clip flex flex-col bg-background text-on-background">
      <SkipLink />
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="flex-1 relative z-10 focus:outline-none">
        {children}
      </main>
      {!hideFooter && <SiteFooter />}
      <ConnectGitHubModal />
      <GeminiKeyModal />
    </div>
  );
}
