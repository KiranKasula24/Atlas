# API contracts — v1

The prefix is `/api/v1`. Success uses `{data: ...}`. Errors use `{error:{code,message,requestId}}`. The server generates a request ID and returns it in `X-Request-Id`. Unsafe methods require an `Origin` header matching `APP_ORIGIN`. Authentication uses a same-origin `atlas.sid` cookie. Repository operations require an authenticated owner and return the same 404 for missing and other users’ records. IDs are validated before querying MongoDB.

## Implemented in M2

| Method/path | Input | Response |
|---|---|---|
| GET /health | None | 200 `{status:"ok"}` after a successful MongoDB ping, or 503 |
| POST /auth/register | JSON `{email,password,displayName}` | 201 `{id,email,displayName}`, regenerated session cookie |
| POST /auth/login | JSON `{email,password}` | 200 `{id,email,displayName}`, regenerated session cookie |
| POST /auth/logout | Optional session cookie | 200 `{loggedOut:true}`. The session is destroyed and cookie cleared |
| GET /auth/me | Authenticated session | 200 `{id,email,displayName}` |
| POST /repositories/import | Multipart `archive` (one ZIP, at most 10 MiB), optional `name` (1–120 characters after trimming, defaults to `ZIP import`) | 202 `{id,status:"queued"}` |
| GET /repositories | Optional positive integer `page`, `pageSize`. Defaults are 1 and 20. Maximum page size is 100 | 200 `{items,page,pageSize,total}`, newest first with ID as tie-breaker |
| GET /repositories/:repositoryId | 24-character hex ID | 200 owner-scoped detail |

List items contain `id`, `name`, `source:{kind}`, `status`, `createdAt` and `updatedAt`. Details also include `stage`, `counters:{filesDiscovered,filesIndexed,bytesIndexed}`, and `diagnosticSummary`. Optional fields are `error:{code,message}`, `stats` for ready records, and `duplicateOf`. Dates use UTC ISO strings. Responses exclude internal paths, hashes and source contents. `filesDiscovered` counts archive file entries after validation, including skipped entries. Indexed file and byte counters stay zero in M2.

Upload acceptance queues a job. ZIP structure, path safety, and text filtering are checked asynchronously. A successfully validated ZIP ends in `failed` with stage `analysis-unavailable` and error `INDEXER_UNAVAILABLE` until M3 connects the real indexer. Unsafe ZIP content ends in `failed` with its safe archive error. Pre-admission and upload errors return immediately. GitHub URL imports are deferred for scope approval and JSON input to the ZIP endpoint returns 415.

| HTTP status | Implemented codes |
|---|---|
| 400 | `VALIDATION_ERROR`, `UPLOAD_INTERRUPTED` |
| 401 | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` |
| 403 | `FORBIDDEN_ORIGIN` |
| 404 | `NOT_FOUND` |
| 408 | `UPLOAD_TIMEOUT` |
| 409 | `EMAIL_EXISTS`, `IMPORT_ACTIVE`, `REPOSITORY_LIMIT` |
| 413 | `REQUEST_TOO_LARGE`, `ARCHIVE_TOO_LARGE` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` |
| 422 | `INVALID_ARCHIVE` for a missing upload, malformed multipart body, or persisted ZIP validation failure |
| 429 | `IMPORT_CAPACITY`, `RATE_LIMITED` |
| 500 | `INTERNAL_ERROR`, `UPLOAD_FAILED` |
| 503 | `DATABASE_UNAVAILABLE`, `IMPORT_INTERRUPTED` during shutdown |

Polling an accepted job returns HTTP 200 even when it fails. Persisted failure codes include `INVALID_ARCHIVE`, `ARCHIVE_TOO_LARGE`, `IMPORT_TIMEOUT`, `IMPORT_INTERRUPTED`, `IMPORT_WORKER_FAILED` and `INDEXER_UNAVAILABLE`. Rate and capacity responses include `Retry-After`.

## Planned after M2

Analysis endpoints require `ready` or return 409 `REPOSITORY_NOT_READY`. The planned GitHub adapter can surface `UPSTREAM_UNAVAILABLE`. Ready snapshot reuse and repository deletion are planned for M3.

| Method/path | Input | Response |
|---|---|---|
| DELETE /repositories/:id | none | 200 `{deleted:true}`; 409 active import |
| GET /repositories/:id/files | none | bounded flat tree metadata array `{id,path,language,analysisKind,lineCount}` |
| GET /repositories/:id/files/:fileId | none | content, symbols, internal incoming/outgoing refs, external/unresolved diagnostics; edges include other file ID/path and evidence |
| GET /repositories/:id/search | q, scope=`all|path|symbol|content`, page,pageSize | matches with fileId,path,kind, optional symbol,line, bounded snippet |
| GET /repositories/:id/graph | fileId, depth=1 (1–3), direction=`both|incoming|outgoing` | nodes, edges with direction, truncation flag, root ID |
| GET /repositories/:id/architecture | none | cycle groups, top incoming/outgoing files, counts, unresolved/skipped summaries |
| GET /repositories/:id/impact/:fileId | page,pageSize | target, totals/direct/transitive/test counts, items `{fileId,path,distance,pathToTarget,isTest}`, bounded graph for UI or reuse graph endpoint |

File IDs must be scoped by repository, including impact/graph. `pathToTarget` list ordered dependent → ... → selected target. Direct = distance 1; transitive = distance >1. Cycles do not include selected target in impact result. Pagination does not alter totals. Graph nodes are a subset; edges only if both endpoints included. For high-degree file details cap incoming/outgoing display lists (100 each) and return counts/truncation; graph/impact remain independently queryable. Search total is count of returned match units as documented (one result per file for path/content, per declaration for symbols); cap snippets, never return full file through search. Validate safe types and lengths.
