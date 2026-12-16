# Progress and decision ledger

Status: M0 technical feasibility verified. M1 awaits approval. Code0 access is pending human confirmation.

## Decisions at planning
- Atlas chosen; narrow JS/TS static analysis, supporting text files view/search and literal import targets; no runtime execution, all-language analysis, AI runtime, or feature tracing claims.
- One shared graph powers Overview architecture, Explore, Impact; four pages plus auth.
- ZIP mandatory, GitHub convenience; stored immutable snapshots, owner-isolated data, no external API needed for core.
- Node 24 LTS, TypeScript strict, npm workspaces, modular Express/Mongoose backend. Sessions stored in Mongo instead of JWT; same-origin deployment; explicit origin protection.
- Worker and bounded queue for CPU analysis; Mongo readiness gate and recovery, single instance. Limits in TECHNICAL/SECURITY.
- M0 preflight before database, then M1 database → M2/M3 backend → branding stop → M4 frontend → M5 submission.
- Tests at major checkpoints, genuine Code0 interactions, human-approved Git commits.

## Stage record template
- Stage ID/status (not started / in progress / verified / blocked):
- Actual implementation and changed files:
- Decisions/deviations and user approval if required:
- API/model/index/env/dependency changes (update respective docs):
- Verification commands and exact results (include skipped/blocked):
- Known limitations and remaining risks:
- Code0 activity reference if applicable (human verified only):
- Suggested commit message; actual hash after approval:
- Next stage and acceptance gate:

## Benchmark record template
- Date/runtime/OS/CPU/RAM/DB location:
- Fixture generation parameters and file/edge counts:
- Command, runs and measurement method:
- Actual indexing duration, memory, traversal/search latency:
- Correctness checks, caveats and resource-limit results:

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
