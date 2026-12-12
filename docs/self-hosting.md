# Self-hosting

The production artifact is a static bundle served by nginx. No database,
backend, or external service is required.

## Requirements

- Docker 24+ and Docker Compose v2 (or Kubernetes).
- A host with HTTPS termination (nginx, Caddy, or a load balancer).
- Cross-origin isolation headers at the edge.
- Node.js 20+ only if you build outside Docker.

## Docker Compose (recommended)

```bash
git clone https://github.com/repostitch/repostitch.git
cd repostitch
docker compose up -d --build
# → http://localhost:8080
```

The compose file runs nginx read-only with dropped capabilities, an explicit
tmpfs for runtime paths, and a healthcheck.

## Build and run without Compose

```bash
docker build -t repostitch:1.0.0 .
docker run -d --name repostitch -p 8080:80 --read-only \
  --tmpfs /var/cache/nginx --tmpfs /var/run --tmpfs /tmp \
  repostitch:1.0.0
```

## Sandbox Runner & Optional Isolation Profile

By default, RepoStitch uses the open-source `LocalServerRunner` served by `server/app.mjs`
and proxies live Vite previews on the same origin under `/api/v1/sandbox/sessions/<id>/preview/`.
This default profile works in air-gapped networks and **does not require** COOP/COEP headers,
`unsafe-eval`, or external StackBlitz CSP allowlists.

### Optional WebContainer Isolation Profile (Static Hosts)

Only if you deploy RepoStitch as a static-only site without `server/app.mjs` and explicitly
opt into browser-only WebContainer previews (`VITE_ENABLE_WEBCONTAINER=true`), enable
cross-origin isolation headers and StackBlitz CSP domains at your edge:

```nginx
add_header Cross-Origin-Opener-Policy "same-origin" always;
add_header Cross-Origin-Embedder-Policy "credentialless" always;
```

For `server/app.mjs`, set `REPOSTITCH_ENABLE_WEBCONTAINER_HEADERS=true`. `credentialless`
keeps WebContainers working while allowing cross-origin fonts and images that do not send
credentials. If your policy requires `require-corp`, audit every third-party asset for
`Cross-Origin-Resource-Policy`.

The bundled `nginx.conf` sets strict baseline headers (`X-Content-Type-Options`,
`X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and a CSP without `unsafe-eval`
or StackBlitz hosts) by default.

## SPA fallback

Client-side routes must resolve to `index.html`:

```nginx
location / {
  try_files $uri $uri/ /index.html;
}
```

Set long-lived immutable caching for `/assets/*` and `no-store` for
`/index.html`.

## Environment

The static app needs no secrets. Optional build-time variables are documented in
`.env.example`:

```bash
VITE_SITE_URL=https://repostitch.example.com
# VITE_API_BASE_URL=...
# VITE_AUTH_MODE=local   # or oidc
```

Rebuild after changing `VITE_*` variables; they are inlined at build time.

## Kubernetes sketch

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: repostitch
spec:
  replicas: 2
  selector:
    matchLabels: { app: repostitch }
  template:
    metadata:
      labels: { app: repostitch }
    spec:
      containers:
        - name: web
          image: ghcr.io/repostitch/repostitch:1.0.0
          ports: [{ containerPort: 80 }]
          readinessProbe:
            httpGet: { path: /, port: 80 }
          resources:
            requests: { cpu: 50m, memory: 64Mi }
            limits: { cpu: 500m, memory: 256Mi }
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities: { drop: ["ALL"] }
---
apiVersion: v1
kind: Service
metadata:
  name: repostitch
spec:
  selector: { app: repostitch }
  ports: [{ port: 80, targetPort: 80 }]
```

Use an Ingress with TLS and add the COOP/COEP headers there if you terminate at
the ingress.

## Reverse proxy (Caddy)

```caddy
repostitch.example.com {
  encode zstd gzip
  header {
    Cross-Origin-Opener-Policy same-origin
    Cross-Origin-Embedder-Policy credentialless
  }
  reverse_proxy 127.0.0.1:8080
}
```

## Upgrades

1. Pull the new tag or image.
2. Rebuild/restart the container.
3. Hard-refresh once to clear the previous asset manifest.

Because data is local-first, upgrades do not migrate repositories. Persisted
demo auth/org data lives in users’ browsers; clearing site data resets it.

## Air-gapped deployments

- The image serves only static files.
- Disable GitHub and AI features via your own feature flags if users should not
  reach external networks.
- Mirror fonts locally if your CSP forbids Google Fonts.
- Host the container image in your own registry.

## Backup

There is no server-side state to back up for the default deployment. If you add
a backend adapter, back up its database and object storage separately.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Preview stays blank | COOP/COEP headers missing |
| `SharedArrayBuffer is not defined` | Not cross-origin isolated |
| 404 on refresh | SPA fallback missing |
| Fonts blocked | CSP `style-src`/`font-src` too strict |
| WebContainer fetch fails | CSP `connect-src`/`frame-src` missing host |
