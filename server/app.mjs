import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import {
  RepoStitchDb,
  TEMPLATE_LIST,
  hashPasswordScrypt,
  signWebhookPayload,
  slugify,
  uid,
  verifyPasswordScrypt,
} from './db.mjs';

const startedAt = Date.now();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function apiError(status, code, message) {
  return {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      error: {
        code,
        message,
        request_id: uid('req'),
      },
    }),
  };
}

function apiJson(status, payload, extraHeaders = {}) {
  return {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
    body: JSON.stringify(payload),
  };
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    provider: user.provider,
    plan: user.plan,
    createdAt: user.createdAt,
  };
}

const ROLE_SCOPES = {
  owner: ['projects:read', 'projects:write', 'stitch:run', 'org:read', 'org:write', 'audit:read'],
  admin: ['projects:read', 'projects:write', 'stitch:run', 'org:read', 'org:write', 'audit:read'],
  member: ['projects:read', 'projects:write', 'stitch:run'],
  viewer: ['projects:read'],
};

function parseAllowedOrigins(raw) {
  if (Array.isArray(raw)) {
    return new Set(raw.map((item) => String(item).trim()).filter((item) => item && item !== '*'));
  }
  return new Set(
    String(raw || '')
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item && item !== '*')
  );
}

function resolveAuth(headers, db) {
  const rawAuth = headers?.authorization || headers?.Authorization || '';
  const match = String(rawAuth).match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  if (!token) return null;

  if (token.startsWith('rsk_')) {
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    const apiKey = db.data.apiKeys.find((k) => !k.revoked && k.tokenHash === hash);
    if (!apiKey) return null;
    apiKey.lastUsedAt = new Date().toISOString();
    db.save();
    return {
      kind: 'apiKey',
      actor: `key:${apiKey.name}`,
      scopes: new Set(apiKey.scopes),
      user: db.data.users[0] ? publicUser(db.data.users[0]) : null,
    };
  }

  const session = db.data.sessions[token];
  if (!session) return null;
  const user = db.data.users.find((u) => u.id === session.userId);
  if (!user) return null;
  const normalizedEmail = String(user.email || '').trim().toLowerCase();
  const member = db.data.members.find(
    (m) => String(m.email || '').trim().toLowerCase() === normalizedEmail
  );
  if (!member || member.status !== 'active') return null;
  const roleScopes = ROLE_SCOPES[member.role];
  if (!roleScopes) return null;
  return {
    kind: 'session',
    actor: user.email,
    role: member.role,
    scopes: new Set(roleScopes),
    token,
    user: publicUser(user),
  };
}

function requireScope(auth, scope) {
  if (!auth) {
    return apiError(401, 'unauthorized', 'Missing or invalid bearer token.');
  }
  if (!auth.scopes.has(scope)) {
    return apiError(403, 'insufficient_scope', `This token needs ${scope}.`);
  }
  return null;
}

