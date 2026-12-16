# Progress and decision ledger

Status: planning pack prepared. No application code, parser feasibility, database integration, UI, tests, benchmarks, deployment or Code0 activities have been executed by this pack. Update after each approved stage; never mark unrun checks passing.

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
Not started. Next action: read START_HERE.md, run approved preflight with Codex, validate parser and check Code0 access. No frontend or production API work.
