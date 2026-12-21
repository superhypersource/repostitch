/**
 * Shared Node 22 + browser-compatible GitHub Pull Request helper.
 * Creates an atomic commit on a new feature branch via the GitHub Git Data API
 * and opens a pull request via the Pulls API.
 */

export function parseOwnerRepo(input) {
  const trimmed = String(input || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  const parts = trimmed.split('/').filter(Boolean);
  if (parts.length !== 2) return null;
  const [owner, repo] = parts;
  if (!/^[a-zA-Z0-9_.-]+$/.test(owner) || !/^[a-zA-Z0-9_.-]+$/.test(repo)) {
    return null;
  }
  return { owner, repo, fullName: `${owner}/${repo}` };
}

function sanitizeGitBranchName(branch) {
  return String(branch || '')
    .trim()
    .replace(/^refs\/heads\//i, '')
    .replace(/[^a-zA-Z0-9/_.-]+/g, '-')
    .replace(/\/+/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.{2,}/g, '-')
    .replace(/\.lock$/i, '');
}

function encodeBranchPath(branch) {
  return branch
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function buildHeaders(token) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'repostitch-cli',
  };
}

function createApiError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

export async function createGitHubPullRequest(params) {
  const {
    token,
    owner,
    repo,
    baseBranch = 'main',
    branchName,
    title,
    body = '',
    commitMessage,
    files = [],
    fetchImpl = fetch,
    apiBaseUrl = 'https://api.github.com',
  } = params;

  const cleanToken = String(token || '').trim();
  const cleanOwner = String(owner || '').trim();
  const cleanRepo = String(repo || '').trim();
  const cleanBase = String(baseBranch || 'main').trim() || 'main';
  const cleanBranch = sanitizeGitBranchName(branchName);
  const cleanTitle = String(title || '').trim();

  if (!cleanToken) {
    throw createApiError(401, 'Missing GITHUB_TOKEN. Set GITHUB_TOKEN or pass --github-token.');
  }
  if (!cleanOwner || !cleanRepo) {
    throw createApiError(422, 'Provide a valid target repository in "owner/repo" format.');
  }
  if (!cleanBranch) {
    throw createApiError(422, 'Provide a valid feature branch name.');
  }
  if (cleanBranch === cleanBase) {
    throw createApiError(422, `Feature branch "${cleanBranch}" cannot match base branch "${cleanBase}".`);
  }
  if (!cleanTitle) {
    throw createApiError(422, 'Provide a pull request title.');
  }
  if (!Array.isArray(files) || files.length === 0) {
    throw createApiError(422, 'No files provided to commit in pull request.');
  }

  const fullName = `${cleanOwner}/${cleanRepo}`;
  const repoApiBase = `${apiBaseUrl.replace(/\/+$/, '')}/repos/${encodeURIComponent(cleanOwner)}/${encodeURIComponent(cleanRepo)}`;
  const headers = buildHeaders(cleanToken);
  const jsonHeaders = { ...headers, 'Content-Type': 'application/json' };

  // 1. Read base branch ref
  const refRes = await fetchImpl(`${repoApiBase}/git/ref/heads/${encodeBranchPath(cleanBase)}`, {
    headers,
  });
  const refBody = await refRes.json().catch(() => ({}));
  if (!refRes.ok || !refBody?.object?.sha) {
    throw createApiError(
      refRes.status || 500,
      `Failed to read base branch "${cleanBase}" on ${fullName}: ${refBody?.message || `HTTP ${refRes.status}`}`
    );
  }
  const baseCommitSha = refBody.object.sha;

  // 2. Read base commit tree
  const baseCommitRes = await fetchImpl(`${repoApiBase}/git/commits/${baseCommitSha}`, {
    headers,
  });
  const baseCommitBody = await baseCommitRes.json().catch(() => ({}));
  if (!baseCommitRes.ok || !baseCommitBody?.tree?.sha) {
    throw createApiError(
      baseCommitRes.status || 500,
      `Failed to read base commit tree: ${baseCommitBody?.message || `HTTP ${baseCommitRes.status}`}`
    );
  }
  const baseTreeSha = baseCommitBody.tree.sha;

  // 3. Create Git tree
  const treeRes = await fetchImpl(`${repoApiBase}/git/trees`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      base_tree: baseTreeSha,
      tree: files.map((file) => ({
        path: String(file.path).replace(/^\/+/, ''),
        mode: '100644',
        type: 'blob',
        content: String(file.content),
      })),
    }),
  });
  const treeBody = await treeRes.json().catch(() => ({}));
  if (!treeRes.ok || !treeBody?.sha) {
    throw createApiError(
      treeRes.status || 500,
      `Failed to create git tree: ${treeBody?.message || `HTTP ${treeRes.status}`}`
    );
  }

  // 4. Create atomic commit
  const commitRes = await fetchImpl(`${repoApiBase}/git/commits`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      message: commitMessage?.trim() || `feat: ${cleanTitle}`,
      tree: treeBody.sha,
      parents: [baseCommitSha],
    }),
  });
  const commitBody = await commitRes.json().catch(() => ({}));
  if (!commitRes.ok || !commitBody?.sha) {
    throw createApiError(
      commitRes.status || 500,
      `Failed to create commit: ${commitBody?.message || `HTTP ${commitRes.status}`}`
    );
  }
  const commitSha = commitBody.sha;

  // 5. Create feature branch ref
  const createRefRes = await fetchImpl(`${repoApiBase}/git/refs`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      ref: `refs/heads/${cleanBranch}`,
      sha: commitSha,
    }),
  });
  const createRefBody = await createRefRes.json().catch(() => ({}));
  if (!createRefRes.ok) {
    throw createApiError(
      createRefRes.status || 500,
      `Failed to create branch "${cleanBranch}": ${createRefBody?.message || `HTTP ${createRefRes.status}`}`
    );
  }

  // 6. Open Pull Request
  const prRes = await fetchImpl(`${repoApiBase}/pulls`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      title: cleanTitle,
      head: cleanBranch,
      base: cleanBase,
      body:
        body?.trim() ||
        `Created via RepoStitch with ${files.length} token-verified files on branch \`${cleanBranch}\`.`,
    }),
  });
  const prBody = await prRes.json().catch(() => ({}));
  if (!prRes.ok || !prBody?.html_url || !prBody?.number) {
    throw createApiError(
      prRes.status || 500,
      `Failed to open pull request: ${prBody?.message || `HTTP ${prRes.status}`}`
    );
  }

  return {
    prUrl: prBody.html_url,
    prNumber: prBody.number,
    branchName: cleanBranch,
    baseBranch: cleanBase,
    commitSha,
    fullName,
    fileCount: files.length,
  };
}