function generateStitchZipFiles(project, build) {
  const title = project.name || 'RepoStitch App';
  const repos = build.repos.length > 0 ? build.repos : project.repoSlugs || ['shadcn/ui'];
  const preset = build.preset || project.presetId || 'framer';
  const pkg = {
    name: slugify(title),
    private: true,
    version: '0.1.0',
    type: 'module',
    scripts: { dev: 'vite', build: 'vite build' },
    dependencies: { react: '^18.3.1', 'react-dom': '^18.3.1' },
    devDependencies: { '@vitejs/plugin-react': '^4.3.4', vite: '^6.0.11' },
    repostitch: { buildId: build.id, projectId: project.id, preset, repos },
  };

  const appCode = `import React from 'react';

export default function App() {
  const repos = ${JSON.stringify(repos)};
  return (
    <main style={{ minHeight: '100vh', background: '#09090B', color: '#FAFAFA', padding: '48px', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <h1 style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>${title.replace(/`/g, '')}</h1>
      <p style={{ color: '#A1A1AA', marginBottom: '24px' }}>Preset: ${preset} · Build ${build.id}</p>
      <section style={{ display: 'grid', gap: '12px', maxWidth: '680px' }}>
        {repos.map((slug) => (
          <div key={slug} style={{ padding: '16px', border: '1px solid #27272A', borderRadius: '8px', background: '#18181B' }}>
            <strong style={{ color: '#8B5CF6' }}>{slug}</strong>
          </div>
        ))}
      </section>
    </main>
  );
}
`;

  return [
    { path: 'package.json', content: JSON.stringify(pkg, null, 2) },
    {
      path: 'vite.config.js',
      content:
        "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\nexport default defineConfig({ plugins: [react()] });\n",
    },
    {
      path: 'index.html',
      content: `<!doctype html><html lang="en" class="dark"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${title}</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`,
    },
    {
      path: 'src/main.tsx',
      content:
        "import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App';\ncreateRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);\n",
    },
    { path: 'src/App.tsx', content: appCode },
    {
      path: 'README.md',
      content: `# ${title}\n\nGenerated by RepoStitch (${build.id}) with preset \`${preset}\`.\n\nRepos:\n${repos.map((r) => `- ${r}`).join('\n')}\n`,
    },
  ];
}

async function emitWebhookEvent(db, type, data) {
  if (!db.data.webhooks || db.data.webhooks.length === 0) return;
  const payload = JSON.stringify({
    id: uid('evt'),
    type,
    created_at: new Date().toISOString(),
    data,
  });
  for (const hook of db.data.webhooks) {
    if (!hook.events.includes(type)) continue;
    const signature = signWebhookPayload(hook.secret, payload);
    hook.lastDeliveryAt = new Date().toISOString();
    hook.lastSignature = signature;
    if (typeof fetch === 'function' && /^https?:\/\//i.test(hook.url) && !hook.dryRun) {
      void fetch(hook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-RepoStitch-Signature': signature,
        },
        body: payload,
      }).catch(() => {});
    }
  }
  db.save();
}

/**
 * Pure request dispatcher for the RepoStitch HTTP API (/api/v1/*).
 */
