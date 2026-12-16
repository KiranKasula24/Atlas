# Architecture & data design

## Stack and layout
Node 24 LTS, npm workspaces, TypeScript strict/ESM, Express 5, Mongoose/MongoDB, React/Vite, React Router, shadcn/Tailwind, TanStack Query, React Flow + Dagre, Monaco (read-only). Zod, Helmet, express-rate-limit, Pino (redaction), Multer (disk storage bounded), yauzl (lazy entries), TypeScript Compiler API, Vitest/Supertest. Auth uses express-session + connect-mongo with bcrypt instead of JWT: opaque revocable sessions, no custom refresh tokens; Mongo-backed session TTL. Add only dependencies required by actual implementation. Prefer node standard APIs for hashing, path, fs, fetch, worker threads. No mandatory Docker; use local Mongo or Atlas URI. Test with separate Mongo database; optional mongodb-memory-server only if practical and documented (no hidden dependency on downloads).

```
atlas/
  AGENTS.md README.md package.json package-lock.json .env.example
  docs/ fixtures/ scripts/
  server/
    src/
      app.ts server.ts
      config/             # env validation and DB connection
      middleware/         # auth guard, validation, errors, request IDs
      modules/
        auth/             # routes, service, user.model
        repositories/     # routes, service, repository.model
        ingestion/        # queue, archive reader, GitHub client, worker protocol
        indexing/         # parser, resolver, file.model, dependency.model
        analysis/         # pure graph + repository-scoped query service
      lib/                # AppError, bounded helpers, logger
    tests/                # unit/integration; fixtures at root
  client/                 # create only after branding gate
    src/
      app/                # router, providers, layout
      features/           # auth, repositories, overview, explorer, impact
      components/ui/      # generated shadcn components
      lib/                # HTTP, query keys, utilities
```
No rigid file-per-function rule. `app.ts` creates Express app without listening for Supertest; `server.ts` handles DB, HTTP lifecycle, queue, signals. Use small typed DTOs at boundaries. Separate tsconfig/build from tests. Production serve built client from Express same origin; Vite dev proxy `/api` to server. Set production env secrets outside source, no permissive CORS. Standard commands root `npm run dev`, `build`, `lint`, `typecheck`, `test`, `test:integration`, `test:e2e` (when client ready), `start`. Document any optional setup script. Run index initialization before accepting requests.

## Persistence (MongoDB is source of truth, not cache)
- users: `_id`, normalized email unique, displayName, passwordHash (select false), createdAt/updatedAt. Auth service controls normalized email. Never serialize hash.
- sessions: managed by connect-mongo; TTL on expiry, opaque cookie ID. No source stored in sessions.
- repositories: `_id`, ownerId, name, source `{kind:zip|github, owner?, repo?, commitSha?}`, archiveHash? (SHA256 of uploaded/downloaded archive; immutable snapshot identity), status `queued|indexing|ready|failed|deleting`, stage, counters (actual counts), diagnostic summary and bounded diagnostic details, stats (ready only), error `{code,message}` public-safe, timestamps. Index `(ownerId, createdAt desc)`; partial unique `(ownerId, archiveHash)` for ready snapshots (use simple status filter); owner/status lookup for active jobs. If duplicate content already ready, reuse that ID; if race on final unique key, clean redundant job data and surface existing ID via explicit result. No cross-owner dedup. Archive hashes identify exact bytes, not semantic equivalence.
- files: `_id`, repositoryId, normalized case-sensitive POSIX relative path, language, analysisKind (`structural|text`), content string, byteSize, lineCount, contentHash, symbols bounded by input, unresolved/external/unsupported reference metadata with source line/column. Unique `(repositoryId,path)`; no extra indexes until query evidence. File content excluded from list/search projection except bounded snippets; file endpoint returns content only after owner check.
- dependencies: `_id`, repositoryId, fromFileId, toFileId, references `[{specifier, kind, line, column, typeOnly}]`. Unique `(repositoryId,fromFileId,toFileId)` and reverse `(repositoryId,toFileId,fromFileId)`. One edge per ordered pair; multiple reference occurrences retained. Both endpoints must belong to the same repository. Type-only and dynamic references are flagged, included in conservative structural impact by default. External npm/builtin references are recorded on file, not fake graph nodes.

