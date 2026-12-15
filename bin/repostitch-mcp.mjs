#!/usr/bin/env node
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  apiRequest,
  extractZipBuffer,
  resolveContainedOutDir,
  validateApiUrl,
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
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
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
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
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
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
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
        dryRun: {
          type: 'boolean',
          description: 'When true, preview the project creation without mutating remote state.',
        },
        confirm: {
          type: 'string',
          description: 'Optional confirmation token returned by a prior dryRun preview.',
        },
        allowOverwrite: {
          type: 'boolean',
          description: 'Optional flag for consistency across mutating tools (defaults to false).',
        },
        apiUrl: { type: 'string', description: 'Optional RepoStitch API base URL override.' },
        token: { type: 'string', description: 'Optional Bearer token override.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'repostitch_stitch',
    description: 'Create a project, trigger a stitch build, and optionally export the resulting archive to disk.',
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true,
    },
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
        dryRun: {
          type: 'boolean',
          description: 'When true, preview the stitch and resolved output path without mutating remote or local state.',
        },
        confirm: {
          type: 'string',
          description: 'Optional confirmation token returned by a prior dryRun preview.',
        },
        allowOverwrite: {
          type: 'boolean',
          description: 'When true, allow overwriting existing files in outDir (defaults to false).',
        },
        apiUrl: { type: 'string', description: 'Optional RepoStitch API base URL override.' },
        token: { type: 'string', description: 'Optional Bearer token override.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'repostitch_export',
    description: 'Export a RepoStitch build (or trigger a build for a project) and extract its archive to disk.',
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true,
    },
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Project ID to build and export when buildId is omitted.' },
        buildId: { type: 'string', description: 'Existing build ID to export.' },
        outDir: { type: 'string', description: 'Target output directory (defaults to "./repostitch-out").' },
        dryRun: {
          type: 'boolean',
          description: 'When true, preview the export and resolved output path without mutating remote or local state.',
        },
        confirm: {
          type: 'string',
          description: 'Optional confirmation token returned by a prior dryRun preview.',
        },
        allowOverwrite: {
          type: 'boolean',
          description: 'When true, allow overwriting existing files in outDir (defaults to false).',
        },
        apiUrl: { type: 'string', description: 'Optional RepoStitch API base URL override.' },
        token: { type: 'string', description: 'Optional Bearer token override.' },
      },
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
  const configuredApiUrl =
    defaults.apiUrl ||
    process.env.REPOSTITCH_API_URL ||
    config.api_url ||
    'http://127.0.0.1:8787';
  const configuredParsed = validateApiUrl(configuredApiUrl, {
    allowedOrigins: defaults.allowedOrigins,
  });

  const requestedApiUrl =
    typeof args.apiUrl === 'string' && args.apiUrl.trim() ? args.apiUrl.trim() : undefined;
  const apiUrl = requestedApiUrl || configuredApiUrl;
  const targetParsed = validateApiUrl(apiUrl, {
    allowedOrigins: defaults.allowedOrigins,
  });

  const hasExplicitToken = typeof args.token === 'string' && args.token.length > 0;
  const sameOrigin = targetParsed.origin === configuredParsed.origin;

  if (!sameOrigin && !hasExplicitToken) {
    throw new Error(
      `Origin mismatch: apiUrl origin "${targetParsed.origin}" does not match configured API origin "${configuredParsed.origin}". Refusing to attach stored Bearer token.`
    );
  }

  const storedToken = defaults.token ?? process.env.REPOSTITCH_TOKEN ?? config.token ?? '';
  const token = hasExplicitToken ? args.token : sameOrigin ? storedToken : '';
  return { apiUrl, apiOrigin: targetParsed.origin, token, config };
}

function countExistingFiles(dirPath) {
  let stat;
  try {
    stat = fs.lstatSync(dirPath);
  } catch (err) {
    if (err && err.code === 'ENOENT') return 0;
    throw err;
  }
  if (!stat.isDirectory() || stat.isSymbolicLink()) return 0;

  let count = 0;
  const stack = [dirPath];
  while (stack.length > 0) {
    const current = stack.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        stack.push(path.join(current, entry.name));
      } else if (entry.isFile()) {
        count += 1;
      }
    }
  }
  return count;
}

function buildConfirmationToken(toolName, payload) {
  const digest = createHash('sha256')
    .update(JSON.stringify({ toolName, ...payload }))
    .digest('hex')
    .slice(0, 16);
  return `confirm-${digest}`;
}

function verifyConfirmationToken(toolName, providedConfirm, expectedToken, defaults = {}) {
  const requireConfirm =
    defaults.requireConfirm === true || process.env.REPOSTITCH_REQUIRE_CONFIRM === 'true';
  if (typeof providedConfirm === 'string' && providedConfirm.length > 0) {
    if (providedConfirm !== expectedToken) {
      throw new Error(
        `Invalid confirmation token for ${toolName}. Run with dryRun: true to obtain a matching confirmation token.`
      );
    }
    return;
  }
  if (requireConfirm) {
    throw new Error(
      `Confirmation required for ${toolName}. Run with dryRun: true first and pass the returned confirmationToken as "confirm".`
    );
  }
}

