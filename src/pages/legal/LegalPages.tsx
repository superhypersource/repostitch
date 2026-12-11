import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { MarketingLayout } from '../../components/layout/MarketingLayout';
import { PageHero } from '../../components/marketing/Marketing';
import { Badge, Body, Card, Container, Mono, Title } from '../../design-system';

function LegalSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 flex flex-col gap-2">
      <h2 className="font-headline text-title-lg text-on-background">{title}</h2>
      <div className="flex flex-col gap-2 text-body-md text-on-surface-muted leading-relaxed [&_a]:text-secondary [&_a:hover]:underline [&_strong]:text-on-surface">
        {children}
      </div>
    </section>
  );
}

function LegalPage({
  eyebrow,
  title,
  updated,
  children,
}: {
  eyebrow: string;
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <MarketingLayout>
      <PageHero
        eyebrow={eyebrow}
        title={title}
        description={
          <span className="inline-flex items-center gap-2">
            <Badge variant="outline" tone="secondary">
              Last updated {updated}
            </Badge>
            <Mono className="text-[11px]">Plain-language summary first, binding text below.</Mono>
          </span>
        }
        align="left"
      />
      <Container className="pb-16 max-w-3xl">
        <div className="flex flex-col gap-7">{children}</div>
        <div className="mt-10 pt-5 border-t border-outline flex flex-wrap gap-4">
          <Link to="/terms" className="font-label text-label-md text-secondary hover:underline">
            Terms
          </Link>
          <Link to="/privacy" className="font-label text-label-md text-secondary hover:underline">
            Privacy
          </Link>
          <Link to="/licensing" className="font-label text-label-md text-secondary hover:underline">
            License
          </Link>
          <Link to="/contact" className="font-label text-label-md text-secondary hover:underline">
            Contact
          </Link>
        </div>
      </Container>
    </MarketingLayout>
  );
}

