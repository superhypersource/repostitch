export interface TokenViolation {
  file: string;
  rule: 'no-legacy-rs-tokens' | 'require-shs-tokens' | 'no-hardcoded-hex';
  match: string;
  message: string;
}

export interface HtmlTokenAuditResult {
  passed: boolean;
  violations: TokenViolation[];
  summary: string;
}

export interface ProjectTokenAuditResult {
  passed: boolean;
  auditedFiles: string[];
  violations: TokenViolation[];
  summary: string;
}

export function auditHtmlTokens(html: string, fileLabel?: string): HtmlTokenAuditResult;
export function auditProjectFilesForTokens(
  files: Array<{ path: string; content: string }>
): ProjectTokenAuditResult;
