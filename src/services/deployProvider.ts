export type DeployProvider = 'vercel' | 'netlify';

export interface DeployFile {
  path: string;
  content: string;
}

export interface DeployStatusUpdate {
  phase: 'preparing' | 'uploading' | 'building' | 'ready';
  message: string;
}

export interface DeployResult {
  provider: DeployProvider;
  deploymentId: string;
  url: string;
  inspectorUrl?: string;
  readyState: string;
}

export const DEPLOY_TOKEN_STORAGE_KEYS: Record<DeployProvider, string> = {
  vercel: 'repostitch_vercel_token',
  netlify: 'repostitch_netlify_token',
};

const VERCEL_API_BASE = 'https://api.vercel.com';
const NETLIFY_API_BASE = 'https://api.netlify.com';

export function getStoredDeployToken(provider: DeployProvider): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const token = window.localStorage.getItem(DEPLOY_TOKEN_STORAGE_KEYS[provider]);
    return token && token.trim().length > 0 ? token.trim() : null;
  } catch {
    return null;
  }
}

export function setStoredDeployToken(provider: DeployProvider, token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token && token.trim().length > 0) {
      window.localStorage.setItem(DEPLOY_TOKEN_STORAGE_KEYS[provider], token.trim());
    } else {
      window.localStorage.removeItem(DEPLOY_TOKEN_STORAGE_KEYS[provider]);
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function clearStoredDeployToken(provider: DeployProvider): void {
  setStoredDeployToken(provider, null);
}

/**
 * Ensures an external URL has a single valid http(s):// scheme and never
 * produces duplicated prefixes such as "https://https://...".
 */
export function normalizeExternalUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  const deduped = trimmed.replace(/^(https?:\/\/)+/i, (match) => {
    const lower = match.toLowerCase();
    return lower.endsWith('http://') ? 'http://' : 'https://';
  });
  if (/^https?:\/\//i.test(deduped)) {
    return deduped;
  }
  return `https://${deduped.replace(/^\/+/, '')}`;
}

export function sanitizeDeployProjectName(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 52);
  return cleaned || 'repostitch-app';
}

/**
 * Builds a zero-token Git handoff deploy URL for Vercel or Netlify
 * prefilled with a pushed GitHub repository URL.
 */
export function buildGitDeployHandoffUrl(
  provider: DeployProvider,
  githubRepoUrl: string,
  projectName?: string,
): string {
  const normalized = normalizeExternalUrl(githubRepoUrl);
  if (!/^https:\/\/(www\.)?github\.com\/[^/\s]+\/[^/\s]+/i.test(normalized)) {
    throw new Error('Provide a valid GitHub repository URL (e.g. https://github.com/owner/repo).');
  }
  const cleanRepoUrl = normalized.replace(/\.git$/i, '').replace(/\/+$/, '');
  if (provider === 'vercel') {
    const params = new URLSearchParams({ 'repository-url': cleanRepoUrl });
    if (projectName) {
      params.set('project-name', sanitizeDeployProjectName(projectName));
    }
    return `https://vercel.com/new/clone?${params.toString()}`;
  }
  const params = new URLSearchParams({ repository: cleanRepoUrl });
  return `https://app.netlify.com/start/deploy?${params.toString()}`;
}