export async function dispatchApiRequest({ method, url, headers = {}, body = '' }, db) {
  const parsedUrl = new URL(url, 'http://localhost');
  const pathname = parsedUrl.pathname.replace(/^\/api(?=\/v1)/, '');
  const upperMethod = String(method || 'GET').toUpperCase();

  let jsonBody = {};
  if (body && typeof body === 'string') {
    try {
      jsonBody = JSON.parse(body);
    } catch {
      return apiError(400, 'invalid_json', 'Request body must be valid JSON.');
    }
  } else if (body && typeof body === 'object') {
    jsonBody = body;
  }

  // Health (public)
  if (upperMethod === 'GET' && pathname === '/v1/health') {
    return apiJson(200, {
      status: 'ok',
      service: 'repostitch-api',
      version: '1.0.0',
      storage: db.inMemory ? 'memory' : 'file',
      uptime_s: Math.round((Date.now() - startedAt) / 1000),
      counts: {
        projects: db.data.projects.length,
        builds: db.data.builds.length,
        members: db.data.members.length,
        audit: db.data.audit.length,
      },
    });
  }

  // Public templates
  if (upperMethod === 'GET' && pathname === '/v1/templates') {
    return apiJson(200, { data: TEMPLATE_LIST });
  }

  // Public contact endpoint
  if (upperMethod === 'POST' && pathname === '/v1/contact') {
    const name = String(jsonBody.name || '').trim();
    const email = String(jsonBody.email || '').trim().toLowerCase();
    const message = String(jsonBody.message || '').trim();
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !message) {
      return apiError(422, 'validation_error', 'Name, valid email, and message are required.');
    }
    const refId = `RS-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    db.data.contacts.unshift({
      id: uid('cnt'),
      reference: refId,
      name,
      email,
      company: String(jsonBody.company || '').trim(),
      teamSize: String(jsonBody.teamSize || '1-10'),
      intent: String(jsonBody.intent || 'default'),
      message,
      createdAt: new Date().toISOString(),
    });
    db.appendAudit({
      actor: email,
      action: 'contact.submitted',
      target: refId,
      severity: 'info',
    });
    return apiJson(201, { reference: refId, status: 'received' });
  }

  // Auth endpoints
  if (upperMethod === 'POST' && pathname === '/v1/auth/signup') {
    const name = String(jsonBody.name || '').trim();
    const email = String(jsonBody.email || '').trim().toLowerCase();
    const password = String(jsonBody.password || '');
    if (!name) return apiError(422, 'validation_error', 'Please enter your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return apiError(422, 'validation_error', 'Enter a valid email address.');
    }
    if (password.length < 8) {
      return apiError(422, 'validation_error', 'Password must be at least 8 characters.');
    }
    if (db.data.users.some((u) => String(u.email || '').trim().toLowerCase() === email)) {
      return apiError(409, 'conflict', 'An account with this email already exists.');
    }

    const isBootstrap =
      db.data.users.length === 0 && !db.data.members.some((m) => m.role === 'owner');
    const invitation = isBootstrap
      ? null
      : db.data.members.find(
          (m) =>
            String(m.email || '').trim().toLowerCase() === email && m.status === 'invited'
        );

    if (!isBootstrap && !invitation) {
      return apiError(
        403,
        'invite_required',
        'An active workspace invitation is required to sign up.'
      );
    }

    const now = new Date().toISOString();
    const user = {
      id: uid('acct'),
      name,
      email,
      passwordHash: hashPasswordScrypt(password),
      provider: 'email',
      plan: db.data.org.plan,
      createdAt: now,
    };
    db.data.users.push(user);

    if (isBootstrap) {
      db.data.members.push({
        id: uid('mem'),
        name,
        email,
        role: 'owner',
        status: 'active',
        joinedAt: now,
        lastActiveAt: now,
      });
    } else if (invitation) {
      invitation.name = name || invitation.name;
      invitation.status = 'active';
      invitation.lastActiveAt = now;
    }

    const token = `rs_sess_${crypto.randomBytes(24).toString('hex')}`;
    db.data.sessions[token] = { userId: user.id, createdAt: now };
    db.appendAudit({
      actor: email,
      action: isBootstrap ? 'owner.bootstrapped' : 'user.signed_up',
      target: email,
      severity: 'info',
    });
    return apiJson(201, { token, user: publicUser(user) });
  }

  if (upperMethod === 'POST' && pathname === '/v1/auth/login') {
    const email = String(jsonBody.email || '').trim().toLowerCase();
    const password = String(jsonBody.password || '');
    const user = db.data.users.find((u) => String(u.email || '').trim().toLowerCase() === email);
    if (!user || !verifyPasswordScrypt(password, user.passwordHash)) {
      return apiError(401, 'invalid_credentials', 'Invalid email or password.');
    }
    const member = db.data.members.find(
      (m) => String(m.email || '').trim().toLowerCase() === email
    );
    if (!member || member.status !== 'active') {
      return apiError(403, 'account_suspended', 'This workspace membership is not active.');
    }
    const token = `rs_sess_${crypto.randomBytes(24).toString('hex')}`;
    db.data.sessions[token] = { userId: user.id, createdAt: new Date().toISOString() };
    member.lastActiveAt = new Date().toISOString();
    db.appendAudit({ actor: email, action: 'user.signed_in', target: email, severity: 'info' });
    return apiJson(200, { token, user: publicUser(user) });
  }

  const auth = resolveAuth(headers, db);

  if (upperMethod === 'GET' && pathname === '/v1/auth/me') {
    if (!auth) return apiError(401, 'unauthorized', 'Not signed in.');
    return apiJson(200, {
      user: auth.user,
      kind: auth.kind,
      ...(auth.role ? { role: auth.role } : {}),
    });
  }

  if (upperMethod === 'POST' && pathname === '/v1/auth/logout') {
    if (auth?.token) {
      delete db.data.sessions[auth.token];
      db.save();
    }
    return apiJson(200, { ok: true });
  }

  // Projects CRUD
  if (upperMethod === 'GET' && pathname === '/v1/projects') {
    const denied = requireScope(auth, 'projects:read');
    if (denied) return denied;
    return apiJson(200, { data: db.data.projects, next_cursor: null });
  }

  if (upperMethod === 'POST' && pathname === '/v1/projects') {
    const denied = requireScope(auth, 'projects:write');
    if (denied) return denied;
    const name = String(jsonBody.name || '').trim();
    if (!name) return apiError(422, 'validation_error', 'Project name is required.');
    const rawRepos = Array.isArray(jsonBody.repos)
      ? jsonBody.repos
      : Array.isArray(jsonBody.repoSlugs)
        ? jsonBody.repoSlugs
        : [];
    const repoSlugs = rawRepos.map((s) => String(s).trim()).filter(Boolean);
    const project = {
      id: uid('proj'),
      name,
      slug: slugify(name),
      description: String(jsonBody.description || '').trim(),
      repos: repoSlugs.length,
      repoSlugs,
      presetId: String(jsonBody.preset || jsonBody.presetId || 'framer'),
      status: ['draft', 'live', 'archived'].includes(jsonBody.status) ? jsonBody.status : 'draft',
      hue: Math.floor(Math.random() * 360),
      updatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
    db.data.projects.unshift(project);
    db.appendAudit({
      actor: auth.actor,
      action: 'project.created',
      target: project.slug,
      severity: 'info',
    });
    return apiJson(201, { data: project });
  }

  const projectMatch = pathname.match(/^\/v1\/projects\/([^/]+)$/);
  if (projectMatch) {
    const projectId = decodeURIComponent(projectMatch[1]);
    const idx = db.data.projects.findIndex((p) => p.id === projectId || p.slug === projectId);
    if (upperMethod === 'GET') {
      const denied = requireScope(auth, 'projects:read');
      if (denied) return denied;
      if (idx === -1) return apiError(404, 'not_found', 'Project not found.');
      return apiJson(200, { data: db.data.projects[idx] });
    }
    if (upperMethod === 'PATCH') {
      const denied = requireScope(auth, 'projects:write');
      if (denied) return denied;
      if (idx === -1) return apiError(404, 'not_found', 'Project not found.');
      const existing = db.data.projects[idx];
      const nextSlugs = Array.isArray(jsonBody.repoSlugs)
        ? jsonBody.repoSlugs.map(String)
        : existing.repoSlugs;
      db.data.projects[idx] = {
        ...existing,
        ...(jsonBody.name ? { name: String(jsonBody.name).trim() } : {}),
        ...(jsonBody.description !== undefined
          ? { description: String(jsonBody.description).trim() }
          : {}),
        ...(jsonBody.status ? { status: jsonBody.status } : {}),
        ...(jsonBody.presetId ? { presetId: jsonBody.presetId } : {}),
        repoSlugs: nextSlugs,
        repos: nextSlugs ? nextSlugs.length : existing.repos,
        updatedAt: new Date().toISOString(),
      };
      db.save();
      return apiJson(200, { data: db.data.projects[idx] });
    }
    if (upperMethod === 'DELETE') {
      const denied = requireScope(auth, 'projects:write');
      if (denied) return denied;
      if (idx === -1) return apiError(404, 'not_found', 'Project not found.');
      const [removed] = db.data.projects.splice(idx, 1);
      db.appendAudit({
        actor: auth.actor,
        action: 'project.deleted',
        target: removed.slug,
        severity: 'warning',
      });
      return apiJson(200, { deleted: true, id: removed.id });
    }
  }

  // Queue & inspect stitch builds
  const stitchMatch = pathname.match(/^\/v1\/projects\/([^/]+)\/stitch$/);
  if (upperMethod === 'POST' && stitchMatch) {
    const denied = requireScope(auth, 'stitch:run');
    if (denied) return denied;
    const projectId = decodeURIComponent(stitchMatch[1]);
    const project = db.data.projects.find((p) => p.id === projectId || p.slug === projectId);
    if (!project) return apiError(404, 'not_found', 'Project not found.');
    const repos = Array.isArray(jsonBody.repos) && jsonBody.repos.length > 0
      ? jsonBody.repos.map(String)
      : project.repoSlugs || ['shadcn/ui'];
    const preset = String(jsonBody.preset || project.presetId || 'framer');
    const build = {
      id: uid('bld'),
      project_id: project.id,
      status: 'ready',
      repos,
      preset,
      preview_url: `/workspace?project=${encodeURIComponent(project.id)}`,
      duration_ms: 420 + repos.length * 140,
      created_at: new Date().toISOString(),
    };
    db.data.builds.unshift(build);
    project.status = 'live';
    project.repoSlugs = repos;
    project.repos = repos.length;
    project.presetId = preset;
    project.updatedAt = new Date().toISOString();
    db.appendAudit({
      actor: auth.actor,
      action: 'stitch.completed',
      target: project.slug,
      severity: 'info',
    });
    await emitWebhookEvent(db, 'build.ready', { build_id: build.id, project_id: project.id });
    return apiJson(201, build);
  }

  const buildMatch = pathname.match(/^\/v1\/builds\/([^/]+)$/);
  if (upperMethod === 'GET' && buildMatch) {
    const denied = requireScope(auth, 'projects:read');
    if (denied) return denied;
    const build = db.data.builds.find((b) => b.id === decodeURIComponent(buildMatch[1]));
    if (!build) return apiError(404, 'not_found', 'Build not found.');
    return apiJson(200, build);
  }

  const buildExportMatch = pathname.match(/^\/v1\/builds\/([^/]+)\/export$/);
  if (upperMethod === 'GET' && buildExportMatch) {
    const denied = requireScope(auth, 'projects:read');
    if (denied) return denied;
    const build = db.data.builds.find((b) => b.id === decodeURIComponent(buildExportMatch[1]));
    if (!build) return apiError(404, 'not_found', 'Build not found.');
    const project = db.data.projects.find((p) => p.id === build.project_id) || {
      id: build.project_id,
      name: 'RepoStitch Export',
      repoSlugs: build.repos,
      presetId: build.preset,
    };
    const zip = new JSZip();
    for (const file of generateStitchZipFiles(project, build)) {
      zip.file(file.path, file.content);
    }
    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    return {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${slugify(project.name)}.zip"`,
      },
      body: buf,
    };
  }

  // Organization & Members
  if (upperMethod === 'GET' && pathname === '/v1/org') {
    const denied = requireScope(auth, 'org:read');
    if (denied) return denied;
    return apiJson(200, { data: db.data.org });
  }

  if (upperMethod === 'PATCH' && pathname === '/v1/org') {
    const denied = requireScope(auth, 'org:write');
    if (denied) return denied;
    db.data.org = {
      ...db.data.org,
      ...(jsonBody.name ? { name: String(jsonBody.name) } : {}),
      ...(jsonBody.slug ? { slug: slugify(jsonBody.slug) } : {}),
      ...(jsonBody.region ? { region: String(jsonBody.region) } : {}),
      ...(jsonBody.plan ? { plan: jsonBody.plan } : {}),
      ...(jsonBody.billingCycle ? { billingCycle: jsonBody.billingCycle } : {}),
    };
    db.appendAudit({
      actor: auth.actor,
      action: 'org.updated',
      target: db.data.org.slug,
      severity: 'info',
    });
    return apiJson(200, { data: db.data.org });
  }

  if (upperMethod === 'GET' && pathname === '/v1/org/members') {
    const denied = requireScope(auth, 'org:read');
    if (denied) return denied;
    return apiJson(200, { data: db.data.members });
  }

  if (upperMethod === 'POST' && pathname === '/v1/org/members') {
    const denied = requireScope(auth, 'org:write');
    if (denied) return denied;
    const email = String(jsonBody.email || '').trim().toLowerCase();
    const name = String(jsonBody.name || email.split('@')[0]).trim();
    const role = ['owner', 'admin', 'member', 'viewer'].includes(jsonBody.role) ? jsonBody.role : 'member';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return apiError(422, 'validation_error', 'Enter a valid email address.');
    }
    if (db.data.members.some((m) => m.email === email)) {
      return apiError(409, 'conflict', 'That person is already a member.');
    }
    const member = {
      id: uid('mem'),
      name,
      email,
      role,
      status: 'invited',
      joinedAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
    };
    db.data.members.push(member);
    db.appendAudit({ actor: auth.actor, action: 'member.invited', target: email, severity: 'info' });
    return apiJson(201, { data: member });
  }

  const memberMatch = pathname.match(/^\/v1\/org\/members\/([^/]+)$/);
  if (memberMatch) {
    const memberId = decodeURIComponent(memberMatch[1]);
    const idx = db.data.members.findIndex((m) => m.id === memberId);
    if (upperMethod === 'PATCH') {
      const denied = requireScope(auth, 'org:write');
      if (denied) return denied;
      if (idx === -1) return apiError(404, 'not_found', 'Member not found.');
      db.data.members[idx] = {
        ...db.data.members[idx],
        ...(['owner', 'admin', 'member', 'viewer'].includes(jsonBody.role)
          ? { role: jsonBody.role }
          : {}),
        ...(['active', 'invited', 'suspended'].includes(jsonBody.status)
          ? { status: jsonBody.status }
          : {}),
      };
      db.save();
      return apiJson(200, { data: db.data.members[idx] });
    }
    if (upperMethod === 'DELETE') {
      const denied = requireScope(auth, 'org:write');
      if (denied) return denied;
      if (idx === -1) return apiError(404, 'not_found', 'Member not found.');
      const [removed] = db.data.members.splice(idx, 1);
      db.appendAudit({ actor: auth.actor, action: 'member.removed', target: removed.email, severity: 'warning' });
      return apiJson(200, { deleted: true, id: removed.id });
    }
  }

  // API keys
  if (upperMethod === 'GET' && pathname === '/v1/api-keys') {
    const denied = requireScope(auth, 'org:read');
    if (denied) return denied;
    return apiJson(200, {
      data: db.data.apiKeys.map(({ tokenHash: _hash, ...rest }) => rest),
    });
  }

  if (upperMethod === 'POST' && pathname === '/v1/api-keys') {
    const denied = requireScope(auth, 'org:write');
    if (denied) return denied;
    const name = String(jsonBody.name || '').trim();
    const scopes = Array.isArray(jsonBody.scopes) && jsonBody.scopes.length > 0
      ? jsonBody.scopes.map(String)
      : ['projects:read', 'stitch:run'];
    if (!name) return apiError(422, 'validation_error', 'Key name is required.');
    const rawToken = `rsk_live_${crypto.randomBytes(18).toString('hex')}`;
    const record = {
      id: uid('key'),
      name,
      prefix: `${rawToken.slice(0, 14)}…`,
      tokenHash: crypto.createHash('sha256').update(rawToken).digest('hex'),
      scopes,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      revoked: false,
    };
    db.data.apiKeys.unshift(record);
    db.appendAudit({ actor: auth.actor, action: 'apikey.created', target: name, severity: 'info' });
    const { tokenHash: _hash, ...safe } = record;
    return apiJson(201, { data: safe, token: rawToken });
  }

  const apiKeyMatch = pathname.match(/^\/v1\/api-keys\/([^/]+)$/);
  if (upperMethod === 'DELETE' && apiKeyMatch) {
    const denied = requireScope(auth, 'org:write');
    if (denied) return denied;
    const key = db.data.apiKeys.find((k) => k.id === decodeURIComponent(apiKeyMatch[1]));
    if (!key) return apiError(404, 'not_found', 'API key not found.');
    key.revoked = true;
    db.appendAudit({ actor: auth.actor, action: 'apikey.revoked', target: key.name, severity: 'warning' });
    return apiJson(200, { revoked: true, id: key.id });
  }

  // Audit
  if (upperMethod === 'GET' && pathname === '/v1/audit') {
    const denied = requireScope(auth, 'audit:read');
    if (denied) return denied;
    const severity = parsedUrl.searchParams.get('severity');
    const limit = Math.min(200, Math.max(1, Number(parsedUrl.searchParams.get('limit') || 50)));
    const items = db.data.audit
      .filter((entry) => !severity || entry.severity === severity)
      .slice(0, limit);
    return apiJson(200, { data: items });
  }

  // Webhooks
  if (upperMethod === 'GET' && pathname === '/v1/webhooks') {
    const denied = requireScope(auth, 'org:read');
    if (denied) return denied;
    return apiJson(200, {
      data: db.data.webhooks.map(({ secret: _secret, ...rest }) => rest),
    });
  }

  if (upperMethod === 'POST' && pathname === '/v1/webhooks') {
    const denied = requireScope(auth, 'org:write');
    if (denied) return denied;
    const targetUrl = String(jsonBody.url || '').trim();
    const events = Array.isArray(jsonBody.events) && jsonBody.events.length > 0
      ? jsonBody.events.map(String)
      : ['build.ready', 'build.failed'];
    if (!/^https?:\/\//i.test(targetUrl)) {
      return apiError(422, 'validation_error', 'Valid http(s) webhook URL is required.');
    }
    const secret = `whsec_${crypto.randomBytes(16).toString('hex')}`;
    const hook = {
      id: uid('wh'),
      url: targetUrl,
      events,
      secret,
      dryRun: Boolean(jsonBody.dryRun),
      createdAt: new Date().toISOString(),
      lastDeliveryAt: null,
      lastSignature: null,
    };
    db.data.webhooks.push(hook);
    db.appendAudit({ actor: auth.actor, action: 'webhook.created', target: targetUrl, severity: 'warning' });
    return apiJson(201, { data: hook });
  }

  return apiError(404, 'not_found', `Unknown endpoint: ${upperMethod} ${pathname}`);
}

