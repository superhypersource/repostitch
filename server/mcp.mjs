#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { RepoStitchDb, slugify, uid } from './db.mjs';
import {
  DEFAULT_STITCH_LIMITS,
  StitchEngineError,
  analyzeRepositories,
  createZipBuffer,
  extractZipBufferSafe,
  stitchRepositories,
} from './stitchEngine.mjs';

export const MCP_PROTOCOL_VERSION = '2025-03-26';
export const MCP_SERVER_INFO = {
  name: 'repostitch',
  version: '1.0.0',
};

const VALID_PRESETS = ['framer', 'webflow', 'obsidian', 'minimal', 'linear'];

export const REPOSTITCH_MCP_TOOLS = [
  {
    name: 'repostitch_list_projects',
    description: 'List RepoStitch projects from the local store or configured backend API.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'repostitch_create_project',
    description: 'Create a new RepoStitch project with target GitHub repositories and design preset.',
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          minLength: 1,
          description: 'Human-readable project name.',
        },
        repos: {
          type: 'array',
          items: { type: 'string', minLength: 1 },
          maxItems: DEFAULT_STITCH_LIMITS.maxRepos,
          description: 'GitHub repository slugs, aliases, or URLs.',
        },
        preset: {
          type: 'string',
          enum: VALID_PRESETS,
          description: 'Design preset identifier (default: framer).',
        },
        description: {
          type: 'string',
          description: 'Optional project description.',
        },
      },
      required: ['name'],
      additionalProperties: false,
    },
  },
  {
    name: 'repostitch_analyze_repos',
    description:
      'Resolve GitHub repository slugs/aliases, fetch metadata and trees, detect polyglot stacks, and return Possibility Engine recommendations.',
    inputSchema: {
      type: 'object',
      properties: {
        repos: {
          type: 'array',
          items: { type: 'string', minLength: 1 },
          minItems: 1,
          maxItems: DEFAULT_STITCH_LIMITS.maxRepos,
          description: 'One or more GitHub repository slugs, aliases, or URLs.',
        },
        branch: {
          type: 'string',
          minLength: 1,
          description: 'Optional branch override.',
        },
        maxFilesPerRepo: {
          type: 'integer',
          minimum: 1,
          maximum: 30,
          description: 'Optional cap on fetched files per repository.',
        },
      },
      required: ['repos'],
      additionalProperties: false,
    },
  },
  {
    name: 'repostitch_stitch',
    description:
      'Fetch real repository trees and source files, analyze stacks, generate container configs (Dockerfile, nginx.conf, docker-compose.yml, .devcontainer), and assemble a stitched project bundle.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: {
          type: 'string',
          minLength: 1,
          description: 'Optional existing project ID or slug to stitch.',
        },
        name: {
          type: 'string',
          minLength: 1,
          description: 'Optional project name when stitching directly without an existing projectId.',
        },
        repos: {
          type: 'array',
          items: { type: 'string', minLength: 1 },
          minItems: 1,
          maxItems: DEFAULT_STITCH_LIMITS.maxRepos,
          description: 'GitHub repository slugs, aliases, or URLs to stitch.',
        },
        preset: {
          type: 'string',
          enum: VALID_PRESETS,
          description: 'Design preset identifier (default: framer).',
        },
        description: {
          type: 'string',
          description: 'Optional project description.',
        },
        outDir: {
          type: 'string',
          minLength: 1,
          description: 'Optional local output directory to safely extract the stitched bundle into.',
        },
        maxFilesPerRepo: {
          type: 'integer',
          minimum: 1,
          maximum: 30,
          description: 'Optional cap on fetched files per repository.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'repostitch_export_build',
    description:
      'Export a stitched build archive by buildId (or latest build for projectId), safely extracting to outDir and/or returning archive metadata.',
    inputSchema: {
      type: 'object',
      properties: {
        buildId: {
          type: 'string',
          minLength: 1,
          description: 'Build ID to export.',
        },
        projectId: {
          type: 'string',
          minLength: 1,
          description: 'Project ID or slug to export (uses latest ready build).',
        },
        outDir: {
          type: 'string',
          minLength: 1,
          description: 'Optional local output directory to safely extract the ZIP archive into.',
        },
        includeBase64: {
          type: 'boolean',
          description: 'When true, include base64-encoded ZIP bytes in the response.',
        },
      },
      additionalProperties: false,
    },
  },
];

