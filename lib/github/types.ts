export type PullRequestMetadata = {
  number: number;
  title: string;
  body: string | null;
  authorLogin: string | null;
  headSha: string;
  baseSha: string;
  headRef: string;
  baseRef: string;
};

export type PullRequestChangedFile = {
  filename: string;
  status: string;
  patch?: string;
};

export type RepoContextFile = {
  path: string;
  content: string;
};

export type PrAnalysisContext = {
  owner: string;
  repo: string;
  prNumber: number;
  metadata: PullRequestMetadata;
  commits: { sha: string; message: string }[];
  changedFiles: PullRequestChangedFile[];
  diffText: string;
  repoContextFiles: RepoContextFile[];
};
