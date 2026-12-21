#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { auditProjectFilesForTokens } from '../shared/tokenAudit.mjs';
import {
  apiRequest,
  createPullRequestFromBuild,
  extractZipBuffer,
  unpackZipFiles,
} from './repostitch.mjs';

export const MCP_PROTOCOL_VERSION = '2025-03-26';
const SERVER_INFO = {
  name: 'repostitch-mcp',
  version: '1.0.0',
};

const CONFIG_PATH = path.join(os.homedir(), '.config', 'repostitch', 'config.json');

function readCliConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    }
  } catch {
    // ignore malformed config
  }
  return {};
}

export const REPOSTITCH_MCP_TOOLS = [
  {
    name: 'repostitch_whoami',
    description: 'Return the authenticated RepoStitch user or API token identity.',
    inputSchema: {
      type: 'object',
      properties: {
        apiUrl: { type: 'string', description: 'Optional RepoStitch API base URL override.' },
        token: { type: 'string', description: 'Optional Bearer token override.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'repostitch_projects_list',
    description: 'List RepoStitch workspace projects from the configured RepoStitch API.',
    inputSchema: {
      type: 'object',
      properties: {
        apiUrl: { type: 'string', description: 'Optional RepoStitch API base URL override.' },
        token: { type: 'string', description: 'Optional Bearer token override.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'repostitch_projects_create',
    description: 'Create a new RepoStitch project from one or more repository slugs and a design preset.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Project name (defaults to "MCP Stitch").' },
        repos: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of GitHub repository slugs to include.',
        },
        preset: { type: 'string', description: 'Design preset identifier (defaults to "framer").' },
        description: { type: 'string', description: 'Optional project brief or prompt.' },
        apiUrl: { type: 'string', description: 'Optional RepoStitch API base URL override.' },
        token: { type: 'string', description: 'Optional Bearer token override.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'repostitch_stitch',
    description: 'Create a project, trigger a stitch build, and optionally export the resulting archive to disk.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Project name (defaults to "MCP Stitch").' },
        repos: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of repository slugs to stitch together.',
        },
        preset: { type: 'string', description: 'Design preset identifier (defaults to "framer").' },
        description: { type: 'string', description: 'Optional project brief or prompt.' },
        outDir: { type: 'string', description: 'Optional local output directory for extracted stitch archive.' },
        apiUrl: { type: 'string', description: 'Optional RepoStitch API base URL override.' },
        token: { type: 'string', description: 'Optional Bearer token override.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'repostitch_export',
    description: 'Export a RepoStitch build (or trigger a build for a project) and extract its archive to disk.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Project ID to build and export when buildId is omitted.' },
        buildId: { type: 'string', description: 'Existing build ID to export.' },
        outDir: { type: 'string', description: 'Target output directory (defaults to "./repostitch-out").' },
        apiUrl: { type: 'string', description: 'Optional RepoStitch API base URL override.' },
        token: { type: 'string', description: 'Optional Bearer token override.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'stitch_project',
    description:
      'Stitch an existing RepoStitch project by projectId (or create and stitch a new project) using canonical @superhypersource/tokens.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Existing project ID to stitch.' },
        name: { type: 'string', description: 'Project name when creating a new project.' },
        repos: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of GitHub repository slugs to stitch.',
        },
        preset: { type: 'string', description: 'Design preset identifier (defaults to "framer").' },
        description: { type: 'string', description: 'Optional project brief or prompt.' },
        outDir: { type: 'string', description: 'Optional output directory to extract exported build files.' },
        apiUrl: { type: 'string', description: 'Optional RepoStitch API base URL override.' },
        token: { type: 'string', description: 'Optional Bearer token override.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'export_build',
    description:
      'Export a RepoStitch build archive, run @superhypersource/tokens compliance verification, and optionally extract files to disk.',
    inputSchema: {
      type: 'object',
      properties: {
        buildId: { type: 'string', description: 'Build ID to export.' },
        projectId: { type: 'string', description: 'Project ID to stitch and export when buildId is omitted.' },
        outDir: { type: 'string', description: 'Optional output directory to extract files to.' },
        apiUrl: { type: 'string', description: 'Optional RepoStitch API base URL override.' },
        token: { type: 'string', description: 'Optional Bearer token override.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'create_pull_request',
    description:
      'Export a RepoStitch build, verify @superhypersource/tokens compliance (failing fast on violations), and open a GitHub pull request using GITHUB_TOKEN.',
    inputSchema: {
      type: 'object',
      properties: {
        buildId: { type: 'string', description: 'Build ID to export and open a PR for.' },
        projectId: { type: 'string', description: 'Project ID to stitch and open a PR for when buildId is omitted.' },
        repo: { type: 'string', description: 'Target GitHub repository in "owner/repo" format.' },
        baseBranch: { type: 'string', description: 'Base branch name (defaults to "main").' },
        branchName: { type: 'string', description: 'Feature branch name for the pull request.' },
        title: { type: 'string', description: 'Pull request title.' },
        body: { type: 'string', description: 'Pull request body description.' },
        githubToken: { type: 'string', description: 'Optional GitHub token override (defaults to GITHUB_TOKEN env).' },
        githubApiBaseUrl: { type: 'string', description: 'Optional GitHub API base URL override.' },
        apiUrl: { type: 'string', description: 'Optional RepoStitch API base URL override.' },
        token: { type: 'string', description: 'Optional Bearer token override.' },
      },
      required: ['repo'],
      additionalProperties: false,
    },
  },
];

const TOOL_MAP = new Map(REPOSTITCH_MCP_TOOLS.map((tool) => [tool.name, tool]));

function ok(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function err(id, code, message, data) {
  return {
    jsonrpc: '2.0',
    id,
    error: data === undefined ? { code, message } : { code, message, data },
  };
}

function isValidRequestId(value) {
  return (
    value === null ||
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

function requestKey(id) {
  return JSON.stringify(id);
}

function createAbortError(signal) {
  const reason = signal?.reason;
  const message =
    reason instanceof Error
      ? reason.message
      : typeof reason === 'string' && reason.length > 0
        ? reason
        : 'Request cancelled';
  const abortErr = new Error(message);
  abortErr.name = 'AbortError';
  return abortErr;
}

function throwIfAborted(signal) {
  if (signal?.aborted) {
    throw createAbortError(signal);
  }
}

function validateToolArguments(tool, args) {
  const schema = tool.inputSchema;
  const properties = schema.properties ?? {};
  const required = schema.required ?? [];

  for (const field of required) {
    if (!Object.prototype.hasOwnProperty.call(args, field) || args[field] === undefined) {
      return `Missing required argument "${field}"`;
    }
  }

  for (const [key, value] of Object.entries(args)) {
    const propSchema = properties[key];
    if (!propSchema) {
      if (schema.additionalProperties === false) {
        return `Unexpected argument "${key}"`;
      }
      continue;
    }
    if (value === undefined) continue;
    if (propSchema.type === 'string' && typeof value !== 'string') {
      return `Argument "${key}" must be a string`;
    }
    if (propSchema.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) {
      return `Argument "${key}" must be a number`;
    }
    if (propSchema.type === 'boolean' && typeof value !== 'boolean') {
      return `Argument "${key}" must be a boolean`;
    }
    if (propSchema.type === 'array') {
      if (!Array.isArray(value)) {
        return `Argument "${key}" must be an array`;
      }
      if (propSchema.items?.type === 'string' && value.some((item) => typeof item !== 'string')) {
        return `Argument "${key}" items must be strings`;
      }
    }
  }

  return null;
}

function resolveConnection(args, defaults = {}) {
  const config = defaults.config ?? readCliConfig();
  const apiUrl =
    (typeof args.apiUrl === 'string' && args.apiUrl.trim()) ||
    defaults.apiUrl ||
    process.env.REPOSTITCH_API_URL ||
    config.api_url ||
    'http://127.0.0.1:8787';
  const token =
    (typeof args.token === 'string' ? args.token : undefined) ??
    defaults.token ??
    process.env.REPOSTITCH_TOKEN ??
    config.token ??
    '';
  return { apiUrl, token, config };
}

async function executeRepostitchTool(name, args, hooks = {}) {
  const { signal, emitProgress, requestFn = apiRequest, extractZipFn = extractZipBuffer, defaults = {} } = hooks;
  const { apiUrl, token, config } = resolveConnection(args, defaults);

  throwIfAborted(signal);
  const reqOpts = (extra = {}) => ({
    ...extra,
    signal,
    fetchImpl: defaults.fetchImpl,
    timeoutMs: defaults.timeoutMs,
    maxRetries: defaults.maxRetries,
  });

  switch (name) {
    case 'repostitch_whoami': {
      emitProgress?.(0, 1, 'Querying RepoStitch auth identity');
      const data = await requestFn(apiUrl, token, '/api/v1/auth/me', reqOpts());
      throwIfAborted(signal);
      emitProgress?.(1, 1, 'Retrieved RepoStitch auth identity');
      return data;
    }

    case 'repostitch_projects_list': {
      emitProgress?.(0, 1, 'Listing RepoStitch projects');
      const res = await requestFn(apiUrl, token, '/api/v1/projects', reqOpts());
      throwIfAborted(signal);
      emitProgress?.(1, 1, 'Listed RepoStitch projects');
      return res;
    }

    case 'repostitch_projects_create': {
      emitProgress?.(0, 1, 'Creating RepoStitch project');
      const res = await requestFn(
        apiUrl,
        token,
        '/api/v1/projects',
        reqOpts({
          method: 'POST',
          body: {
            name: args.name || 'MCP Stitch',
            repos: Array.isArray(args.repos) ? args.repos : [],
            preset: args.preset || config.default_preset || 'framer',
            description: args.description || '',
          },
        })
      );
      throwIfAborted(signal);
      emitProgress?.(1, 1, 'Created RepoStitch project');
      return res;
    }

    case 'repostitch_stitch': {
      const totalSteps = args.outDir ? 3 : 2;
      emitProgress?.(0, totalSteps, 'Creating RepoStitch project');
      const created = await requestFn(
        apiUrl,
        token,
        '/api/v1/projects',
        reqOpts({
          method: 'POST',
          body: {
            name: args.name || 'MCP Stitch',
            repos: Array.isArray(args.repos) && args.repos.length > 0 ? args.repos : ['shadcn/ui', 'open-webui'],
            preset: args.preset || config.default_preset || 'framer',
            description: args.description || '',
          },
        })
      );
      throwIfAborted(signal);

      emitProgress?.(1, totalSteps, 'Running RepoStitch build');
      const build = await requestFn(
        apiUrl,
        token,
        `/api/v1/projects/${encodeURIComponent(created.data.id)}/stitch`,
        reqOpts({
          method: 'POST',
          body: {
            repos: created.data.repoSlugs,
            preset: created.data.presetId,
          },
        })
      );
      throwIfAborted(signal);

      let outDir = null;
      if (args.outDir) {
        emitProgress?.(2, totalSteps, 'Downloading and extracting stitch archive');
        const zipBuf = await requestFn(
          apiUrl,
          token,
          `/api/v1/builds/${encodeURIComponent(build.id)}/export`,
          reqOpts({ binary: true })
        );
        throwIfAborted(signal);
        await extractZipFn(zipBuf, args.outDir);
        outDir = args.outDir;
      }

      emitProgress?.(totalSteps, totalSteps, 'Completed RepoStitch stitch');
      return { project: created.data, build, outDir };
    }

    case 'repostitch_export': {
      let buildId = args.buildId;
      if (!buildId && !args.projectId) {
        throw new Error('Provide either "projectId" or "buildId".');
      }

      emitProgress?.(0, 2, buildId ? 'Fetching build archive' : 'Triggering project stitch build');
      if (!buildId && args.projectId) {
        const build = await requestFn(
          apiUrl,
          token,
          `/api/v1/projects/${encodeURIComponent(args.projectId)}/stitch`,
          reqOpts({ method: 'POST', body: {} })
        );
        throwIfAborted(signal);
        buildId = build.id;
      }

      emitProgress?.(1, 2, 'Downloading and extracting export archive');
      const outDir = args.outDir || config.output_dir || './repostitch-out';
      const zipBuf = await requestFn(
        apiUrl,
        token,
        `/api/v1/builds/${encodeURIComponent(buildId)}/export`,
        reqOpts({ binary: true })
      );
      throwIfAborted(signal);
      await extractZipFn(zipBuf, outDir);
      emitProgress?.(2, 2, 'Export complete');
      return { buildId, outDir };
    }

    case 'stitch_project': {
      const totalSteps = args.outDir ? 3 : 2;
      let project = null;
      let projectId = args.projectId;

      if (!projectId) {
        emitProgress?.(0, totalSteps, 'Creating RepoStitch project');
        const created = await requestFn(
          apiUrl,
          token,
          '/api/v1/projects',
          reqOpts({
            method: 'POST',
            body: {
              name: args.name || 'MCP Stitch',
              repos:
                Array.isArray(args.repos) && args.repos.length > 0
                  ? args.repos
                  : ['shadcn/ui', 'open-webui'],
              preset: args.preset || config.default_preset || 'framer',
              description: args.description || '',
            },
          })
        );
        throwIfAborted(signal);
        project = created.data;
        projectId = project.id;
      }

      emitProgress?.(1, totalSteps, 'Running RepoStitch build');
      const build = await requestFn(
        apiUrl,
        token,
        `/api/v1/projects/${encodeURIComponent(projectId)}/stitch`,
        reqOpts({
          method: 'POST',
          body: {
            ...(Array.isArray(args.repos) && args.repos.length > 0
              ? { repos: args.repos }
              : project?.repoSlugs
                ? { repos: project.repoSlugs }
                : {}),
            ...(args.preset || project?.presetId
              ? { preset: args.preset || project.presetId }
              : {}),
          },
        })
      );
      throwIfAborted(signal);

      let outDir = null;
      if (args.outDir) {
        emitProgress?.(2, totalSteps, 'Downloading and extracting stitch archive');
        const zipBuf = await requestFn(
          apiUrl,
          token,
          `/api/v1/builds/${encodeURIComponent(build.id)}/export`,
          reqOpts({ binary: true })
        );
        throwIfAborted(signal);
        await extractZipFn(zipBuf, args.outDir);
        outDir = args.outDir;
      }

      emitProgress?.(totalSteps, totalSteps, 'Completed stitch_project');
      return { projectId, project, build, outDir };
    }

    case 'export_build': {
      let buildId = args.buildId;
      if (!buildId && !args.projectId) {
        throw new Error('Provide either "buildId" or "projectId".');
      }

      emitProgress?.(0, 2, buildId ? 'Fetching build archive' : 'Triggering project stitch build');
      if (!buildId && args.projectId) {
        const build = await requestFn(
          apiUrl,
          token,
          `/api/v1/projects/${encodeURIComponent(args.projectId)}/stitch`,
          reqOpts({ method: 'POST', body: {} })
        );
        throwIfAborted(signal);
        buildId = build.id;
      }

      emitProgress?.(1, 2, 'Downloading build archive and auditing tokens');
      const zipBuf = await requestFn(
        apiUrl,
        token,
        `/api/v1/builds/${encodeURIComponent(buildId)}/export`,
        reqOpts({ binary: true })
      );
      throwIfAborted(signal);

      const files = await unpackZipFiles(zipBuf);
      const tokenAudit = auditProjectFilesForTokens(files);

      let outDir = null;
      if (args.outDir) {
        await extractZipFn(zipBuf, args.outDir);
        outDir = args.outDir;
      }

      emitProgress?.(2, 2, 'Export complete');
      return {
        buildId,
        outDir,
        fileCount: files.length,
        files: files.map((f) => f.path),
        tokenAudit,
      };
    }

    case 'create_pull_request': {
      emitProgress?.(0, 2, 'Exporting build and running @superhypersource/tokens audit');
      const result = await createPullRequestFromBuild({
        apiUrl,
        token,
        buildId: args.buildId,
        projectId: args.projectId,
        repo: args.repo,
        baseBranch: args.baseBranch || 'main',
        branchName: args.branchName,
        title: args.title,
        body: args.body,
        githubToken: args.githubToken ?? defaults.githubToken ?? process.env.GITHUB_TOKEN ?? '',
        githubApiBaseUrl: args.githubApiBaseUrl ?? defaults.githubApiBaseUrl,
        requestFn,
        fetchImpl: defaults.fetchImpl ?? fetch,
        signal,
      });
      throwIfAborted(signal);
      emitProgress?.(2, 2, `Opened pull request #${result.prNumber}`);
      return result;
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

/**
 * Pure JSON-RPC 2.0 MCP message handler for RepoStitch.
 */
export async function handleMcpMessage(raw, options = {}) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return err(null, -32600, 'Invalid Request');
  }

  const hasId = Object.prototype.hasOwnProperty.call(raw, 'id');
  if (raw.jsonrpc !== '2.0' || typeof raw.method !== 'string') {
    const id = hasId && isValidRequestId(raw.id) ? raw.id : null;
    return err(id, -32600, 'Invalid JSON-RPC 2.0 request');
  }

  if (hasId && !isValidRequestId(raw.id)) {
    return err(null, -32600, 'Invalid JSON-RPC 2.0 request id');
  }

  const params =
    typeof raw.params === 'object' && raw.params !== null && !Array.isArray(raw.params)
      ? raw.params
      : {};

  // Notifications carry no id and expect no reply.
  if (!hasId) {
    if (raw.method === 'notifications/cancelled') {
      options.onCancel?.(params.requestId, params.reason);
    }
    return null;
  }

  const id = raw.id;

  switch (raw.method) {
    case 'initialize':
      return ok(id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: {},
          logging: {},
        },
        serverInfo: SERVER_INFO,
      });

    case 'ping':
      return ok(id, {});

    case 'logging/setLevel':
      return ok(id, {});

    case 'tools/list':
      return ok(id, { tools: REPOSTITCH_MCP_TOOLS });

    case 'tools/call': {
      const toolName = params.name;
      const tool = typeof toolName === 'string' ? TOOL_MAP.get(toolName) : undefined;
      if (!tool) {
        return err(id, -32602, `Unknown tool: ${String(toolName)}`);
      }

      const rawArgs = params.arguments;
      if (
        rawArgs !== undefined &&
        (typeof rawArgs !== 'object' || rawArgs === null || Array.isArray(rawArgs))
      ) {
        return err(id, -32602, `Invalid arguments for ${toolName}: expected an object`);
      }

      const toolArgs = rawArgs ?? {};
      const validationError = validateToolArguments(tool, toolArgs);
      if (validationError) {
        return err(id, -32602, `Invalid arguments for ${toolName}: ${validationError}`);
      }

      const meta =
        typeof params._meta === 'object' && params._meta !== null && !Array.isArray(params._meta)
          ? params._meta
          : undefined;
      const rawToken = meta?.progressToken;
      const progressToken =
        typeof rawToken === 'string' || (typeof rawToken === 'number' && Number.isFinite(rawToken))
          ? rawToken
          : undefined;

      const signal = options.signal;
      const emitProgress = (progress, total, message) => {
        if (progressToken === undefined || signal?.aborted) return;
        options.sendNotification?.({
          jsonrpc: '2.0',
          method: 'notifications/progress',
          params: {
            progressToken,
            progress,
            ...(typeof total === 'number' ? { total } : {}),
            ...(typeof message === 'string' ? { message } : {}),
          },
        });
      };

      try {
        const result = await executeRepostitchTool(toolName, toolArgs, {
          signal,
          emitProgress,
          requestFn: options.requestFn,
          extractZipFn: options.extractZipFn,
          defaults: options.defaults,
        });
        if (signal?.aborted) {
          return null;
        }
        return ok(id, {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          isError: false,
        });
      } catch (e) {
        if (signal?.aborted || (e && e.name === 'AbortError')) {
          return null;
        }
        return ok(id, {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }),
            },
          ],
          isError: true,
        });
      }
    }

    default:
      return err(id, -32601, `Method not found: ${raw.method}`);
  }
}

/**
 * Starts the newline-delimited JSON-RPC 2.0 MCP stdio server for RepoStitch.
 * Diagnostics must go to stderr so stdout carries strictly valid JSON-RPC frames.
 */
export function startMcpStdioServer(options = {}) {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const rl = createInterface({ input, crlfDelay: Infinity });
  const activeRequests = new Map();
  let requestQueue = Promise.resolve();

  const writeFrame = (frame) => {
    output.write(`${JSON.stringify(frame)}\n`);
  };

  const handleCancel = (targetId, reason) => {
    if (targetId === undefined) return;
    const key = requestKey(targetId);
    const controller = activeRequests.get(key);
    if (controller) {
      controller.abort(typeof reason === 'string' ? reason : 'Request cancelled');
      activeRequests.delete(key);
    }
  };

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      requestQueue = requestQueue.then(() => {
        writeFrame(err(null, -32700, 'Parse error'));
      });
      return;
    }

    // Handle notifications/cancelled immediately without waiting for in-flight tool calls.
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed) &&
      parsed.jsonrpc === '2.0' &&
      !Object.prototype.hasOwnProperty.call(parsed, 'id') &&
      parsed.method === 'notifications/cancelled'
    ) {
      const cancelParams =
        typeof parsed.params === 'object' && parsed.params !== null ? parsed.params : {};
      handleCancel(cancelParams.requestId, cancelParams.reason);
      return;
    }

    const hasId =
      typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed) &&
      Object.prototype.hasOwnProperty.call(parsed, 'id') &&
      isValidRequestId(parsed.id);

    const key = hasId ? requestKey(parsed.id) : null;
    const controller = key !== null ? new AbortController() : null;
    if (key !== null && controller !== null) {
      activeRequests.set(key, controller);
    }

    requestQueue = requestQueue.then(async () => {
      try {
        if (controller?.signal.aborted) {
          return;
        }
        const reply = await handleMcpMessage(parsed, {
          ...options,
          signal: controller?.signal,
          sendNotification: writeFrame,
          onCancel: handleCancel,
        });
        if (reply !== null && !controller?.signal.aborted) {
          writeFrame(reply);
        }
      } catch (e) {
        if (!controller?.signal.aborted) {
          const message = e instanceof Error ? e.message : String(e);
          writeFrame(err(hasId ? parsed.id : null, -32603, message));
        }
      } finally {
        if (key !== null) {
          activeRequests.delete(key);
        }
      }
    });
  });

  return new Promise((resolveDone) => {
    rl.once('close', () => {
      void requestQueue.finally(() => {
        for (const controller of activeRequests.values()) {
          controller.abort('Transport closed');
        }
        activeRequests.clear();
        resolveDone();
      });
    });
  });
}

function isMainModule() {
  if (!process.argv[1]) return false;
  const currentFile = fileURLToPath(import.meta.url);
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(currentFile);
  } catch {
    return path.resolve(process.argv[1]) === currentFile;
  }
}

if (isMainModule()) {
  void startMcpStdioServer();
}