function formatProviderError(
  provider: DeployProvider,
  status: number,
  message?: string,
  retryAfter?: string | null,
): Error {
  const label = provider === 'vercel' ? 'Vercel' : 'Netlify';
  if (status === 401) {
    return new Error(
      `${label} token was rejected (401 Unauthorized). Check that your Personal Access Token is valid and not expired.`,
    );
  }
  if (status === 403) {
    return new Error(
      `${label} token lacks deployment permissions (403 Forbidden). Ensure your token has write/deploy access for this account.`,
    );
  }
  if (status === 429) {
    const retryNote = retryAfter ? ` Retry after ${retryAfter}s.` : ' Wait a moment and try again.';
    return new Error(`${label} API rate limit exceeded (429).${retryNote}`);
  }
  return new Error(message || `${label} deployment failed (${status}).`);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface VercelDeploymentResponse {
  id?: string;
  url?: string;
  readyState?: string;
  inspectorUrl?: string;
  error?: { message?: string; code?: string };
  message?: string;
}

/**
 * Deploys the stitched Vite/React bundle directly from the browser to Vercel
 * using the user's Vercel API token (sent exclusively to https://api.vercel.com).
 */
export async function deployToVercel(params: {
  token: string;
  projectName: string;
  files: DeployFile[];
  onStatus?: (update: DeployStatusUpdate) => void;
  pollIntervalMs?: number;
  maxPollAttempts?: number;
}): Promise<DeployResult> {
  const {
    token,
    projectName,
    files,
    onStatus,
    pollIntervalMs = 2000,
    maxPollAttempts = 8,
  } = params;
  const trimmedToken = token.trim();
  if (!trimmedToken) {
    throw new Error('Enter a Vercel API token to deploy directly from your browser.');
  }
  if (files.length === 0) {
    throw new Error('No project files were generated for deployment.');
  }

  const safeName = sanitizeDeployProjectName(projectName);
  onStatus?.({ phase: 'uploading', message: `Uploading ${files.length} files to Vercel...` });

  const createRes = await fetch(`${VERCEL_API_BASE}/v13/deployments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${trimmedToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: safeName,
      files: files.map((file) => ({
        file: file.path.replace(/^\/+/, ''),
        data: file.content,
        encoding: 'utf-8',
      })),
      projectSettings: {
        framework: 'vite',
        buildCommand: 'npm run build',
        outputDirectory: 'dist',
      },
      target: 'production',
    }),
  });

  const created = (await createRes.json().catch(() => ({}))) as VercelDeploymentResponse;
  if (!createRes.ok || !created.url || !created.id) {
    throw formatProviderError(
      'vercel',
      createRes.status,
      created.error?.message || created.message,
      createRes.headers.get('Retry-After'),
    );
  }

  let readyState = created.readyState ?? 'QUEUED';
  let liveUrl = normalizeExternalUrl(created.url);
  let inspectorUrl = created.inspectorUrl ? normalizeExternalUrl(created.inspectorUrl) : undefined;

  if (readyState === 'READY') {
    onStatus?.({ phase: 'ready', message: 'Live on Vercel!' });
    return {
      provider: 'vercel',
      deploymentId: created.id,
      url: liveUrl,
      inspectorUrl,
      readyState,
    };
  }

  onStatus?.({ phase: 'building', message: `Vercel deployment ${readyState.toLowerCase()}...` });

  for (let attempt = 0; attempt < maxPollAttempts; attempt += 1) {
    if (pollIntervalMs > 0) {
      await delay(pollIntervalMs);
    }
    const pollRes = await fetch(
      `${VERCEL_API_BASE}/v13/deployments/${encodeURIComponent(created.id)}`,
      {
        headers: {
          Authorization: `Bearer ${trimmedToken}`,
        },
      },
    );
    if (!pollRes.ok) {
      break;
    }
    const polled = (await pollRes.json().catch(() => ({}))) as VercelDeploymentResponse;
    readyState = polled.readyState ?? readyState;
    if (polled.url) {
      liveUrl = normalizeExternalUrl(polled.url);
    }
    if (polled.inspectorUrl) {
      inspectorUrl = normalizeExternalUrl(polled.inspectorUrl);
    }
    if (readyState === 'READY') {
      onStatus?.({ phase: 'ready', message: 'Live on Vercel!' });
      break;
    }
    if (readyState === 'ERROR' || readyState === 'CANCELED') {
      throw new Error(
        polled.error?.message ||
          `Vercel deployment ended with status ${readyState}. Check your Vercel build logs for details.`,
      );
    }
    onStatus?.({ phase: 'building', message: `Vercel build status: ${readyState}...` });
  }

  return {
    provider: 'vercel',
    deploymentId: created.id,
    url: liveUrl,
    inspectorUrl,
    readyState,
  };
}

interface NetlifySiteResponse {
  id?: string;
  name?: string;
  ssl_url?: string;
  url?: string;
  admin_url?: string;
  message?: string;
}

interface NetlifyDeployResponse {
  id?: string;
  state?: string;
  ssl_url?: string;
  deploy_ssl_url?: string;
  url?: string;
  deploy_url?: string;
  admin_url?: string;
  message?: string;
}

async function createNetlifySite(
  token: string,
  preferredName: string,
): Promise<NetlifySiteResponse> {
  const attemptCreate = async (body: Record<string, string>) => {
    const res = await fetch(`${NETLIFY_API_BASE}/api/v1/sites`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as NetlifySiteResponse;
    return { res, data };
  };

  const first = await attemptCreate({ name: preferredName });
  if (first.res.ok && first.data.id) {
    return first.data;
  }

  // If the requested subdomain is already taken (422), retry without a fixed name
  // so Netlify assigns an available subdomain automatically.
  if (first.res.status === 422) {
    const fallback = await attemptCreate({});
    if (fallback.res.ok && fallback.data.id) {
      return fallback.data;
    }
    throw formatProviderError(
      'netlify',
      fallback.res.status,
      fallback.data.message,
      fallback.res.headers.get('Retry-After'),
    );
  }

  throw formatProviderError(
    'netlify',
    first.res.status,
    first.data.message,
    first.res.headers.get('Retry-After'),
  );
}

/**
 * Deploys the stitched project bundle directly from the browser to Netlify
 * using the user's Netlify Personal Access Token (sent exclusively to https://api.netlify.com).
 */
export async function deployToNetlify(params: {
  token: string;
  projectName: string;
  files: DeployFile[];
  onStatus?: (update: DeployStatusUpdate) => void;
}): Promise<DeployResult> {
  const { token, projectName, files, onStatus } = params;
  const trimmedToken = token.trim();
  if (!trimmedToken) {
    throw new Error('Enter a Netlify Personal Access Token to deploy directly from your browser.');
  }
  if (files.length === 0) {
    throw new Error('No project files were generated for deployment.');
  }

  const safeName = sanitizeDeployProjectName(projectName);
  onStatus?.({ phase: 'preparing', message: 'Creating Netlify site and packaging archive...' });

  const [{ default: JSZip }, site] = await Promise.all([
    import('jszip'),
    createNetlifySite(trimmedToken, safeName),
  ]);

  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.path.replace(/^\/+/, ''), file.content);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });

  onStatus?.({ phase: 'uploading', message: `Uploading ${files.length} files to Netlify...` });

  const deployRes = await fetch(
    `${NETLIFY_API_BASE}/api/v1/sites/${encodeURIComponent(site.id!)}/deploys`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${trimmedToken}`,
        'Content-Type': 'application/zip',
      },
      body: zipBlob,
    },
  );

  const deployed = (await deployRes.json().catch(() => ({}))) as NetlifyDeployResponse;
  if (!deployRes.ok || !deployed.id) {
    throw formatProviderError(
      'netlify',
      deployRes.status,
      deployed.message,
      deployRes.headers.get('Retry-After'),
    );
  }

  const rawLiveUrl =
    deployed.ssl_url ||
    deployed.deploy_ssl_url ||
    site.ssl_url ||
    deployed.url ||
    deployed.deploy_url ||
    site.url;

  if (!rawLiveUrl) {
    throw new Error('Netlify deployment succeeded but did not return a live URL.');
  }

  onStatus?.({ phase: 'ready', message: 'Live on Netlify!' });

  return {
    provider: 'netlify',
    deploymentId: deployed.id,
    url: normalizeExternalUrl(rawLiveUrl),
    inspectorUrl: deployed.admin_url
      ? normalizeExternalUrl(deployed.admin_url)
      : site.admin_url
        ? normalizeExternalUrl(site.admin_url)
        : undefined,
    readyState: deployed.state ?? 'ready',
  };
}