/**
 * Create a Node HTTP request listener serving both /api/v1/* and (optionally) built static files.
 */
export function createRequestListener(options = {}) {
  const db = options.db || new RepoStitchDb({ inMemory: options.inMemory, filePath: options.filePath });
  const distDir = options.distDir || path.resolve(process.cwd(), 'dist');
  const serveStatic = options.serveStatic ?? fs.existsSync(path.join(distDir, 'index.html'));
  const getAllowedOrigins = () =>
    parseAllowedOrigins(
      options.allowedOrigins !== undefined
        ? options.allowedOrigins
        : process.env.REPOSTITCH_ALLOWED_ORIGINS
    );

  return async (req, res) => {
    const reqUrl = req.url || '/';
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    const allowedOrigins = getAllowedOrigins();
    res.setHeader('Vary', 'Origin');
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (reqUrl.startsWith('/api/v1') || reqUrl.startsWith('/v1/')) {
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const rawBody = Buffer.concat(chunks).toString('utf8');
      const result = await dispatchApiRequest(
        { method: req.method, url: reqUrl, headers: req.headers, body: rawBody },
        db
      );
      res.writeHead(result.status, result.headers);
      res.end(result.body);
      return;
    }

    if (serveStatic) {
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
      res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
      const urlPath = new URL(reqUrl, 'http://localhost').pathname;
      const safeRel = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
      let filePath = path.join(distDir, safeRel === '/' ? 'index.html' : safeRel);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    const notFound = apiError(404, 'not_found', 'Static bundle not built; run npm run build or use Vite dev server.');
    res.writeHead(notFound.status, notFound.headers);
    res.end(notFound.body);
  };
}
