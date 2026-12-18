# API contracts — v1

The prefix is `/api/v1`. Success uses `{data: ...}`. Errors use `{error:{code,message,requestId}}`. The server generates a request ID and returns it in `X-Request-Id`. Unsafe methods require an `Origin` header matching `APP_ORIGIN`. Authentication uses a same-origin `atlas.sid` cookie. Repository operations require an authenticated owner and return the same 404 for missing and other users’ records. IDs are validated before querying MongoDB.

## Authentication and repository lifecycle

| Method/path | Input | Response |
|---|---|---|
| GET /health | None | 200 `{status:"ok"}` after a successful MongoDB ping, or 503 |
| POST /auth/register | JSON `{email,password,displayName}` | 201 `{id,email,displayName}`, regenerated session cookie |
| POST /auth/login | JSON `{email,password}` | 200 `{id,email,displayName}`, regenerated session cookie |
| POST /auth/logout | Optional session cookie | 200 `{loggedOut:true}`. The session is destroyed and cookie cleared |
| GET /auth/me | Authenticated session | 200 `{id,email,displayName}` |
| POST /repositories/import | Multipart `archive` (one ZIP, at most 10 MiB), optional `name` (1–120 characters after trimming, defaults to `ZIP import`) | 202 `{id,status:"queued"}` or 200 `{id,status:"ready"}` for an identical ready snapshot owned by the same user |
| GET /repositories | Optional positive integer `page`, `pageSize`. Defaults are 1 and 20. Maximum page size is 100 | 200 `{items,page,pageSize,total}`, newest first with ID as tie-breaker |
| GET /repositories/:repositoryId | 24-character hex ID | 200 owner-scoped detail |
| DELETE /repositories/:repositoryId | 24-character hex ID | 200 `{deleted:true}` for a ready or failed snapshot, 409 while importing |

List items contain `id`, `name`, `source:{kind}`, `status`, `createdAt` and `updatedAt`. Details also include `stage`, `counters:{filesDiscovered,filesIndexed,bytesIndexed}`, and `diagnosticSummary`. Optional fields are `error:{code,message}`, `stats` for ready records, and `duplicateOf`. Dates use UTC ISO strings. Responses exclude internal paths, hashes and source contents. `filesDiscovered` counts archive file entries after validation, including skipped entries. Indexed counters reflect completed MongoDB batches.

ZIP import validates and indexes asynchronously after admission. A ready response means every file and edge write completed. Duplicate identity is the SHA-256 of the exact uploaded bytes within one owner. If the same hash becomes ready after admission, the redundant job ends in `failed` with `DUPLICATE_SNAPSHOT` and `duplicateOf` pointing to the existing snapshot. The redundant job has no child records and can be deleted. ZIP is the v1 import method. JSON input to the upload endpoint returns 415.

| HTTP status | Implemented codes |
|---|---|
| 400 | `VALIDATION_ERROR`, `UPLOAD_INTERRUPTED` |
| 401 | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` |
| 403 | `FORBIDDEN_ORIGIN` |
| 404 | `NOT_FOUND` |
| 408 | `UPLOAD_TIMEOUT` |
| 409 | `EMAIL_EXISTS`, `IMPORT_ACTIVE`, `REPOSITORY_LIMIT`, `REPOSITORY_NOT_READY` |
| 413 | `REQUEST_TOO_LARGE`, `ARCHIVE_TOO_LARGE` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` |
| 422 | `INVALID_ARCHIVE` for a missing upload, malformed multipart body, or persisted ZIP validation failure |
| 429 | `IMPORT_CAPACITY`, `RATE_LIMITED` |
| 500 | `INTERNAL_ERROR`, `UPLOAD_FAILED` |
| 503 | `DATABASE_UNAVAILABLE`, `IMPORT_INTERRUPTED` during shutdown |

Polling an accepted job returns HTTP 200 even when it fails. Persisted failure codes include `INVALID_ARCHIVE`, `ARCHIVE_TOO_LARGE`, `IMPORT_TIMEOUT`, `IMPORT_INTERRUPTED`, `IMPORT_WORKER_FAILED` and `DUPLICATE_SNAPSHOT`. Rate and capacity responses include `Retry-After`.

## Analysis endpoints

Paths below are relative to `/api/v1/repositories/:repositoryId`. All analysis routes require the authenticated owner's ready snapshot. A non-ready snapshot returns 409 `REPOSITORY_NOT_READY`. File and graph target IDs are 24-character hex strings scoped to the selected repository.

| Method/path | Input | Data |
|---|---|---|
| GET /files | None | Flat tree metadata array `{id,path,language,analysisKind,lineCount}` in case-sensitive path order |
| GET /files/:fileId | File ID | Tree metadata, `content`, `byteSize`, `symbols`, `referenceDiagnostics`, omission counters, and `incoming` and `outgoing` edge pages |
| GET /search | `q` (2?120 characters), `scope` = all, path, symbol or content, and pagination | `{items,page,pageSize,total}`. Match units are `{fileId,path,kind,symbol?,line?,snippet?}` |
| GET /graph | `fileId`, `depth` (1?3, default 1), `direction` = both, incoming or outgoing (default both) | `{rootId,depth,direction,nodes,edges,totalNodes,totalEdges,truncated}` |
| GET /architecture | None | `counts`, `languageDistribution`, `cycleGroups`, `topIncoming`, `topOutgoing`, `diagnosticSummary`, and `diagnostics` |
| GET /impact/:fileId | File ID and pagination | `{target,total,direct,transitive,tests,page,pageSize,items}`. Each item has `fileId,path,distance,pathToTarget,isTest` |

- Source edge pages have `items`, `total`, and `truncated`. Each direction returns up to 100 edges. An item supplies `fileId`, `path`, the first 32 `references`, `referenceCount` and `referencesTruncated`. Reference evidence carries specifier, kind, type-only flag and 1-based line and UTF-16 column. Content is returned as JSON text.
- Search is literal and case-insensitive. Path and content each yield at most one match per file. Symbols yield one match per retained matching declaration or export. Results are ordered by file path, then path matches, symbols in location order, and the content match. The first content match provides a single-line snippet bounded to 180 UTF-16 code units. Search and impact default to page 1 and page size 25, with a maximum size of 100. Pagination leaves totals unchanged.
- Graph nodes have `id`, `path`, and `distance`. Edges have `fromFileId` and `toFileId`, oriented importer ? imported. Direction governs the neighborhood traversal. The response includes edges whose endpoints are both returned, up to 100 nodes and 500 edges. Totals count the full induced neighborhood before these caps.
- Architecture counts files, source lines, symbols and internal edges. Language entries give file and line counts. Circular groups list strongly connected files as `{id,path}` entries, including self-loops. Degree lists show up to ten files with a nonzero count by direction.
- Impact follows incoming edges and excludes the target from its own result. Direct impact is distance 1. Each `pathToTarget` lists `{id,path}` from the dependent to the target along the original import direction. Ties use deterministic file ordering. The test flag uses filename and directory conventions.
