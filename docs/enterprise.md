# Enterprise

Enterprise adds identity, governance and operational guarantees on top of the
open core. It does not remove rights from the MIT-licensed code.

## Capabilities

| Capability       | Team     | Enterprise           |
| ---------------- | -------- | -------------------- |
| Seats            | 25       | Unlimited            |
| Repos per stitch | 25       | 50                   |
| Audit retention  | 90 days  | Unlimited            |
| SAML / OIDC SSO  | —        | ✅                   |
| SCIM 2.0         | —        | ✅                   |
| Self-hosted      | —        | ✅                   |
| SLA              | 99.9%    | 99.95%               |
| Support          | Priority | Priority + named CSM |

Entitlements are defined in `src/business/plans.ts` and enforced in the settings
UI and org store. A production backend must enforce the same checks
server-side; never trust the client alone.

## Single sign-on

Configure in **Settings → SSO & SCIM**:

1. Choose **SAML 2.0** or **OIDC**.
2. Provide the email domain and the IdP metadata or discovery URL.
3. Optionally enforce SSO org-wide (disables password login for that domain).
4. Save and enable.

Supported providers include Okta, Microsoft Entra ID, Google Workspace, and any
standards-compliant IdP. In a real deployment, map IdP groups to roles:
`owner`, `admin`, `member`, `viewer`.

### Enforcement notes

- Enforce only after a successful test login, or you can lock yourself out.
- Keep at least two owners with break-glass access.
- Domain verification is required before enforcement.

## SCIM 2.0 provisioning

Enable SCIM to sync users and groups:

- **Endpoint:** `https://api.repostitch.dev/scim/v2`
- **Auth:** bearer token shown once on enablement.
- **Behavior:** deactivation in the IdP suspends sessions and revokes the user’s
  API keys. Group changes update roles on the next sync.

Recommended settings: sync every 15 minutes, require email as the external ID,
and map `active` to member status.

## Roles

| Role   | Members | Projects  | Billing | Security | Audit |
| ------ | ------- | --------- | ------- | -------- | ----- |
| Owner  | ✅      | ✅        | ✅      | ✅       | ✅    |
| Admin  | ✅      | ✅        | —       | ✅       | ✅    |
| Member | —       | ✅        | —       | —        | —     |
| Viewer | —       | Read-only | —       | —        | —     |

Owner is intentionally scarce. Billing and destructive actions require owner.

## Audit log

Events record actor, action, target, IP, severity, and timestamp. Covered
events include:

- `member.invited`, `member.role_changed`, `member.suspended`, `member.removed`
- `billing.plan_changed`, `billing.cycle_changed`
- `apikey.created`, `apikey.revoked`
- `project.created`, `project.deleted`
- `security.sso_updated`, `security.scim_enabled`

The log is append-only in the UI and capped client-side at 200 entries for the
demo. A production backend should store events immutably and support export to
your SIEM.

## API keys

Keys are scoped bearer tokens:

- `projects:read`, `projects:write`
- `stitch:run`
- `org:read`, `org:write`
- `audit:read`

Create the smallest scope set. Rotate keys on a schedule and revoke immediately
on suspected compromise. Never place keys in client-side bundles.

## Self-hosted deployment

See [self-hosting.md](./self-hosting.md). Enterprise customers can run the same
image in a VPC or air-gapped environment. There is no phone-home requirement.

## Security review checklist

- [ ] Data-flow diagram reviewed with your security team.
- [ ] SSO enforced and break-glass owners documented.
- [ ] SCIM sync verified with a test user.
- [ ] API keys scoped and rotated.
- [ ] Audit export wired to your SIEM.
- [ ] COOP/COEP and CSP headers present at the edge.
- [ ] Dependency and image scanning enabled.
- [ ] Disaster recovery and upgrade procedure documented.

## Support and SLA

- 99.95% monthly uptime SLA.
- Priority support with a named success manager.
- Security questionnaire support and architecture reviews.
- Quarterly business reviews for Enterprise accounts.

Contact **sales@repostitch.dev** for a signed order form.