const TOOL_BY_NAME = new Map(REPOSTITCH_MCP_TOOLS.map((tool) => [tool.name, tool]));

function okResponse(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function errorResponse(id, code, message, data) {
  return {
    jsonrpc: '2.0',
    id,
    error: data === undefined ? { code, message } : { code, message, data },
  };
}

function isValidRequestId(value) {
  return typeof value === 'string' || (typeof value === 'number' && Number.isInteger(value));
}

/**
 * Strict JSON Schema validator supporting object/array/string/integer/number/boolean,
 * required, properties, additionalProperties: false, enum, minLength, minItems, maxItems, minimum, maximum.
 */
export function validateSchemaValue(schema, value, pathLabel = 'arguments') {
  if (!schema || typeof schema !== 'object') return { valid: true };

  if (schema.type === 'object') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return { valid: false, message: `${pathLabel} must be an object` };
    }
    const props = schema.properties || {};
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (!Object.prototype.hasOwnProperty.call(value, reqKey) || value[reqKey] === undefined) {
          return { valid: false, message: `${pathLabel}.${reqKey} is required` };
        }
      }
    }
    for (const [key, propValue] of Object.entries(value)) {
      if (propValue === undefined) continue;
      if (!Object.prototype.hasOwnProperty.call(props, key)) {
        if (schema.additionalProperties === false) {
          return { valid: false, message: `${pathLabel}.${key} is not an allowed property` };
        }
        continue;
      }
      const check = validateSchemaValue(props[key], propValue, `${pathLabel}.${key}`);
      if (!check.valid) return check;
    }
    return { valid: true };
  }

  if (schema.type === 'array') {
    if (!Array.isArray(value)) {
      return { valid: false, message: `${pathLabel} must be an array` };
    }
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
      return { valid: false, message: `${pathLabel} must contain at least ${schema.minItems} item(s)` };
    }
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
      return { valid: false, message: `${pathLabel} must contain at most ${schema.maxItems} item(s)` };
    }
    if (schema.items) {
      for (let i = 0; i < value.length; i += 1) {
        const check = validateSchemaValue(schema.items, value[i], `${pathLabel}[${i}]`);
        if (!check.valid) return check;
      }
    }
    return { valid: true };
  }

  if (schema.type === 'string') {
    if (typeof value !== 'string') {
      return { valid: false, message: `${pathLabel} must be a string` };
    }
    if (typeof schema.minLength === 'number' && value.trim().length < schema.minLength) {
      return { valid: false, message: `${pathLabel} must be a non-empty string` };
    }
    if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
      return {
        valid: false,
        message: `${pathLabel} must be one of: ${schema.enum.join(', ')}`,
      };
    }
    return { valid: true };
  }

  if (schema.type === 'integer' || schema.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return { valid: false, message: `${pathLabel} must be a number` };
    }
    if (schema.type === 'integer' && !Number.isInteger(value)) {
      return { valid: false, message: `${pathLabel} must be an integer` };
    }
    if (typeof schema.minimum === 'number' && value < schema.minimum) {
      return { valid: false, message: `${pathLabel} must be >= ${schema.minimum}` };
    }
    if (typeof schema.maximum === 'number' && value > schema.maximum) {
      return { valid: false, message: `${pathLabel} must be <= ${schema.maximum}` };
    }
    return { valid: true };
  }

  if (schema.type === 'boolean') {
    if (typeof value !== 'boolean') {
      return { valid: false, message: `${pathLabel} must be a boolean` };
    }
    return { valid: true };
  }

  return { valid: true };
}

