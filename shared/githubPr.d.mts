export function parseOwnerRepo(input: string): { owner: string; repo: string; fullName: string } | null;

export interface CreateGitHubPrParams {
  token: string;
  owner: string;
  repo: string;
  baseBranch?: string;
  branchName: string;
  title: string;
  body?: string;
  commitMessage?: string;
  files: Array<{ path: string; content: string }>;
  fetchImpl?: typeof fetch;
  apiBaseUrl?: string;
}

export interface CreateGitHubPrResult {
  prUrl: string;
  prNumber: number;
  branchName: string;
  baseBranch: string;
  commitSha: string;
  fullName: string;
  fileCount: number;
}

export function createGitHubPullRequest(params: CreateGitHubPrParams): Promise<CreateGitHubPrResult>;
