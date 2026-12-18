## Decisions at planning

- Atlas chosen; narrow JS/TS static analysis, supporting text files view/search and literal import targets; no runtime execution, all-language analysis, AI runtime, or feature tracing claims.
- One shared graph powers Overview architecture, Explore, Impact; four pages plus auth.
- ZIP import, immutable snapshots, and owner-isolated data. Public GitHub URL import was excluded in the approved M3 scope.
- Node 24 LTS, TypeScript strict, npm workspaces, modular Express/Mongoose backend. Sessions stored in Mongo instead of JWT; same-origin deployment; explicit origin protection.
- Worker and bounded queue for CPU analysis; Mongo readiness gate and recovery, single instance. Limits in TECHNICAL/SECURITY.
- M0 preflight before database, then M1 database → M2/M3 backend → branding stop → M4 frontend → M5 submission.
- Tests at major checkpoints, genuine Code0 interactions, human-approved Git commits.

## M0

**Verified on 2026-12-17.** Added strict TypeScript M0 tooling, a read-only virtual compiler host, two authored fixtures and a deterministic assertion script under `scripts/spike/`. Added the root manifest, npm lockfile and a dependency ignore rule. Updated the README and technical design with reproducible setup and the verified resolution contract. Application implementation starts in later stages.

**Environment and choices.** Preflight found clean `main` tracking `origin/main`, Git 2.49.0.windows.1, active Node v20.19.5 and npm 11.10.0. The first sandboxed npm version command failed with `EPERM` accessing the user directory, then succeeded with permission. The local NVM inventory lacked Node 24. The spike used npm's cached Node v24.24.0 for the final install and checks without switching the system runtime. TypeScript 6.0.3 declares Node >=14.17 and exposes the JavaScript Compiler API. Microsoft documents that TypeScript 7.0 ships without that API. Node declarations 24.19.5 and their transitive `undici-types` 7.24.6 are locked with the compiler. [Node release schedule](https://nodejs.org/en/about/previous-releases) · [TypeScript 6.0.3 release](https://github.com/microsoft/TypeScript/releases/tag/v6.0.3) · [TypeScript 7.0 API status](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/#running-side-by-side-with-typescript-60)

**Verification.** With Node 24 active, the portable commands are `npm ci` and `npm run test:spike`. On this Windows machine the final run invoked the npm CLI directly because the installed `npm.cmd` shim starts its sibling Node 20 executable. The shim-based clean install succeeded with an engine warning before the direct invocation resolved it.

```powershell
npm.cmd exec --yes --package=node@24.24.0 -- node C:\nvm4w\nodejs\node_modules\npm\bin\npm-cli.js ci
npm.cmd exec --yes --package=node@24.24.0 -- node C:\nvm4w\nodejs\node_modules\npm\bin\npm-cli.js run test:spike
```

- Clean install exited 0, added three packages and reported zero vulnerabilities in npm's audit output.
- Gate exited 0. `tsc -p scripts/spike/tsconfig.json` passed strict type checking. The fixture script printed `M0 PASS: 11 source files, 12 edges, no host filesystem fallback` and `No-config fixture PASS: 2 source files, 1 edge`.
- Checked exact symbols, import/export evidence and coordinates. For example, `PublicShape` is a named export at 4:24 and `./types.js` at 3:28 is a type-only reference to `app/types.ts`. A second reference to that target contributes evidence to the same edge. `@lib/value` resolves to `app/local/value.ts` inside `app/` and `shared/value.ts` from the root. The first test run caught the nested config directory being lost when converting options directly, which was fixed by using the config parser with an allowlisted input.
- `./missing` and `@lib/missing` stayed unresolved, `react` was classified as external-or-unresolved, and the computed import had no target. An invalid config and an unsupported `extends` each produced the expected fallback warning. The malformed source produced TS1109 at 2:23 while retaining its relative import edge. Case mismatches, out-of-root relative lookups and imports of disk-only files remained unresolved. The gate would fail on compiler host-system access.

**Limits and follow-up.** See [TECHNICAL.md](TECHNICAL.md) for config, syntax and resolution coverage. Scale benchmarks, full extension coverage and a real MongoDB connection check remain unrun. `Get-Service -Name MongoDB -ErrorAction SilentlyContinue` and `Get-Command mongod,mongosh -ErrorAction SilentlyContinue` returned no matches on this machine. M1 needs an isolated local Mongo database or a separate Atlas test database. Keep the connection URI outside Git. M1's gate requires strict type checking, lint, and real Mongo integration checks for uniqueness, read/write, deletion and isolation.