export function validateToolArguments(toolName, args) {
  const tool = TOOL_BY_NAME.get(toolName);
  if (!tool) {
    return { valid: false, message: `Unknown tool: ${String(toolName)}` };
  }
  return validateSchemaValue(tool.inputSchema, args, 'arguments');
}

async function backendRequest(ctx, reqPath, options = {}) {
  const fetchImpl = ctx.fetchImpl ?? globalThis.fetch;
  const headers = { ...(options.headers || {}) };
  if (ctx.apiToken) {
    headers.Authorization = `Bearer ${ctx.apiToken}`;
  }
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const url = `${ctx.apiUrl.replace(/\/+$/, '')}${reqPath}`;
  const res = await fetchImpl(url, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    const msg = payload?.error?.message || `Backend HTTP ${res.status}`;
    const code = payload?.error?.code || 'backend_error';
    throw new StitchEngineError(code, msg, { status: res.status });
  }
  if (options.binary) {
    return Buffer.from(await res.arrayBuffer());
  }
  return res.json();
}

export function createMcpContext(options = {}) {
  const mode =
    options.mode ||
    (options.apiUrl || process.env.REPOSTITCH_API_URL ? 'backend' : 'local');
  const db =
    options.db ||
    (mode === 'local'
      ? new RepoStitchDb({
          inMemory: Boolean(options.inMemory),
          filePath: options.dataFile || process.env.REPOSTITCH_DATA_FILE,
        })
      : null);

  return {
    mode,
    db,
    apiUrl: options.apiUrl || process.env.REPOSTITCH_API_URL || '',
    apiToken: options.apiToken || process.env.REPOSTITCH_TOKEN || '',
    fetchImpl: options.fetchImpl,
    githubToken: options.githubToken,
    stitchOptions: options.stitchOptions || {},
    cwd: options.cwd || process.cwd(),
  };
}

