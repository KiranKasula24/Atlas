# Code0 development experience — evidence ledger

Code0 (CodeZero VS Code extension) was used as a repository-understanding tool during development of Atlas. It is not a runtime dependency. Codex was used separately for implementation. The following three activities are based on the actual CodeZero output supplied by the developer and independent source review of the committed Atlas repository. The test results cited below are the results recorded in the repository's progress ledger, not additional tests run for this document.

> Evidence note: The task summaries below describe the reported interactions rather than claiming verbatim original prompts. Attach original screenshots if available, redact sensitive details, and confirm the entries before committing. No code fixes are attributed to Code0 without evidence.

## Activity A — Database architecture and authorization

- **Stage:** M1/M2 boundary, December 18, 2026.
- **Tool use:** CodeZero repository investigation through a connected coding agent, reported as “Asked CodeZero about kirankasula24/atlas”. The precise number and names of Code0 tool calls were not established in the supplied output.
- **Task:** Trace `initializeDatabase`, model relationships, indexes, sensitive projections and owner-scoped query boundaries. Distinguish database-enforced invariants from service responsibilities.
- **Observed findings:** MongoDB indexes enforce uniqueness, but Mongoose references do not enforce foreign keys or cascade deletion. CodeZero identified the need to scope file and dependency reads by an already authorized repository, verify same-repository edge endpoints, maintain lifecycle consistency, and explicitly select source only when needed. It identified `select: false` for password hashes and source content, the explicit bcrypt login projection, and owner-scoped repository predicates. Relevant files: `server/src/config/database.ts`, `server/src/modules/auth/user.model.ts`, `server/src/modules/indexing/file.model.ts`, `server/src/modules/indexing/dependency.model.ts`, and `server/src/modules/repositories/repository.routes.ts`.
- **Independent verification:** Reviewed schema/index declarations, route filters and source projections from the M1/M2 commits. The M1 progress ledger records 13 passing real MongoDB integration tests covering uniqueness, projections and owner-scoped lookups. The M3 implementation and integration assertions subsequently confirm owner/readiness checks, repository-scoped file lookups and rejection of cross-owner requests for all six analysis endpoints. Existing results were reused; no additional run is claimed.
- **Outcome:** Confirmed the planned division between MongoDB uniqueness, Mongoose validation and application-level authorization/referential integrity. Retained the existing architecture and carried the outstanding controls into M3. This is a review/understanding contribution, not a claim that Code0 wrote or fixed the implementation.
- **References:** [M1](https://github.com/KiranKasula24/Atlas/commit/34d73a8209416859f31fd2342cc63fac8f0fb2df), [M2](https://github.com/KiranKasula24/Atlas/commit/25da747ee87e812fa19e174c2c9042d1242a5685), [M3](https://github.com/KiranKasula24/Atlas/commit/ec471658ece486fd7eb5e91f907f93e2b31c3bb6).

## Activity B — ZIP ingestion lifecycle and cleanup

- **Stage:** After M2, December 18, 2026.
- **Tool use:** Read-only CodeZero repository investigation; the supplied interaction reports seven CodeZero calls.
- **Task:** Trace ZIP upload, reservation, multipart streaming, archive validation, worker execution, cancellation and cleanup. Identify possible leaked temporary files or unreleased capacity.
- **Observed findings:** CodeZero mapped the route and worker lifecycle and identified reservation limits, private UUID temporary paths, streaming bounds, ZIP validation, finalization, client-disconnect cleanup and restart recovery. It correctly distinguished worker isolation from a security sandbox and explained that queue guarantees are single-process only. It noted the M2 placeholder indexer and that startup cleanup only sweeps matching UUID ZIP filenames. Relevant files: `repository.routes.ts`, `upload.ts`, `archive.ts`, `worker.ts`, `coordinator.ts`, `temp.ts`, and `backend.test.ts`.
- **Independent verification:** Reviewed M2 code paths and M3 changes. The committed M2 progress ledger reports 16 unit and 25 integration tests passing, including malformed archives, partial-client disconnect, queue capacity, worker failure, timeout and interrupted-job recovery. Relevant integration assertions check temporary-file removal and capacity release. No new tests were run specifically for this review.
- **Outcome:** Accepted the bounded single-instance architecture and narrow cleanup policy. Kept the existing safeguards; the production indexer was connected in the planned M3 implementation. No separate correction or refactor was attributed to Code0.
- **Reference:** [M2 commit](https://github.com/KiranKasula24/Atlas/commit/25da747ee87e812fa19e174c2c9042d1242a5685).

## Activity C — Graph direction, circular dependencies and change impact

- **Stage:** After M3, December 18, 2026.
- **Tool use:** Read-only CodeZero repository investigation; the supplied interaction reports eight CodeZero searches and 14 files read.
- **Task:** Trace production indexing and persistence into graph construction, explain Tarjan SCC and reverse BFS, and predict the result for `src/a.ts` in the authored production ZIP integration fixture.
- **Observed findings:** Edges point from importer to imported file. `readGraph()` builds incoming/outgoing adjacency lists, Tarjan identifies strongly connected components including self-loops, and reverse BFS traverses incoming edges, excludes the target and reconstructs shortest paths. CodeZero correctly predicted three potential dependents: `b.ts` (distance 1), `c.ts` (distance 2), and `c.test.ts` (distance 3), including one potential test file. It identified the circular group `[a.ts, b.ts]`. Its defensive observation was that `readGraph()` ignores dangling edges; this can conceal corruption if normal persistence invariants are bypassed.
- **Independent verification:** Manually derived the fixture edges and paths, inspected `static-analysis.ts`, `index-archive.ts`, `persist-index.ts`, `read-graph.ts`, `graph.ts`, `analysis.routes.ts`, and `backend.test.ts`. Expected counts were 3 total, 1 direct, 2 transitive, 1 potential test. The committed integration assertions match the totals, distance-2 path and circular group. The M3 ledger reports 15 focused unit tests and 8 filtered MongoDB integration tests passed, followed by two targeted regression tests. No additional test execution is claimed.
- **Outcome:** Confirmed the existing graph direction and algorithm semantics. Retained the shared graph implementation and documented the defensive corruption concern rather than adding unnecessary infrastructure or a new feature.
- **Reference:** [M3 commit](https://github.com/KiranKasula24/Atlas/commit/ec471658ece486fd7eb5e91f907f93e2b31c3bb6).

## Summary

Three genuine Code0 development activities: database architecture and authorization, ingestion lifecycle, and dependency/impact analysis. Each supplied a codebase-specific understanding or validation of an engineering decision. Independent source inspection and existing recorded test evidence were used rather than repeating entire suites. No fabricated screenshots, test executions, code changes or benchmarks are claimed.

Optional fourth activity: after the frontend browser workflow succeeds, trace one real user action from the React client through Express to MongoDB and verify it against source and browser Network output. Record only if actually performed.