## Lifecycle and consistency
Use one application instance, one active worker, max 3 accepted jobs globally including active, max one active/queued per user, max 5 saved/active repositories per account; rate limit registration/import. Admission controlled in process (synchronous reservation before async work; release on all failure paths). No transactions required: only ready indexes are readable; write files/edges in bounded batches, validate invariants, then atomically transition repository to ready. On failure delete partial children, preserve safe failure diagnostic; retry means a new import after deleting failed record or slot available. Delete only ready/failed records: atomically mark deleting, hide from analysis, remove children, then parent; retry/resume deletion if interrupted. Reject deletion while indexing. On startup before serving, mark interrupted queued/indexing as failed, clean partial child docs, resume deleting; remove stale files in dedicated app temp directory. Treat cleanup errors as explicit recoverable failures, never quietly serve partial indexes. No cross-process guarantees; document single-instance deployment limit.

## Indexing pipeline
1. Validate import request, enforce capacity/ownership; accept ZIP to private temp storage or download GitHub snapshot inside queue. Job status in Mongo. Return ID (202) while work proceeds; on hash duplicate use existing ready result (duplicateOf in failed redundant row or 200 if known before creating). 
2. Worker thread handles bounded ZIP reading and CPU parsing; main thread owns Mongo and status changes. Use bounded structured messages/batches with backpressure or one bounded result proven by benchmark; terminate on timeout; worker is performance isolation, not a security sandbox. Never execute repository code. Worker reports real stages/counters. Remove temp files in finally.
3. Build virtual file map from archive entries after validating normalized paths, remove a single common archive wrapper only when all included files share one top-level dir and none is root-level. Preserve case, reject duplicate normalized paths. Parse supported source via `ts.createSourceFile`; collect AST symbols, import declarations/re-exports/literal dynamic import/require (simple syntactic require; shadowed require limitation). Record 1-based source line/column; syntax diagnostics do not disappear. Recoverable parse errors may yield partial evidence flagged, catastrophic file parse failure is skipped with reason.
4. Resolve with `ts.resolveModuleName` using a custom read-only host limited to the virtual map; no `ts.sys` or host cwd fallback. Parse nearest tsconfig/jsconfig with JSONC, support baseUrl/paths, safe internal relative extends if implemented/tested; no external extends, plugins or executable config; default Node-style relative resolution if config absent/invalid (record warning). Explicit literal text targets resolve by exact path. Verify extension/index resolution and `.js` specifier to TS source against fixtures. Distinguish known npm/builtin external vs unresolved relative/configured alias; unknown bare specifiers are external-or-unresolved diagnostics, not invented links. No package installation, bundler plugin aliases, workspace package resolution guarantee, computed import targets. Use supported configuration only. At M0 validate API behavior for the chosen TS version and document exact supported resolution choices before database build.
5. Build one directed internal edge graph (importer → imported). Persist files and references in bounded writes. Derive counts, cycles and diagnostics from same graph; no whole graph embedded in a single document. Publish ready status only after persistence.

## Graph & search
Adjacency lists; BFS on reverse edges for impact O(V+E), exclude selected file even if cycle, deterministic sorted neighbors/paths, shortest path from dependent to selected target in original edge direction. Tarjan SCC O(V+E) (iterative or recursion bounded by 1500 nodes and tested); SCC >1 or self-loop is circular group; report group members, not imply every pair forms an edge. In/out degree counts unique neighboring file edges. Test filename heuristic `.test.*`, `.spec.*`, `__tests__/`; only report reachable tests, not definitive test coverage. Graph neighborhoods 1 hop default; depth max 3 and max 100 nodes, max 500 edges, report truncation and total when available; full impact list paginated with exact total. Source/search results are literal case-insensitive path/symbol/content matches with stable path/line ordering, capped query length, pagination and snippets; bounded scan over per-repo source text is acceptable, no unescaped regex or promise of full-text index speed. Path/symbol search use metadata projections, content scan reads bounded fields. Do not add search infra. Benchmark at M3 before optimizing.

## Limits (initial, adjust only with explicit recorded decision)
ZIP compressed <=10 MiB; expanded actual bytes <=50 MiB (all entries, including ignored; metadata cap also checked); max 10,000 archive entries; max 1,500 indexed text files; per text file <=256 KiB; total stored text <=10 MiB; worker wall-time 60s; GitHub download total 30s; HTTP JSON body 64 KiB; search query 2–120 chars, page size default 25/max 100; file tree max 1500; graph limits above. Reject aggregate overflow rather than silently truncating; individual unsupported/oversized files skip with diagnostics. All metrics label indexed coverage. Persist bounded diagnostic detail (e.g. 200 entries plus exact counts). Validate Mongo BSON size for individual documents with many symbols/references, cap and flag if necessary; no unbounded embedded arrays.