async function executeMcpTool(name, args, ctx) {
  const stitchOpts = {
    ...ctx.stitchOptions,
    ...(ctx.fetchImpl ? { fetchImpl: ctx.fetchImpl } : {}),
    ...(ctx.githubToken !== undefined ? { githubToken: ctx.githubToken } : {}),
    ...(args.maxFilesPerRepo ? { maxFilesPerRepo: args.maxFilesPerRepo } : {}),
    ...(args.branch ? { branch: args.branch } : {}),
  };

  if (name === 'repostitch_list_projects') {
    if (ctx.mode === 'backend') {
      const res = await backendRequest(ctx, '/api/v1/projects');
      return { ok: true, mode: 'backend', projects: res.data || [] };
    }
    return {
      ok: true,
      mode: 'local',
      projects: ctx.db.data.projects,
    };
  }

  if (name === 'repostitch_create_project') {
    const repos = Array.isArray(args.repos) ? args.repos.map((r) => r.trim()).filter(Boolean) : [];
    const preset = args.preset || 'framer';
    const description = args.description || '';

    if (ctx.mode === 'backend') {
      const res = await backendRequest(ctx, '/api/v1/projects', {
        method: 'POST',
        body: { name: args.name.trim(), repos, preset, description },
      });
      return { ok: true, mode: 'backend', project: res.data };
    }

    const project = {
      id: uid('proj'),
      name: args.name.trim(),
      slug: slugify(args.name),
      description,
      repos: repos.length,
      repoSlugs: repos,
      presetId: preset,
      status: 'draft',
      hue: Math.floor(Math.random() * 360),
      updatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
    ctx.db.data.projects.unshift(project);
    ctx.db.appendAudit({
      actor: 'mcp',
      action: 'project.created',
      target: project.slug,
      severity: 'info',
    });
    return { ok: true, mode: 'local', project };
  }

  if (name === 'repostitch_analyze_repos') {
    const analysis = await analyzeRepositories(args.repos, stitchOpts);
    return {
      ok: true,
      mode: ctx.mode,
      durationMs: analysis.durationMs,
      repos: analysis.repos,
      possibilities: analysis.possibilities,
    };
  }

  if (name === 'repostitch_stitch') {
    if (!args.projectId && (!Array.isArray(args.repos) || args.repos.length === 0)) {
      throw new StitchEngineError(
        'invalid_params',
        'Provide either "repos" or "projectId" to stitch.',
        { status: 422 }
      );
    }

    if (ctx.mode === 'backend') {
      let projectId = args.projectId;
      let projectData = null;
      if (!projectId) {
        const created = await backendRequest(ctx, '/api/v1/projects', {
          method: 'POST',
          body: {
            name: args.name || 'MCP Stitch',
            repos: args.repos,
            preset: args.preset || 'framer',
            description: args.description || '',
          },
        });
        projectData = created.data;
        projectId = projectData.id;
      }

      const build = await backendRequest(
        ctx,
        `/api/v1/projects/${encodeURIComponent(projectId)}/stitch`,
        {
          method: 'POST',
          body: {
            ...(args.repos ? { repos: args.repos } : {}),
            ...(args.preset ? { preset: args.preset } : {}),
          },
        }
      );

      let extractedTo = null;
      if (args.outDir) {
        const resolvedOut = path.resolve(ctx.cwd, args.outDir);
        const zipBuf = await backendRequest(
          ctx,
          `/api/v1/builds/${encodeURIComponent(build.id)}/export`,
          { binary: true }
        );
        await extractZipBufferSafe(zipBuf, resolvedOut);
        extractedTo = resolvedOut;
      }

      return {
        ok: true,
        mode: 'backend',
        project: projectData,
        build,
        filePaths: build.file_paths || [],
        extractedTo,
      };
    }

    // Local standalone mode
    let project = args.projectId
      ? ctx.db.data.projects.find((p) => p.id === args.projectId || p.slug === args.projectId)
      : null;

    if (args.projectId && !project) {
      throw new StitchEngineError('not_found', `Project "${args.projectId}" not found.`, {
        status: 404,
      });
    }

    const repos =
      Array.isArray(args.repos) && args.repos.length > 0
        ? args.repos
        : project?.repoSlugs || [];
    const preset = args.preset || project?.presetId || 'framer';
    const projectName = args.name || project?.name || 'MCP Stitch';
    const description = args.description ?? project?.description ?? '';

    if (!project) {
      project = {
        id: uid('proj'),
        name: projectName,
        slug: slugify(projectName),
        description,
        repos: repos.length,
        repoSlugs: repos,
        presetId: preset,
        status: 'draft',
        hue: Math.floor(Math.random() * 360),
        updatedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      };
      ctx.db.data.projects.unshift(project);
    }

    const buildId = uid('bld');
    const startedMs = Date.now();
    try {
      const result = await stitchRepositories(
        {
          projectName: project.name,
          projectId: project.id,
          buildId,
          repos,
          preset,
          description,
        },
        stitchOpts
      );

      const build = {
        id: buildId,
        project_id: project.id,
        status: 'ready',
        repos: result.repos.map((r) => r.slug),
        preset,
        duration_ms: result.durationMs,
        file_count: result.files.length,
        file_paths: result.filePaths,
        summary: {
          detectedStacks: result.manifest.detectedStacks,
          possibilities: result.possibilities,
          stats: result.stats,
        },
        files: result.files,
        created_at: new Date().toISOString(),
      };

      ctx.db.data.builds.unshift(build);
      project.status = 'live';
      project.repoSlugs = build.repos;
      project.repos = build.repos.length;
      project.presetId = preset;
      project.updatedAt = new Date().toISOString();
      ctx.db.appendAudit({
        actor: 'mcp',
        action: 'stitch.completed',
        target: project.slug,
        severity: 'info',
      });

      let extractedTo = null;
      if (args.outDir) {
        const resolvedOut = path.resolve(ctx.cwd, args.outDir);
        const zipBuf = await createZipBuffer(result.files);
        await extractZipBufferSafe(zipBuf, resolvedOut);
        extractedTo = resolvedOut;
      }

      const { files: _files, ...publicBuild } = build;
      return {
        ok: true,
        mode: 'local',
        project,
        build: publicBuild,
        repos: result.repos,
        possibilities: result.possibilities,
        filePaths: result.filePaths,
        stats: result.stats,
        extractedTo,
      };
    } catch (err) {
      const engineErr =
        err instanceof StitchEngineError
          ? err
          : new StitchEngineError('stitch_failed', err instanceof Error ? err.message : String(err));
      const failedBuild = {
        id: buildId,
        project_id: project.id,
        status: 'failed',
        repos,
        preset,
        duration_ms: Math.max(1, Date.now() - startedMs),
        error: engineErr.toJSON(),
        created_at: new Date().toISOString(),
      };
      ctx.db.data.builds.unshift(failedBuild);
      ctx.db.appendAudit({
        actor: 'mcp',
        action: 'stitch.failed',
        target: project.slug,
        severity: 'warning',
      });
      throw engineErr;
    }
  }

  if (name === 'repostitch_export_build') {
    if (!args.buildId && !args.projectId) {
      throw new StitchEngineError(
        'invalid_params',
        'Provide either "buildId" or "projectId" to export.',
        { status: 422 }
      );
    }

    if (ctx.mode === 'backend') {
      let buildId = args.buildId;
      if (!buildId && args.projectId) {
        const build = await backendRequest(
          ctx,
          `/api/v1/projects/${encodeURIComponent(args.projectId)}/stitch`,
          { method: 'POST', body: {} }
        );
        buildId = build.id;
      }
      const zipBuf = await backendRequest(
        ctx,
        `/api/v1/builds/${encodeURIComponent(buildId)}/export`,
        { binary: true }
      );
      let extractedTo = null;
      if (args.outDir) {
        const resolvedOut = path.resolve(ctx.cwd, args.outDir);
        await extractZipBufferSafe(zipBuf, resolvedOut);
        extractedTo = resolvedOut;
      }
      return {
        ok: true,
        mode: 'backend',
        buildId,
        zipBytes: zipBuf.length,
        extractedTo,
        ...(args.includeBase64 ? { zipBase64: zipBuf.toString('base64') } : {}),
      };
    }

    let build = null;
    if (args.buildId) {
      build = ctx.db.data.builds.find((b) => b.id === args.buildId);
    } else if (args.projectId) {
      const project = ctx.db.data.projects.find(
        (p) => p.id === args.projectId || p.slug === args.projectId
      );
      if (!project) {
        throw new StitchEngineError('not_found', `Project "${args.projectId}" not found.`, {
          status: 404,
        });
      }
      build = ctx.db.data.builds.find((b) => b.project_id === project.id && b.status === 'ready');
    }

    if (!build) {
      throw new StitchEngineError('not_found', 'Build not found.', { status: 404 });
    }
    if (build.status === 'failed') {
      throw new StitchEngineError(
        'build_failed',
        build.error?.message || 'Cannot export a failed build.',
        { status: 409 }
      );
    }
    if (!Array.isArray(build.files) || build.files.length === 0) {
      throw new StitchEngineError('export_unavailable', 'Build has no stored bundle files.', {
        status: 409,
      });
    }

    const zipBuf = await createZipBuffer(build.files);
    let extractedTo = null;
    if (args.outDir) {
      const resolvedOut = path.resolve(ctx.cwd, args.outDir);
      await extractZipBufferSafe(zipBuf, resolvedOut);
      extractedTo = resolvedOut;
    }

    return {
      ok: true,
      mode: 'local',
      buildId: build.id,
      projectId: build.project_id,
      fileCount: build.files.length,
      filePaths: build.files.map((f) => f.path),
      zipBytes: zipBuf.length,
      extractedTo,
      ...(args.includeBase64 ? { zipBase64: zipBuf.toString('base64') } : {}),
    };
  }

  throw new StitchEngineError('unknown_tool', `Unknown tool: ${name}`, { status: 400 });
}

/**
 * Pure JSON-RPC 2.0 MCP message dispatcher for RepoStitch.
 */
export async function handleMcpMessage(raw, ctx) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return errorResponse(null, -32600, 'Invalid Request');
  }

  const hasId = Object.prototype.hasOwnProperty.call(raw, 'id');
  if (raw.jsonrpc !== '2.0' || typeof raw.method !== 'string') {
    const id = isValidRequestId(raw.id) ? raw.id : null;
    return errorResponse(id, -32600, 'Invalid JSON-RPC 2.0 request');
  }

  if (hasId && !isValidRequestId(raw.id)) {
    return errorResponse(null, -32600, 'Invalid JSON-RPC 2.0 request id');
  }

  // Notifications carry no id and expect no reply.
  if (!hasId) {
    return null;
  }

  const id = raw.id;
  const params = raw.params && typeof raw.params === 'object' ? raw.params : {};

  switch (raw.method) {
    case 'initialize':
      return okResponse(id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: {},
        },
        serverInfo: MCP_SERVER_INFO,
      });

    case 'ping':
      return okResponse(id, {});

    case 'tools/list':
      return okResponse(id, {
        tools: REPOSTITCH_MCP_TOOLS,
      });

    case 'tools/call': {
      const toolName = params.name;
      if (typeof toolName !== 'string' || !TOOL_BY_NAME.has(toolName)) {
        return errorResponse(id, -32602, `Unknown or missing tool name: ${String(toolName)}`);
      }
      const rawArgs = params.arguments;
      if (
        rawArgs !== undefined &&
        (typeof rawArgs !== 'object' || rawArgs === null || Array.isArray(rawArgs))
      ) {
        return errorResponse(id, -32602, `Invalid arguments for ${toolName}: expected an object`);
      }

      const toolArgs = rawArgs ?? {};
      const validation = validateToolArguments(toolName, toolArgs);
      if (!validation.valid) {
        return errorResponse(
          id,
          -32602,
          `Invalid arguments for ${toolName}: ${validation.message}`
        );
      }

      try {
        const result = await executeMcpTool(toolName, toolArgs, ctx);
        return okResponse(id, {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
          isError: !result.ok,
        });
      } catch (err) {
        const errorPayload =
          err instanceof StitchEngineError
            ? err.toJSON()
            : {
                code: 'tool_execution_error',
                message: err instanceof Error ? err.message : String(err),
              };
        return okResponse(id, {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ ok: false, error: errorPayload }, null, 2),
            },
          ],
          isError: true,
        });
      }
    }

    default:
      return errorResponse(id, -32601, `Method not found: ${raw.method}`);
  }
}

/**
 * Starts the newline-delimited JSON-RPC 2.0 MCP stdio server.
 * stdout is strictly reserved for JSON-RPC 2.0 frames; diagnostics go to stderr.
 */
export async function startMcpStdioServer(options = {}) {
  const ctx = options.ctx || createMcpContext(options);
  const input = options.input || process.stdin;
  const output = options.output || process.stdout;
  const rl = createInterface({
    input,
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    let response;
    try {
      const parsed = JSON.parse(trimmed);
      response = await handleMcpMessage(parsed, ctx);
    } catch (err) {
      if (err instanceof SyntaxError) {
        response = errorResponse(null, -32700, 'Parse error');
      } else {
        process.stderr.write(
          `[repostitch-mcp] Unexpected error: ${err instanceof Error ? err.message : String(err)}\n`
        );
        response = errorResponse(null, -32603, 'Internal error');
      }
    }

    if (response !== null) {
      output.write(`${JSON.stringify(response)}\n`);
    }
  }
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
