# API contracts — v1 (planned)

Prefix `/api/v1`. JSON success `{data: ...}`; error `{error:{code,message,requestId,details?}}` (details only safe validation info). ObjectId validated before queries. All repo operations require authenticated owner; cross-owner ID and missing ID both 404. Repository analysis endpoints require `ready`, otherwise 409 `REPOSITORY_NOT_READY`. No user-supplied Mongo filters/operators. DTO dates ISO UTC; line/column 1-based. List pagination `{items,page,pageSize,total}` (positive integers, max 100); deterministic ordering. Implement Zod input schemas and explicit output DTOs; record actual contracts as implemented. Never expose internal paths, hashes of passwords, raw upstream errors or source in list DTOs.

| Method/path | Input | Response |
|---|---|---|
| GET /health | none | 200 `{status:ok}` if DB ready, 503 otherwise; no secrets |
| POST /auth/register | `{email,password,displayName}` | 201 safe user, session cookie |
| POST /auth/login | `{email,password}` | 200 safe user, regenerated session |
| POST /auth/logout | none | 200 `{loggedOut:true}`, destroy session |
| GET /auth/me | none | 200 safe user or 401 |
| POST /repositories/import | multipart `archive` single ZIP, optional `name`; OR JSON `{githubUrl}` | 202 `{id,status}`; 200 existing ready snapshot if hash known and duplicate |
| GET /repositories | page,pageSize | owner-only summary list |
| GET /repositories/:id | none | owner-only detail, status/stage/counters/stats/diagnostics, duplicateOf if applicable |
| DELETE /repositories/:id | none | 200 `{deleted:true}`; 409 active import |
| GET /repositories/:id/files | none | bounded flat tree metadata array `{id,path,language,analysisKind,lineCount}` |
| GET /repositories/:id/files/:fileId | none | content, symbols, internal incoming/outgoing refs, external/unresolved diagnostics; edges include other file ID/path and evidence |
| GET /repositories/:id/search | q, scope=`all|path|symbol|content`, page,pageSize | matches with fileId,path,kind, optional symbol,line, bounded snippet |
| GET /repositories/:id/graph | fileId, depth=1 (1–3), direction=`both|incoming|outgoing` | nodes, edges with direction, truncation flag, root ID |
| GET /repositories/:id/architecture | none | cycle groups, top incoming/outgoing files, counts, unresolved/skipped summaries |
| GET /repositories/:id/impact/:fileId | page,pageSize | target, totals/direct/transitive/test counts, items `{fileId,path,distance,pathToTarget,isTest}`, bounded graph for UI or reuse graph endpoint |

File IDs must be scoped by repository, including impact/graph. `pathToTarget` list ordered dependent → ... → selected target. Direct = distance 1; transitive = distance >1. Cycles do not include selected target in impact result. Pagination does not alter totals. Graph nodes are a subset; edges only if both endpoints included. For high-degree file details cap incoming/outgoing display lists (100 each) and return counts/truncation; graph/impact remain independently queryable. Search total is count of returned match units as documented (one result per file for path/content, per declaration for symbols); cap snippets, never return full file through search. Validate safe types and lengths.

Error codes: `VALIDATION_ERROR` 400; `UNAUTHENTICATED` 401; `INVALID_CREDENTIALS` 401 (generic); `FORBIDDEN_ORIGIN` 403; `NOT_FOUND` 404; `EMAIL_EXISTS` 409; `REPOSITORY_NOT_READY` 409; `IMPORT_ACTIVE` 409; `REPOSITORY_LIMIT` 409; `ARCHIVE_TOO_LARGE` 413; `UNSUPPORTED_MEDIA_TYPE` 415; `INVALID_ARCHIVE` 422; `IMPORT_CAPACITY` 429; `RATE_LIMITED` 429; `UPSTREAM_UNAVAILABLE` 502 (job failure if after acceptance); `INTERNAL_ERROR` 500; `DATABASE_UNAVAILABLE` 503. Job failures retain safe error code/message and actionable hint, not a 500 polling loop. Add implementation-specific codes to this doc if needed. Unknown routes return JSON 404. Use `Retry-After` for applicable throttling. Do not send raw repository strings into logs.
