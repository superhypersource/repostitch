/**
 * Shared Node 22 + browser-compatible token compliance auditor for RepoStitch.
 * Ensures generated HTML surfaces and exported projects use canonical `--shs-*`
 * tokens from `@superhypersource/tokens` with zero legacy `--rs-*` variables
 * and zero hardcoded hex colors outside canonical token definition files.
 */

const TOKEN_SOURCE_FILE_PATTERNS = [
  /(?:^|\/)design\/tokens\/tokens\.css$/i,
  /(?:^|\/)tokens\.css$/i,
  /(?:^|\/)design-tokens\.json$/i,
  /(?:^|\/)tailwind\.preset\.js$/i,
  /(?:^|\/)package(?:-lock)?\.json$/i,
  /(?:^|\/)repostitch\.architecture\.json$/i,
  /\.md$/i,
  /\.json$/i,
  /\.ya?ml$/i,
  /(?:^|\/)Dockerfile(?:\.[^/]+)?$/i,
  /(?:^|\/)\.env(?:\.[^/]+)?$/i,
  /(?:^|\/)\.dockerignore$/i,
  /(?:^|\/)\.gitignore$/i,
];

const AUDITABLE_EXTENSIONS = /\.(?:html?|css|scss|tsx?|jsx?)$/i;
const LEGACY_RS_VAR_REGEX = /--rs-[a-z0-9-]+/gi;
const TAILWIND_ARBITRARY_HEX_REGEX =
  /\b(?:bg|text|border|ring|fill|stroke|from|via|to|divide|outline|shadow|accent|caret|decoration)-\[#[0-9a-fA-F]{3,8}\]/g;
const RAW_HEX_COLOR_REGEX = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;

function isTokenDefinitionFile(filePath) {
  const normalized = String(filePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  return TOKEN_SOURCE_FILE_PATTERNS.some((re) => re.test(normalized));
}

function isAuditableFile(filePath) {
  const normalized = String(filePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (isTokenDefinitionFile(normalized)) return false;
  return AUDITABLE_EXTENSIONS.test(normalized);
}

/**
 * Strips the canonical `:root { --shs-*: ... }` declaration block inside
 * `<style id="repostitch-guaranteed-base">` (and `<style id="shs-tokens">`)
 * when auditing standalone self-contained HTML previews for stray hex colors.
 */
function stripCanonicalTokenDeclarations(content) {
  return String(content || '').replace(
    /<style\b[^>]*id=["'](?:repostitch-guaranteed-base|shs-tokens)["'][^>]*>([\s\S]*?)<\/style>/gi,
    (_full, cssBody) => {
      const withoutShsRoot = cssBody.replace(
        /:root\s*\{[^}]*--shs-[^}]*\}/gi,
        ':root { /* canonical @superhypersource/tokens */ }'
      );
      return `<style>${withoutShsRoot}</style>`;
    }
  );
}

/**
 * Audits a single HTML document for `--rs-*` variables, missing `--shs-*`
 * references, and hardcoded hex colors outside canonical `:root` token blocks.
 */
export function auditHtmlTokens(html, fileLabel = 'surface.html') {
  const text = String(html ?? '');
  const violations = [];

  const rsMatches = Array.from(new Set(text.match(LEGACY_RS_VAR_REGEX) ?? []));
  for (const match of rsMatches) {
    violations.push({
      file: fileLabel,
      rule: 'no-legacy-rs-tokens',
      match,
      message: `Legacy custom property "${match}" found in ${fileLabel}; use canonical --shs-* tokens instead.`,
    });
  }

  if (!/--shs-[a-z0-9-]+/i.test(text)) {
    violations.push({
      file: fileLabel,
      rule: 'require-shs-tokens',
      match: '--shs-*',
      message: `${fileLabel} does not reference any canonical --shs-* tokens.`,
    });
  }

  const scrubbed = stripCanonicalTokenDeclarations(text);
  const twHexMatches = Array.from(new Set(scrubbed.match(TAILWIND_ARBITRARY_HEX_REGEX) ?? []));
  for (const match of twHexMatches) {
    violations.push({
      file: fileLabel,
      rule: 'no-hardcoded-hex',
      match,
      message: `Hardcoded Tailwind hex utility "${match}" found in ${fileLabel}.`,
    });
  }

  const rawHexMatches = Array.from(new Set(scrubbed.match(RAW_HEX_COLOR_REGEX) ?? []));
  for (const match of rawHexMatches) {
    if (twHexMatches.some((tw) => tw.includes(match))) continue;
    violations.push({
      file: fileLabel,
      rule: 'no-hardcoded-hex',
      match,
      message: `Hardcoded hex color "${match}" found in ${fileLabel}; use canonical --shs-* tokens.`,
    });
  }

  return {
    passed: violations.length === 0,
    violations,
    summary:
      violations.length === 0
        ? `${fileLabel}: token audit passed (canonical --shs-* tokens verified)`
        : `${fileLabel}: ${violations.length} token violation${violations.length === 1 ? '' : 's'} detected`,
  };
}

/**
 * Audits an array of exported project files (`{ path, content }`) for token compliance.
 * Blocks export / PR creation when hardcoded hex values or legacy `--rs-*` tokens remain.
 */
export function auditProjectFilesForTokens(files) {
  const violations = [];
  const auditedFiles = [];

  for (const file of files ?? []) {
    const filePath = String(file?.path ?? '');
    const content = String(file?.content ?? '');
    if (!isAuditableFile(filePath)) continue;
    auditedFiles.push(filePath);

    const rsMatches = Array.from(new Set(content.match(LEGACY_RS_VAR_REGEX) ?? []));
    for (const match of rsMatches) {
      violations.push({
        file: filePath,
        rule: 'no-legacy-rs-tokens',
        match,
        message: `${filePath}: legacy "${match}" custom property must be replaced with canonical --shs-* tokens.`,
      });
    }

    const scrubbed = /\.html?$/i.test(filePath)
      ? stripCanonicalTokenDeclarations(content)
      : content;

    const twHexMatches = Array.from(new Set(scrubbed.match(TAILWIND_ARBITRARY_HEX_REGEX) ?? []));
    for (const match of twHexMatches) {
      violations.push({
        file: filePath,
        rule: 'no-hardcoded-hex',
        match,
        message: `${filePath}: hardcoded hex utility "${match}" must use @superhypersource/tokens semantic classes.`,
      });
    }

    const rawHexMatches = Array.from(new Set(scrubbed.match(RAW_HEX_COLOR_REGEX) ?? []));
    for (const match of rawHexMatches) {
      if (twHexMatches.some((tw) => tw.includes(match))) continue;
      violations.push({
        file: filePath,
        rule: 'no-hardcoded-hex',
        match,
        message: `${filePath}: hardcoded hex color "${match}" must use canonical --shs-* tokens.`,
      });
    }
  }

  const passed = violations.length === 0;
  const summary = passed
    ? `Token audit passed across ${auditedFiles.length} file${auditedFiles.length === 1 ? '' : 's'}.`
    : `Token audit failed with ${violations.length} violation${violations.length === 1 ? '' : 's'}: ${violations
        .slice(0, 5)
        .map((v) => `${v.file} (${v.match})`)
        .join(', ')}${violations.length > 5 ? ` (+${violations.length - 5} more)` : ''}`;

  return {
    passed,
    auditedFiles,
    violations,
    summary,
  };
}