**Code0.** Kiran can open the Atlas workspace in VS Code, sign in to Code0, verify that it can index the workspace and open the Code Graph for `scripts/spike/check.ts` or confirm it can connect to Codex. Check that the extension shows the Atlas workspace and, if the graph appears, compare the fixture import with the source and the gate output. This is an access check. Checkpoint A after M1 is the first planned evidence activity. No Code0 observations have been verified.

**Proposed commit** `test(indexer): validate static analysis feasibility`.

## M1 — foundation and database

The stage started from clean `main` at committed M0 revision `62fdeaa` on 2026-12-17. The root npm workspace now includes `@atlas/server`, separate strict NodeNext build and test type checking, ESLint, and Prettier. The root manifest and lockfile retain the M0 spike and its existing compiler pin.

Added Zod environment validation, connection-scoped Mongoose models, explicit index initialization and connection teardown. The four models are organized by feature. The session collection has an expiry TTL index and a 24-hour store configuration for M2. The schema limits, query projections, index keys and M2/M3 service invariants are recorded in [TECHNICAL.md](TECHNICAL.md#m1-database-foundation). Unit tests verify environment validation. The integration suite exercises real MongoDB with test-only URI configuration, generated database names and guarded cleanup.

**Dependency choices.** Node 24.24.0 and npm 11.10.0 were used with TypeScript 6.0.3 and Node declarations 24.19.5 retained from M0. Mongoose 9.13.6 (MongoDB driver 7.9.1, BSON 7.4.0) supplies persistence and Zod 4.6.7 validates environment configuration and email syntax. ESLint 10.17.0 and typescript-eslint 8.76.0 lint the server, Prettier 3.10.3 formats workspace sources, and Vitest 5.1.2 (Vite 8.4.4) runs tests. These package engines and the TypeScript parser's supported versions are compatible with the chosen runtime. The workspace has one lockfile. [npm workspace behavior](https://docs.npmjs.com/cli/v11/using-npm/workspaces/) · [TypeScript NodeNext](https://www.typescriptlang.org/docs/handbook/modules/reference.html#node16-nodenext) · [Mongoose 9.13.6](https://github.com/Automattic/mongoose/releases/tag/9.13.6) · [typescript-eslint compatibility](https://typescript-eslint.io/users/dependency-versions/) · [Node 24 environment-file support](https://nodejs.org/download/release/v24.17.0/docs/api/cli.html)

**Database setup.** Initial preflight found Node v20.19.5 active and Git 2.49.0.windows.1. Node 24 was run through npm's temporary binary, with no system runtime switch. The Docker daemon was unavailable and no MongoDB service or shell was found. Verification used the official portable MongoDB Community 8.0.34 binary with a fresh temporary data directory and loopback-only binding. No external accounts or credentials were needed. The temporary server was stopped after the integration command. The README documents how to reproduce this with a dedicated test deployment. [MongoDB Windows ZIP setup](https://www.mongodb.com/docs/v8.0/tutorial/install-mongodb-on-windows-zip/)

**Verification.** The commands below record the final Windows runs. On a machine with Node 24 active, use the corresponding root `npm` commands. The port shown belonged to this run's temporary MongoDB instance.

```powershell
$atlasNode = npm.cmd exec --yes --package=node@24.24.0 -- node -p process.execPath
$atlasNpmCli = 'C:\nvm4w\nodejs\node_modules\npm\bin\npm-cli.js'
$env:Path = "$(Split-Path -Parent $atlasNode);$env:Path"
& $atlasNode $atlasNpmCli ci
& $atlasNode $atlasNpmCli run format
foreach ($atlasCheck in @('lint', 'format:check', 'typecheck', 'build', 'test', 'test:spike')) {
  & $atlasNode $atlasNpmCli run $atlasCheck
}
$env:MONGODB_TEST_URI = 'mongodb://127.0.0.1:61886/unused_uri_database'
& $atlasNode $atlasNpmCli run test:integration
git diff --exit-code HEAD -- scripts/spike
git -c core.safecrlf=false diff --check
```

| Check                                                | Observed result                                                                                                                                        |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm ci`                                             | Exit 0, 148 packages added, 150 audited, zero vulnerabilities reported by npm                                                                          |
| `npm run lint`, `format:check`, `typecheck`, `build` | Exit 0 for each                                                                                                                                        |
| `npm run test`                                       | 3 environment unit tests passed                                                                                                                        |
| `npm run test:integration`                           | 13 integration tests passed on MongoDB 8.0.34                                                                                                          |
| `npm run test:spike`                                 | Main fixture passed with 11 source files and 12 edges, no-config fixture passed with 2 source files and 1 edge. Host filesystem fallback checks passed |
| Git checks                                           | M0 spike files match the committed version and the tracked diff passes the whitespace check                                                            |

The integration suite verified connection and disconnection, persistence and timestamps, validation, unique email and ready snapshots per owner, cross-owner uniqueness isolation, case-sensitive file paths, directed edge uniqueness, and forward and reverse index definitions. It also checked owner/repository query predicates, default and explicit projections, BSON size bounds, scoped deletion, the session TTL definition and guarded test database cleanup that preserves a sibling database. The URI's database path was overridden by the generated test database name. Early strict checks caught widened test enums and missing timestamp types with the hash serialization transform. The final strict check passed after narrowing literals and declaring the user timestamp fields explicitly.

**Remaining work.** M2 must wire readiness and shutdown into the server process, connect the session adapter and enforce authenticated owner predicates and lifecycle transitions. M3 must validate same-repository dependency endpoints and maintain aggregate counts, archive/content hashes and omission metadata at ingestion time. The tests verify the TTL index definition. Session behavior and HTTP authorization have their own later gates. Public API contracts remain planned.

**Code0 checkpoint A.** Open the Atlas workspace in Code0. Ask it to trace the four models from `initializeDatabase` and show where user ownership becomes repository scope for files and dependency edges. Ask which checks the unique indexes enforce and which owner checks belong in future service queries. Compare the answer against the actual model/index declarations and run `npm run test:integration` on the dedicated test deployment. Confirm the same-owner ready duplicate gives MongoDB code 11000, the second owner's identical snapshot persists, and a cross-owner repository lookup returns no record. Record only observations you can verify in [CODE0_EXPERIENCE.md](CODE0_EXPERIENCE.md).

**Proposed commits.**

- `chore: initialize server workspace and tooling` for workspace manifests and scaffolding, tool dependencies and config, and the corresponding root lockfile entries.
- `feat(db): define repository index and account models` for database dependencies and lockfile additions, environment settings, lifecycle and models, tests and usage documentation.

## M2 — backend foundation, authentication and ingestion

Started on 2026-12-18 from clean `main` at approved M1 commit `34d73a8`. Added the Express app and server entry points, safe HTTP middleware, Mongo-backed authentication, owner-scoped repository routes, bounded ZIP handling, and restart recovery. The M0 spike and M1 model files were kept intact. Configuration adds `APP_ORIGIN`, `SESSION_SECRET`, `PORT`, and an exact `TRUST_PROXY_IP` for HTTPS proxy deployments.

**Dependency setup.** The root lockfile pins Express 5.3.0, express-session 1.19.0, connect-mongo 6.0.0, bcrypt 6.0.0, Helmet 9.0.0, express-rate-limit 8.7.6, Pino 10.4.0, Multer 2.5.0, yauzl 3.4.0 and test-only Supertest 7.3.2 and declarations. Mongoose and Zod remain pinned at their M1 versions. Multer 2.5.0 includes the October multipart security fixes. The ZIP reader verifies CRC explicitly because yauzl supplies the value and verifies expanded size separately. [Express 5.3.0](https://github.com/expressjs/express/releases/tag/v5.3.0) · [Multer security release](https://expressjs.com/en/blog/2026-10-31-security-releases/) · [yauzl ZIP checks](https://github.com/thejoshwolfe/yauzl#limitations) · [Pino 10.4.0 redaction](https://github.com/pinojs/pino/blob/v10.4.0/docs/redaction.md)

**Stage decisions.** Admission reserves capacity before parsing multipart input, including uploads still in progress. The worker validates and hashes the archive. The coordinator records real discovery and skip counts, then records `INDEXER_UNAVAILABLE` for a valid ZIP because the M3 hook is disconnected. Failed records stay visible for status and occupy repository slots. Repository deletion, ready snapshot reuse, full analysis and benchmark verification remain M3 work. **GitHub URL import is deferred for explicit scope approval.** Upstream adapter integration and GitHub smoke checks were outside the implemented scope and were unrun.

**Verification environment.** The machine's active Node was 20.19.5. The checks used the temporary Node 24.24.0 runtime, npm 11.10.0 and Git 2.49.0.windows.1. A fresh loopback MongoDB Community 8.0.34 instance used a temporary data directory and generated test databases. The first integration pass surfaced a fixture exhausting the real registration rate limit before validation assertions. The tests now isolate the validation bucket and verify throttling separately. Shutdown was hardened to wait for all reserved uploads as well as worker jobs.

**Final checks.** On a machine with Node 24 active, use the corresponding root npm commands. On this Windows machine the npm CLI was invoked directly with the cached Node 24 binary because the global npm shim binds Node 20. The MongoDB port below was allocated for the temporary test instance.

```powershell
$atlasNode = npm.cmd exec --yes --package=node@24.24.0 -- node -p process.execPath
$atlasCli = 'C:\nvm4w\nodejs\node_modules\npm\bin\npm-cli.js'
$env:Path = "$(Split-Path -Parent $atlasNode);$env:Path"
& $atlasNode $atlasCli ci
& $atlasNode $atlasCli run format
foreach ($atlasCheck in @('lint', 'format:check', 'typecheck', 'test', 'test:spike')) {
  & $atlasNode $atlasCli run $atlasCheck
}
$env:MONGODB_TEST_URI = 'mongodb://127.0.0.1:58883/unused_uri_database'
$env:NODE_ENV = 'test'
& $atlasNode $atlasCli run test:integration
```

| Check                                                       | Observed result                                                                                                                                                                                                 |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`                                                    | Exit 0. Installed 290 packages, audited 292, and npm reported zero vulnerabilities                                                                                                                              |
| `npm run lint`, `npm run format:check`, `npm run typecheck` | Exit 0 for each                                                                                                                                                                                                 |
| `npm run test`                                              | 16 tests passed across environment and ZIP suites                                                                                                                                                               |
| `npm run test:integration`                                  | Its production `npm run build` passed. All 25 tests passed on MongoDB 8.0.34, including the 13 M1 database tests                                                                                                |
| `npm run test:spike`                                        | Both original fixtures and the host filesystem trap passed. The main fixture still has 11 source files and 12 edges, and the no-config fixture has 2 files and 1 edge                                           |
| `npm start`                                                 | Booted the compiled server against a separate smoke database on the temporary MongoDB instance. `GET /api/v1/health` returned 200, and the process exited 0 after the smoke harness invoked its SIGTERM handler |

The integration tests used the compiled ZIP worker for actual validation, exercised a partial upload over a real loopback HTTP connection, and used controlled test doubles to exercise the coordinator's worker timeout and failure paths. Tests covered bcrypt storage, session regeneration/persistence/expiry/logout, the secure-cookie setting through the configured trusted hop, two-owner access, validation and origin errors, rate and capacity limits, upload limits and cleanup, and interrupted jobs. The temporary MongoDB process was stopped after the tests and startup smoke.

**Code0 checkpoint B.** Ask Code0 to trace the ZIP upload from `POST /api/v1/repositories/import` through reservation, multipart streaming, worker termination, and failure cleanup. Ask it to identify an exit that could leak a temporary file or keep an owner's slot reserved. Verify the identified path against the actual code and run `npm run test:integration`. Compare the partial-client-disconnect and malformed archive cases with observed ZIP directory cleanup and released slots. For one accepted invalid archive, verify that the status endpoint exposes a safe failure code while files and dependencies stay empty. Record the observed Code0 result and independent verification in the [evidence ledger](CODE0_EXPERIENCE.md).

**Proposed commits.**

- `feat(auth): add database-backed sessions and protected routes` for the Express foundation, session/authentication routes, environment configuration, and the shared manifests and complete root lockfile.
- `feat(ingestion): implement bounded repository imports and job lifecycle` for ZIP handling, coordinator and repository intake/status methods, worker and startup recovery wiring, plus ingestion tests and documentation.

Approval is required before M3. Its gate adds real indexing, published snapshots, analysis APIs, and the documented end-to-end ZIP verification on MongoDB.

## M3 — production indexing and backend APIs

Started from clean `main` at approved M2 revision `25da747`. ZIP is the sole supported import method for v1. The earlier GitHub import proposal is superseded.

**Implementation.** The archived M0 fixture command now imports the same virtual TypeScript parser as the production worker. The worker analyzes one source file at a time and sends batches of up to eight files. The parent maps paths to IDs within the snapshot, inserts files and edges in bounded batches, and publishes ready after persistence. The upload hash supports immediate same-owner reuse. A competing ready transition records the winning snapshot ID and removes partial rows from the duplicate. Deletion removes ready or failed snapshots, with startup recovery for interrupted jobs and deletes. File tree, source, literal search, bounded graph, architecture, and reverse impact APIs enforce ownership and readiness. Graph queries use directed adjacency lists, Tarjan strongly connected components, and deterministic reverse BFS.

**Dependencies and environment.** TypeScript stayed at 6.0.3 and became a runtime dependency of the server workspace. The offline lockfile refresh exited 0. No package versions were changed. Checks used Node 24.24.0 through the cached npm binary, npm 11.10.0, Git 2.49.0.windows.1, and fresh loopback MongoDB Community 8.0.34 test instances. Test databases were generated and guarded before cleanup.

**Commands.** The Windows run used the cached Node executable because the system npm shim uses Node 20. On a machine with Node 24 active, use the equivalent root npm commands.

```powershell
$atlasNode = npm.cmd exec --yes --package=node@24.24.0 -- node -p process.execPath
$atlasCli = 'C:\nvm4w\nodejs\node_modules\npm\bin\npm-cli.js'
$env:Path = "$(Split-Path -Parent $atlasNode);$env:Path"
& $atlasNode $atlasCli install --package-lock-only --ignore-scripts --offline
& $atlasNode $atlasCli run format
foreach ($atlasCheck in @('lint', 'format:check', 'typecheck', 'build', 'test:spike')) {
  & $atlasNode $atlasCli run $atlasCheck
}
& $atlasNode node_modules/vitest/vitest.mjs run --root server tests/unit/analysis.test.ts tests/unit/archive.test.ts
$env:NODE_ENV = 'test'
$env:MONGODB_TEST_URI = 'mongodb://127.0.0.1:63418/unused_uri_database'
& $atlasNode node_modules/vitest/vitest.mjs run --root server tests/integration/backend.test.ts -t 'indexes a production ZIP|cleans redundant rows|cleans persisted files|cleans malformed|reserves one job|fails timed-out|recovers interrupted|unlinks a partially'
```

**Observed results.** Lint, format check, strict type check and build passed. Both M0 fixtures and the filesystem fallback trap passed. The affected analysis and ZIP unit suites passed 15 tests. Eight filtered MongoDB integration tests passed and six unrelated backend tests were skipped. The production fixture checked a ready ZIP snapshot, exact dependency evidence, a circular group, shortest impact paths, cross-owner rejection, same-owner reuse, reopen and deletion. The integration tests also exercised a real duplicate-key race, failure after file insertion, ZIP and upload failure cleanup, shutdown, timeout and startup recovery.

After the route review, the three affected TypeScript files were formatted and the server compilation and two targeted regression tests passed. This confirmed the documented default search page size and strict query handling on the ZIP routes without repeating the full gate.

```powershell
& $atlasNode node_modules/prettier/bin/prettier.cjs --write server/src/modules/analysis/analysis.routes.ts server/src/modules/repositories/repository.routes.ts server/tests/integration/backend.test.ts
& $atlasNode node_modules/typescript/bin/tsc -p server/tsconfig.json
$env:MONGODB_TEST_URI = 'mongodb://127.0.0.1:49667/unused_uri_database'
& $atlasNode node_modules/vitest/vitest.mjs run --root server tests/integration/backend.test.ts -t 'indexes a production ZIP|cleans malformed'
```

**Limits and unrun checks.** Analysis reports syntactic module evidence. It can misidentify shadowed `require` calls and has bounded symbol, diagnostic and reference evidence. Content search scans retained text and does not use a search index. One service instance owns admission and recovery. Graph and search performance at repository scale, the manual public-repository ZIP smoke, and unaffected full M1/M2 suites were outside the focused M3 run. GitHub URL tests are out of scope.

**Code0 checkpoint C.** Ask Code0 to trace edge direction from the worker to the persisted graph and predict the impact of selecting `src/a.ts` in the authored integration fixture. Verify independently that `src/a.ts` and `src/b.ts` form one circular group, and that `src/c.ts` reaches the target via `src/b.ts` at distance two. The result excludes the target itself. Compare the findings with the filtered ZIP-to-API test and record only observations you reproduced in [CODE0_EXPERIENCE.md](CODE0_EXPERIENCE.md).

Proposed commit `feat(analysis): complete repository indexing and intelligence APIs`. M4 awaits approval and Atlas branding direction.