export function TermsPage() {
  return (
    <LegalPage eyebrow="Legal" title="Terms of Service" updated="2026-12-10">
      <Card variant="minimal" padding="lg">
        <Title className="text-title-md text-on-surface">The short version</Title>
        <p className="text-body-md text-on-surface-muted mt-1">
          Use RepoStitch lawfully, keep your account secure, and don’t abuse the hosted service. The
          core is MIT licensed; paid plans add hosted capacity and enterprise controls. You own what
          you build.
        </p>
      </Card>

      <LegalSection id="acceptance" title="1. Acceptance of these terms">
        <p>
          By creating an account or using the hosted service at repostitch.dev (the “Service”), you
          agree to these Terms. If you use the Service on behalf of an organization, you represent
          that you can bind that organization. Self-hosted deployments are governed by the MIT
          license and your own policies.
        </p>
      </LegalSection>

      <LegalSection id="accounts" title="2. Accounts and security">
        <p>
          You are responsible for your credentials and for activity under your account. Enterprise
          organizations may enforce SSO and SCIM provisioning. Notify us immediately at
          <a href="mailto:security@repostitch.dev"> security@repostitch.dev</a> if you suspect
          unauthorized access.
        </p>
      </LegalSection>

      <LegalSection id="plans" title="3. Plans, billing and trials">
        <p>
          Free, Pro, Team and Enterprise plans have the limits published on the pricing page. Paid
          subscriptions renew automatically until cancelled. Annual plans are billed upfront and are
          non-refundable except where required by law. Trials convert to paid plans unless cancelled
          before the trial ends. We may change prices with at least 30 days’ notice before your next
          renewal.
        </p>
      </LegalSection>

      <LegalSection id="acceptable-use" title="4. Acceptable use">
        <p>You agree not to:</p>
        <ul className="list-disc pl-5 flex flex-col gap-1">
          <li>
            Violate any law or third-party right, including intellectual property and privacy
            rights.
          </li>
          <li>
            Upload malware, attempt to breach the Service, or probe it without written
            authorization.
          </li>
          <li>Circumvent entitlement limits, rate limits, or seat controls.</li>
          <li>Use the Service to build or distribute content that is illegal or harmful.</li>
          <li>Resell or white-label the hosted Service without a written agreement.</li>
        </ul>
      </LegalSection>

      <LegalSection id="ip" title="5. Intellectual property">
        <p>
          You retain ownership of repositories, prompts, and artifacts you create. You grant us a
          limited license to host, transmit and display that content solely to operate the Service.
          The RepoStitch name, logo and hosted-service code are our property. The open-source core
          is licensed under MIT, which controls in the event of a conflict for that code.
        </p>
      </LegalSection>

      <LegalSection id="third-party" title="6. Third-party services">
        <p>
          The Service connects directly from your browser to GitHub and to AI providers you
          configure. Your use of those services is governed by their terms. We do not proxy or store
          those credentials on our servers.
        </p>
      </LegalSection>

      <LegalSection id="warranty" title="7. Disclaimers">
        <p>
          The Service is provided “as is” and “as available.” To the maximum extent permitted by
          law, we disclaim all warranties, express or implied, including merchantability, fitness
          for a particular purpose and non-infringement. We do not warrant uninterrupted or
          error-free operation.
        </p>
      </LegalSection>

      <LegalSection id="liability" title="8. Limitation of liability">
        <p>
          To the maximum extent permitted by law, neither party is liable for indirect, incidental,
          special, consequential or punitive damages, or for lost profits or data. Our aggregate
          liability is limited to the greater of the amount you paid in the 12 months before the
          claim or USD 100. Enterprise SLAs and support terms in a signed order form control over
          this section.
        </p>
      </LegalSection>

      <LegalSection id="termination" title="9. Termination">
        <p>
          You may cancel at any time. We may suspend or terminate access for material breach,
          non-payment, or conduct that risks the Service or other users. On termination, you can
          export your projects; we delete hosted data according to the Privacy Policy.
        </p>
      </LegalSection>

      <LegalSection id="law" title="10. Governing law and disputes">
        <p>
          These Terms are governed by the laws of the State of Delaware, excluding its
          conflict-of-laws rules. Disputes will be resolved in the state or federal courts located
          in Delaware, unless a signed enterprise agreement says otherwise.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="11. Changes">
        <p>
          We may update these Terms. Material changes will be announced in the changelog and by
          email at least 14 days before they take effect. Continued use after the effective date
          constitutes acceptance.
        </p>
      </LegalSection>

      <LegalSection id="contact" title="12. Contact">
        <p>
          Questions: <a href="mailto:legal@repostitch.dev">legal@repostitch.dev</a>. Security:
          <a href="mailto:security@repostitch.dev"> security@repostitch.dev</a>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}

export function PrivacyPage() {
  return (
    <LegalPage eyebrow="Legal" title="Privacy Policy" updated="2026-12-10">
      <Card variant="minimal" padding="lg">
        <Title className="text-title-md text-on-surface">The short version</Title>
        <p className="text-body-md text-on-surface-muted mt-1">
          The default app is local-first: your repos, tokens and AI keys stay in your browser. We
          collect the minimum needed to run accounts, billing, and the hosted service. We do not
          sell personal data.
        </p>
      </Card>

      <LegalSection id="collect" title="1. What we collect">
        <ul className="list-disc pl-5 flex flex-col gap-1">
          <li>
            <strong>Account data:</strong> name, email, authentication provider, and organization
            membership.
          </li>
          <li>
            <strong>Billing data:</strong> plan, billing cycle, invoice history and tax identifiers
            via our payment processor.
          </li>
          <li>
            <strong>Usage data:</strong> aggregate feature usage and error diagnostics needed to
            operate the Service.
          </li>
          <li>
            <strong>Support data:</strong> messages and attachments you send us.
          </li>
        </ul>
        <p>
          GitHub tokens and AI provider keys are stored in browser localStorage and sent directly to
          those providers. They are not transmitted to RepoStitch servers in the default deployment.
        </p>
      </LegalSection>

      <LegalSection id="cookies" title="2. Cookies and local storage">
        <p>
          We use localStorage for your session and workspace preferences, and a minimal set of
          first-party cookies for authentication on the hosted service. We do not use third-party
          advertising cookies.
        </p>
      </LegalSection>

      <LegalSection id="use" title="3. How we use data">
        <ul className="list-disc pl-5 flex flex-col gap-1">
          <li>Provide, secure and improve the Service.</li>
          <li>Process payments and prevent fraud.</li>
          <li>Communicate about product changes, security notices and support.</li>
          <li>Comply with legal obligations and enforce our Terms.</li>
        </ul>
      </LegalSection>

      <LegalSection id="sharing" title="4. Sharing and processors">
        <p>
          We share data with vetted processors for hosting, payments, email and error monitoring
          under data processing agreements. We may disclose data if required by law or to protect
          rights and safety. We do not sell personal data.
        </p>
      </LegalSection>

      <LegalSection id="retention" title="5. Retention">
        <p>
          Account data is retained while your account is active and for up to 30 days after
          deletion, except where billing or legal obligations require longer retention. Audit logs
          are retained for 90 days on Team and per contract on Enterprise.
        </p>
      </LegalSection>

      <LegalSection id="rights" title="6. Your rights">
        <p>
          Depending on your jurisdiction, you may request access, correction, deletion, portability,
          or restriction of your personal data, and you may object to certain processing. Email
          <a href="mailto:privacy@repostitch.dev"> privacy@repostitch.dev</a>. You can also complain
          to your local supervisory authority.
        </p>
      </LegalSection>

      <LegalSection id="security" title="7. Security">
        <p>
          We use encryption in transit, least-privilege access, audit logging, dependency scanning
          and code review. No system is perfectly secure; please report vulnerabilities responsibly
          via
          <Link to="/security"> our security page</Link>.
        </p>
      </LegalSection>

      <LegalSection id="children" title="8. Children">
        <p>
          The Service is not directed to children under 16, and we do not knowingly collect their
          personal data. Contact us if you believe a child has provided data and we will delete it.
        </p>
      </LegalSection>

      <LegalSection id="international" title="9. International transfers">
        <p>
          We process data in the United States and the European Union. Where required, transfers
          rely on Standard Contractual Clauses or an equivalent mechanism. Enterprise customers can
          select a data-residency region.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="10. Changes and contact">
        <p>
          We will post changes here and announce material updates. Controller: RepoStitch, Inc.
          Contact:
          <a href="mailto:privacy@repostitch.dev"> privacy@repostitch.dev</a>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}

const MIT_TEXT = `MIT License

Copyright (c) 2026 RepoStitch Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

export function LicensePage() {
  return (
    <MarketingLayout>
      <PageHero
        eyebrow="License"
        title="MIT licensed, with no rug-pull clause."
        description="The core runtime, canvas, design system and CLI are MIT. Enterprise adds hosted controls and support under a commercial agreement; it does not remove rights from the core."
        actions={
          <Badge variant="soft" tone="success">
            OSI-approved · MIT
          </Badge>
        }
      />

      <Container className="pb-16 max-w-4xl">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-gutter-md items-start">
          <Card variant="minimal" padding="lg">
            <div className="flex items-center justify-between mb-3">
              <Mono className="text-[11px] uppercase tracking-wider">LICENSE</Mono>
              <Badge variant="outline" tone="neutral">
                MIT
              </Badge>
            </div>
            <pre className="font-mono text-[12px] text-on-surface-muted leading-relaxed whitespace-pre-wrap">
              {MIT_TEXT}
            </pre>
          </Card>

          <div className="flex flex-col gap-gutter-md">
            <Card variant="minimal" padding="lg" className="flex flex-col gap-2">
              <Title className="text-title-md text-on-surface">What’s covered</Title>
              <ul className="flex flex-col gap-1 text-body-md text-on-surface-muted">
                {[
                  'Web app and stitch canvas',
                  'Open design system and tokens',
                  'Browser runtime wrappers',
                  'CLI and template manifests',
                  'Documentation',
                ].map((i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-success mt-2 shrink-0" /> {i}
                  </li>
                ))}
              </ul>
            </Card>
            <Card variant="minimal" padding="lg" className="flex flex-col gap-2">
              <Title className="text-title-md text-on-surface">What’s commercial</Title>
              <Body className="text-body-md">
                Hosted billing infrastructure, enterprise support, SLAs, and managed SSO/SCIM
                operations. These are described in an order form and never restrict the MIT core.
              </Body>
            </Card>
            <Card variant="minimal" padding="lg" className="flex flex-col gap-2">
              <Title className="text-title-md text-on-surface">Third-party notices</Title>
              <Body className="text-body-md">
                Dependencies retain their own licenses. Run{' '}
                <Mono className="text-[11px]">npm run licenses</Mono> to generate the full notice
                file for a release.
              </Body>
            </Card>
          </div>
        </div>

        <div className="mt-8">
          <Link
            to="/contributing"
            className="font-label text-label-md text-secondary hover:underline"
          >
            Contribution licensing &amp; DCO →
          </Link>
        </div>
      </Container>
    </MarketingLayout>
  );
}
