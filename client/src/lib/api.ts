export type User = { id: string; email: string; displayName: string };
export type Status = 'queued' | 'indexing' | 'ready' | 'failed' | 'deleting';
export type Page<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
};
export type Repository = {
  id: string;
  name: string;
  status: Status;
  source: { kind: string };
  createdAt: string;
  updatedAt: string;
};
export type Counts = {
  fileCount: number;
  lineCount: number;
  edgeCount: number;
  symbolCount: number;
};
export type Diagnostics = {
  unresolvedReferences: number;
  externalReferences: number;
  unsupportedReferences: number;
  skippedFiles: number;
  syntaxErrors: number;
  configWarnings: number;
};
export type RepositoryDetail = Repository & {
  stage: string;
  counters: {
    filesDiscovered: number;
    filesIndexed: number;
    bytesIndexed: number;
  };
  diagnosticSummary: Diagnostics;
  stats?: Counts;
  error?: { code: string; message: string };
  duplicateOf?: string;
};
export type FileRow = {
  id: string;
  path: string;
  language: string;
  analysisKind: 'structural' | 'text';
  lineCount: number;
};
export type Vertex = { id: string; path: string };
export type Direction = 'both' | 'incoming' | 'outgoing';
export type GraphData = {
  rootId: string;
  direction: Direction;
  depth: number;
  nodes: (Vertex & { distance: number })[];
  edges: { fromFileId: string; toFileId: string }[];
  totalNodes: number;
  totalEdges: number;
  truncated: boolean;
};
export type Evidence = {
  specifier?: string;
  kind: string;
  line: number;
  column: number;
  typeOnly: boolean;
};
type EdgePage = {
  items: {
    fileId: string;
    path: string;
    references: Evidence[];
    referenceCount: number;
    referencesTruncated: boolean;
  }[];
  total: number;
  truncated: boolean;
};
export type Source = FileRow & {
  content: string;
  byteSize: number;
  symbols: { name: string; kind: string; line: number; column: number }[];
  referenceDiagnostics: (Evidence & { status: string })[];
  omittedSymbols: number;
  omittedReferenceDiagnostics: number;
  incoming: EdgePage;
  outgoing: EdgePage;
};
export type Architecture = {
  counts: Counts;
  languageDistribution: {
    language: string;
    fileCount: number;
    lineCount: number;
  }[];
  cycleGroups: Vertex[][];
  topIncoming: Degree[];
  topOutgoing: Degree[];
  diagnosticSummary: Diagnostics;
  diagnostics: {
    code: string;
    message: string;
    path?: string;
    line?: number;
    column?: number;
  }[];
};
type Degree = { fileId: string; path: string; degree: number };
export type SearchScope = 'all' | 'path' | 'symbol' | 'content';
export type SearchResult = {
  fileId: string;
  path: string;
  kind: Exclude<SearchScope, 'all'>;
  symbol?: string;
  line?: number;
  snippet?: string;
};
export type Impact = Page<{
  fileId: string;
  path: string;
  distance: number;
  pathToTarget: Vertex[];
  isTest: boolean;
}> & {
  target: Vertex;
  direct: number;
  transitive: number;
  tests: number;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly requestId?: string,
    readonly retryAt?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/v1' + path, {
      ...options,
      credentials: 'same-origin',
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(
      'Could not reach Atlas. Check your connection and try again.',
      0,
    );
  }
  const payload: {
    data?: T;
    error?: { message?: string; code?: string; requestId?: string };
  } | null = await response.json().catch(() => null);
  if (response.ok && payload && 'data' in payload) return payload.data as T;
  const retry = response.headers.get('Retry-After');
  const retryAt =
    retry !== null
      ? /^\d+$/.test(retry)
        ? Date.now() + Number(retry) * 1000
        : Date.parse(retry)
      : undefined;
  throw new ApiError(
    payload?.error?.message ??
      (response.status >= 500
        ? 'Atlas is temporarily unavailable.'
        : 'Atlas returned an unexpected response.'),
    response.status,
    payload?.error?.code,
    payload?.error?.requestId ??
      response.headers.get('X-Request-Id') ??
      undefined,
    retryAt,
  );
}

export function postJson<T>(path: string, body: object) {
  return api<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function repoPath(id: string, part = '') {
  return `/repositories/${id}${part}`;
}
export function objectId(value: string | null | undefined) {
  return /^[a-f0-9]{24}$/i.test(value ?? '');
}
export function exploreLink(
  id: string,
  file: string,
  line?: number,
  view?: 'graph',
) {
  const params = new URLSearchParams({ file });
  if (line) params.set('line', String(line));
  if (view) params.set('view', view);
  return `${repoPath(id, '/explore')}?${params}`;
}
export function impactLink(id: string, file?: string) {
  return (
    repoPath(id, '/impact') + (file ? `?${new URLSearchParams({ file })}` : '')
  );
}
