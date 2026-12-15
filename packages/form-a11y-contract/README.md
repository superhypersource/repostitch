# `@superhypersource/form-a11y-contract`

Zero-dependency shared form accessibility primitives and WCAG 2.2 Level A validation contract across `repostitch`, `hypergit`, `devstack-box`, and `super-cli`.

## Entrypoints

- `@superhypersource/form-a11y-contract` — Core pure helpers (`mergeDescribedBy`, `resolveFieldIds`, `getFieldA11yProps`).
- `@superhypersource/form-a11y-contract/react` — Accessible React primitives (`FieldError`, `FormField`, `Select`, `Textarea`, `Checkbox`) styled via semantic CSS custom properties (`--form-*`) with zero hardcoded hex colors.
- `@superhypersource/form-a11y-contract/dom` — Lightweight vanilla DOM helpers (`mergeDescribedBy`, `bindFieldDescription`, `unbindFieldDescription`, `setFieldError`, `clearFieldError`) for zero-build HTML UIs.

## WCAG 2.2 Level A Coverage

- **SC 1.3.1 Info and Relationships** (ARIA1, H44): Explicit `<label for>` and merged `aria-describedby`.
- **SC 3.3.1 Error Identification** (ARIA19, ARIA21): `aria-invalid="true"` paired with stable `role="alert"` error regions.
- **SC 3.3.2 Labels or Instructions** (H44): Programmatic labels and linked helper descriptions.
- **SC 4.1.2 Name, Role, Value**: Native semantic controls with preserved ARIA tokens.
