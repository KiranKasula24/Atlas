# Verification and known gaps

This record distinguishes historical automated checks, developer-reported local execution, source inspection and unrun final acceptance checks. It is not a claim that the entire final tree has passed every gate. Source baseline: [M4 implementation commit](https://github.com/KiranKasula24/Atlas/commit/9dd4cda904cce692af9775c6e198ac263ac976d9), plus the developer's subsequent local verification on December 18, 2026. See [PROGRESS.md](PROGRESS.md) for the detailed historical commands and [CODE0_EXPERIENCE.md](CODE0_EXPERIENCE.md) for Code0 review evidence.

## Recorded results by milestone

| Stage | Result | Scope / provenance |
| --- | --- | --- |
| [M0](https://github.com/KiranKasula24/Atlas/commit/62fdeaa96b89dd28653ef4d22af15ca4fb3dc166) | Passed | Main fixture: 11 source files, 12 edges; no-config fixture: 2 files, 1 edge; host filesystem fallback trap. |
| [M1](https://github.com/KiranKasula24/Atlas/commit/34d73a8209416859f31fd2342cc63fac8f0fb2df) | Passed | 3 environment unit tests, 13 real MongoDB integration tests; lint, formatting, typecheck, build and spike. |
| [M2](https://github.com/KiranKasula24/Atlas/commit/25da747ee87e812fa19e174c2c9042d1242a5685) | Passed | 16 unit and 25 integration tests (including 13 database tests); compiled server readiness smoke, lint, formatting, typecheck, spike. |
| [M3](https://github.com/KiranKasula24/Atlas/commit/ec471658ece486fd7eb5e91f907f93e2b31c3bb6) | Focused gate passed | 15 affected unit tests, 8 filtered real MongoDB integration tests (6 unrelated backend cases skipped), 2 additional targeted regression tests. Lint/format/typecheck/build and production-parser spike passed. |
| M4 local run (Dec 18) | Build passed | Client strict typecheck; complete server and client build; Vite 8.4.4 transformed 3,534 modules and completed build in 21.38 s. Formatting ran. One ESLint unused-import error remained in the supplied lint output. |
| M4 local execution (Dec 18) | Startup verified; website reported working | Vite on 127.0.0.1:5173; MongoDB 8.0.34 listening on 127.0.0.1:27017; TCP probe succeeded; Express log `Atlas listening` on port 3000. The developer reported that the website was working. Individual browser acceptance outcomes were not supplied. |

Test counts overlap across milestones and are not additive. These are historical observed runs, not a new independent execution of the entire current repository. M1 and M2 npm installs reported zero vulnerabilities at those stages; the M4 dependency tree changed, so these are not final audit results.

## M4 local commands and results

The developer used the cached Node 24.24.0 executable and npm CLI 11.10.0 because the system Node was previously 20.19.5. The equivalent commands on an active Node 24 installation are:

| Command | Observed result |
| --- | --- |
| `npm ls dompurify --all` | Client direct `3.5.0`; Monaco transitive `3.4.17`. |
| `npm run typecheck -w @atlas/client` | Passed, no TypeScript errors reported. |
| `npm run build` | Both server TypeScript compilation and Vite production build passed. |
| `npm run format` | Completed. |
| `npm run lint` | Failed with one `@typescript-eslint/no-unused-vars`: `LoadingState` in `client/src/features/explorer/file-browser.tsx`. Removal was instructed; a subsequent successful lint output is not available. |
| `npm run dev` | Started on fixed loopback port 5173. Initially API proxy requests failed because Express was not running. |
| `npm start` | Initially `STARTUP_FAILED`; resolved after local MongoDB startup and environment configuration. Express reported port 3000 listening. |

Vite produced a chunk-size warning, not a failed build. Its observed minified initial JS chunk was 529.14 kB (166.45 kB gzip); the separately loaded Monaco source-viewer chunk was 2,787.75 kB (715.09 kB gzip). These are build artifacts from one local run, not runtime performance measurements. Editor and graph components are lazy-loaded.

## Automated coverage

| Concern | Coverage recorded in source / milestone results |
| --- | --- |
| Environment validation | Required MongoDB settings, canonical origin, session secret and port; invalid values rejected. |
| Persistence | Real MongoDB indexes, uniqueness, case-sensitive paths, projections, scoped queries, timestamps, directed edge uniqueness, deletion and session TTL definition. |
| Authentication | Registration/login/logout, bcrypt storage, session regeneration/persistence/expiry, secure cookie with configured proxy, origin and rate-limit checks. |
| Hostile ZIPs | Unsafe paths, malformed archives, limits and invalid entries; stream cancellation and temporary-file cleanup. |
| Queue and recovery | One active reservation per owner, global bounded admission, worker timeout/failure, shutdown, interrupted import recovery and stale-upload cleanup. |
| Static analysis | All agreed JS/TS extensions; aliases, supporting-file imports, diagnostic classification, syntax evidence and virtual-only resolution. |
| Graph algorithms | Circular and disconnected components, self-loops, deterministic shortest paths, root exclusion, 1,500-node chain, neighborhood node/edge caps. |
| End-to-end API | Real authored ZIP → worker → MongoDB → ready → source, literal/symbol search, graph, architecture, impact and deletion. |
| Isolation | Cross-owner rejection on all six analysis endpoints; repository-scoped file access. |
| Duplicate and failure integrity | Same-owner duplicate reuse, simulated competing ready publication, failure after file insertion, redundant/partial child cleanup. |

Refer to `server/tests/unit/analysis.test.ts`, `server/tests/unit/archive.test.ts`, `server/tests/unit/env.test.ts`, `server/tests/integration/database.test.ts`, `server/tests/integration/backend.test.ts` and `scripts/spike/` for exact assertions. Test fixtures deliberately inject failures where appropriate; they do not indicate real-world incidents.

## Final acceptance checklist

Run only outstanding checks once after the final fixes; update this table with date, command, exit status and actual output. Do not turn unchecked cases into passing results without evidence.

| Check | Status at documentation preparation |
| --- | --- |
| Remove unused `LoadingState` import; lint and format check | Pending confirmation |
| Clean `npm ci` from final lockfile in a separate clone | Pending |
| Review `npm ls dompurify --all` and `npm audit --omit=dev` | Pending; existing transitive version discrepancy must be assessed rather than blindly overridden |
| Final root typecheck, build, server unit/spike and integration checks | Pending final regression; earlier stage results above |
| Register, sign out, sign in | Not individually recorded |
| Import authored demo ZIP, observe Ready and real counters | Not individually recorded |
| Compare 7 indexed files, 5 edges, 1 circular group and diagnostics | Not individually recorded |
| Read source, symbol/content search and source-line jumps | Not individually recorded |
| Graph directions and depth; impact 3 / 1 / 2 / 1 | Not individually recorded |
| Duplicate reuse and deletion | Backend tested; final browser result not individually recorded |
| Cross-account isolation | Backend tested; optional browser confirmation pending |
| Reopen snapshot and refresh nested route | Backend reopen tested; browser refresh not individually recorded |
| Express built client at origin :3000 (login, editor worker and graph) | Static serving implemented; end-to-end browser/CSP confirmation pending |
| Mobile width, horizontal overflow, panel/navigation usability | Responsive code implemented; visual verification pending |
| Final screenshots or demo video | Media not supplied |
| Git review for credentials, uploads and unrelated generated artifacts | Pending |

## Final verification commands

From the repository root using Node 24 and a dedicated test MongoDB instance configured in `.env.test`:

```sh
npm ci
npm run lint
npm run format:check
npm run typecheck
npm run build
npm test
npm run test:spike
npm run test:integration
npm audit --omit=dev
```

For an already installed development tree, do not unnecessarily reinstall or rerun successful checks before addressing actual failures. Prefer a clean separate clone for the reproducibility check. Do not use the normal development database as an integration test deployment. Record audit advisories with actual affected package/path and applicable mitigation; do not claim zero advisories without the final output.

## Current known constraints

- One server instance owns the ingestion queue, rate limits and restart recovery; distributed deployment is not implemented.
- Indexing is static and bounded, not full semantic module resolution or runtime impact prediction. Shadowed `require` can create false edges; computed imports and inherited/bundler configurations may not resolve.
- Search scans retained source. Dense graphs, maximum-size imports and simultaneous expensive analysis requests have not been benchmarked.
- Filename filtering is heuristic; no secret scanning guarantee. Worker threads are not a security sandbox.
- Local development MongoDB was unauthenticated and loopback-bound. Never expose that database. Public deployment and independent security audit are not claimed.
- M4 clean dependency resolution and full final regression are pending in the available evidence. The direct and transitive DOMPurify versions differ; assess the actual dependency graph and audit result.