async function executeRepostitchTool(name, args, hooks = {}) {
  const { signal, emitProgress, requestFn = apiRequest, extractZipFn = extractZipBuffer, defaults = {} } = hooks;
  const { apiUrl, apiOrigin, token, config } = resolveConnection(args, defaults);
  const workspaceRoot =
    defaults.workspaceRoot || process.env.REPOSTITCH_WORKSPACE_ROOT || process.cwd();
  const extractOpts = {
    workspaceRoot,
    allowOverwrite: Boolean(args.allowOverwrite),
    maxFiles: defaults.maxArchiveFiles,
    maxBytes: defaults.maxArchiveBytes,
  };

  throwIfAborted(signal);
  const reqOpts = (extra = {}) => ({
    ...extra,
    signal,
    fetchImpl: defaults.fetchImpl,
    timeoutMs: defaults.timeoutMs,
    maxRetries: defaults.maxRetries,
    allowedOrigins: defaults.allowedOrigins,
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
      const projectSpec = {
        name: args.name || 'MCP Stitch',
        repos: Array.isArray(args.repos) ? args.repos : [],
        preset: args.preset || config.default_preset || 'framer',
        description: args.description || '',
      };
      const confirmationToken = buildConfirmationToken(name, {
        apiOrigin,
        project: projectSpec,
      });

      if (args.dryRun === true) {
        return {
          dryRun: true,
          tool: name,
          apiUrl,
          action: 'create_project',
          project: projectSpec,
          confirmationToken,
        };
      }

      verifyConfirmationToken(name, args.confirm, confirmationToken, defaults);

      emitProgress?.(0, 1, 'Creating RepoStitch project');
      const res = await requestFn(
        apiUrl,
        token,
        '/api/v1/projects',
        reqOpts({
          method: 'POST',
          body: projectSpec,
        })
      );
      throwIfAborted(signal);
      emitProgress?.(1, 1, 'Created RepoStitch project');
      return res;
    }

    case 'repostitch_stitch': {
      const projectSpec = {
        name: args.name || 'MCP Stitch',
        repos: Array.isArray(args.repos) && args.repos.length > 0 ? args.repos : ['shadcn/ui', 'open-webui'],
        preset: args.preset || config.default_preset || 'framer',
        description: args.description || '',
      };
      const containedOut = args.outDir
        ? resolveContainedOutDir(args.outDir, { workspaceRoot })
        : null;
      const resolvedOutDir = containedOut ? containedOut.outDir : null;
      const confirmationToken = buildConfirmationToken(name, {
        apiOrigin,
        project: projectSpec,
        outDir: resolvedOutDir,
        allowOverwrite: Boolean(args.allowOverwrite),
      });

      if (args.dryRun === true) {
        const conflictCount = resolvedOutDir ? countExistingFiles(resolvedOutDir) : 0;
        return {
          dryRun: true,
          tool: name,
          apiUrl,
          action: resolvedOutDir ? 'create_stitch_and_export' : 'create_and_stitch',
          project: projectSpec,
          outDir: resolvedOutDir,
          allowOverwrite: Boolean(args.allowOverwrite),
          conflictCount,
          confirmationToken,
        };
      }

      verifyConfirmationToken(name, args.confirm, confirmationToken, defaults);

      const totalSteps = args.outDir ? 3 : 2;
      emitProgress?.(0, totalSteps, 'Creating RepoStitch project');
      const created = await requestFn(
        apiUrl,
        token,
        '/api/v1/projects',
        reqOpts({
          method: 'POST',
          body: projectSpec,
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
      let manifest = null;
      if (resolvedOutDir) {
        emitProgress?.(2, totalSteps, 'Downloading and extracting stitch archive');
        const zipBuf = await requestFn(
          apiUrl,
          token,
          `/api/v1/builds/${encodeURIComponent(build.id)}/export`,
          reqOpts({ binary: true })
        );
        throwIfAborted(signal);
        const extracted = await extractZipFn(zipBuf, resolvedOutDir, extractOpts);
        outDir = resolvedOutDir;
        if (extracted && typeof extracted === 'object') {
          manifest = {
            fileCount: extracted.fileCount,
            totalBytes: extracted.totalBytes,
            files: extracted.files,
          };
        }
      }

      emitProgress?.(totalSteps, totalSteps, 'Completed RepoStitch stitch');
      return { project: created.data, build, outDir, manifest };
    }

    case 'repostitch_export': {
      let buildId = args.buildId;
      if (!buildId && !args.projectId) {
        throw new Error('Provide either "projectId" or "buildId".');
      }

      const rawOutDir = args.outDir || config.output_dir || './repostitch-out';
      const { outDir: resolvedOutDir } = resolveContainedOutDir(rawOutDir, { workspaceRoot });
      const confirmationToken = buildConfirmationToken(name, {
        apiOrigin,
        projectId: args.projectId ?? null,
        buildId: buildId ?? null,
        outDir: resolvedOutDir,
        allowOverwrite: Boolean(args.allowOverwrite),
      });

      if (args.dryRun === true) {
        const conflictCount = countExistingFiles(resolvedOutDir);
        return {
          dryRun: true,
          tool: name,
          apiUrl,
          action: buildId ? 'export_build' : 'trigger_build_and_export',
          projectId: args.projectId ?? null,
          buildId: buildId ?? null,
          outDir: resolvedOutDir,
          allowOverwrite: Boolean(args.allowOverwrite),
          conflictCount,
          confirmationToken,
        };
      }

      verifyConfirmationToken(name, args.confirm, confirmationToken, defaults);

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
      const zipBuf = await requestFn(
        apiUrl,
        token,
        `/api/v1/builds/${encodeURIComponent(buildId)}/export`,
        reqOpts({ binary: true })
      );
      throwIfAborted(signal);
      const extracted = await extractZipFn(zipBuf, resolvedOutDir, extractOpts);
      const manifest =
        extracted && typeof extracted === 'object'
          ? {
              fileCount: extracted.fileCount,
              totalBytes: extracted.totalBytes,
              files: extracted.files,
            }
          : null;
      emitProgress?.(2, 2, 'Export complete');
      return { buildId, outDir: resolvedOutDir, manifest };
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
