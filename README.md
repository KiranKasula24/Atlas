<p align="center"><img src="client/public/atlas-moth.png" alt="Atlas moth" width="112"></p>

<h1 align="center">Atlas</h1>
<p align="center"><strong>Repository Intelligence Workspace</strong><br>Understand before you change.</p>
<p align="center">MongoDB · Express · React · Node.js · TypeScript</p>

Atlas is a full-stack MERN application for exploring unfamiliar JavaScript and TypeScript repositories. Import a ZIP snapshot, inspect source and module dependencies, identify circular dependency groups and trace the files that could be affected by a proposed change. The application is an independent project developed for the Frigga Cloud Labs Software Developer Intern assessment; Code0 was used during development, not as a runtime dependency.

## Problem and solution

Understanding an unfamiliar repository requires more than locating a file. Developers need to know what it imports, what depends on it, which modules are tightly connected and why a change might affect other files. Manually tracing imports across folders is repetitive and error-prone, particularly when aliases, re-exports and cycles are involved.

Atlas turns a bounded ZIP archive into a persistent, searchable snapshot of static source evidence. It combines compiler-based analysis with graph algorithms and an interactive interface. Every internal dependency is derived from a resolved source reference; impact results include an explanation path rather than an unexplained score. Atlas does not execute imported code or require an LLM, package installation inside the repository, or external analysis services.

## Features

| Feature | What Atlas provides |
| --- | --- |
| Private workspace | Register, sign in and sign out using MongoDB-backed sessions. Repository access is scoped to the authenticated owner. |
| Repository library | Import, reopen and delete immutable ZIP snapshots, view job status and reuse an identical ready snapshot owned by the same account. |
| Asynchronous ingestion | Bounded uploads, archive validation, background worker analysis, actual indexed counters and safe failure/recovery states. |
| Static indexing | JavaScript/TypeScript AST extraction of supported declarations, export markers and module references; line/column evidence, internal module resolution and diagnostics. |
| Repository overview | Indexed file, physical source-line, internal edge and symbol counts; language distribution; incoming/outgoing dependency hotspots; circular dependency groups and diagnostic details. |
| Explorer | Navigable file tree, literal path/symbol/content search, read-only syntax-highlighted source, symbols and import evidence with line navigation. |
| Dependency graph | Interactive, directed file graph with automatic layout, zoom, pan, file selection, direction and depth controls, truncation indicators and a list alternative. |
| Change impact | Direct and transitive dependents, shortest explanation paths, potential test-file identification and a bounded nearby-dependents graph. |
| Responsive interface | Light theme, collapsible navigation, resizable desktop explorer, tablet details sheet and mobile tabs; loading, empty and error states. |

### Supported input

- **Structural analysis:** `.js`, `.jsx`, `.mjs`, `.cjs`, `.ts`, `.tsx`, `.mts`, `.cts`. Supports static imports, export-from, literal dynamic imports and simple syntactic `require()` calls. Type-only references are flagged.
- **Text viewing/search:** allowlisted HTML, CSS and preprocessors, JSON/JSONC, Markdown, YAML, SVG as plain text, XML, TOML, common configuration files and selected other languages (e.g. Python, Java, Go, SQL). These files are not structurally parsed; retained supporting files may be exact literal import targets.
- **Resolution:** relative paths, extension/index resolution, `.js` references to TS sources, nearest supported `tsconfig.json`/`jsconfig.json` with `paths` and `baseUrl`. Unresolved/computed/unknown references become diagnostics instead of invented internal edges.

ZIP is the only import method in v1. Generated output, dependency directories, lockfiles, known sensitive filenames, unsupported formats and oversized individual files are excluded or skipped. Aggregate limit violations and unsafe ZIPs fail the import. See [coverage and limitations](docs/USER_GUIDE.md#coverage-and-limitations).

## Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, shadcn/ui, Radix UI, React Router, TanStack Query, Lucide |
| Visualisation | React Flow, Dagre, Recharts, Monaco Editor (local assets/workers) |
| Backend | Node.js 24 LTS, Express, TypeScript (strict), Zod, Multer, yauzl, Node worker threads |
| Indexing | TypeScript Compiler API, restricted virtual filesystem, SHA-256 |
| Persistence and authentication | MongoDB, Mongoose, express-session, connect-mongo, bcrypt |
| Reliability and tooling | Helmet, express-rate-limit, Pino, Vitest, Supertest, ESLint, Prettier, npm workspaces |
| Development assistance | Code0 VS Code extension (repository intelligence), Codex (implementation) |

The root lockfile pins the dependency tree. UI fonts are bundled locally (Plus Jakarta Sans and Geist Mono). There is no AI service key needed to run Atlas.

## Architecture

```mermaid
flowchart TD
    UI[React workspace] -->|Same-origin HTTP /api/v1| API[Express API]
    API --> AUTH[Authentication and ownership]
    AUTH --> DB[(MongoDB)]
    API --> Q[Upload reservation and ingestion coordinator]
    Q --> W[Indexing worker: ZIP + virtual AST analysis]
    W -->|Bounded batches / acknowledgments| P[Persistence and publication]
    P --> DB
    API --> A[Repository-scoped analysis queries]
    A --> DB
    A --> G[Directed graph: SCC and reverse BFS]
    G --> A
    A -->|JSON results| UI
```

A modular monolith uses one Node server and one MongoDB deployment. Expensive ZIP parsing and compiler work run in a worker thread; the parent process controls admission, persistence and publication. MongoDB stores immutable snapshots, indexed files, directed dependency records, users and sessions. Ready status is published only after the file and edge writes finish. The frontend retrieves real data through typed API contracts and does not calculate its own competing dependency index.

### Key design decisions

| Decision | Reason |
| --- | --- |
| Restricted virtual filesystem | Resolves supported imports using archive contents only; does not resolve arbitrary host files or run repository code. |
| Worker and acknowledgment-based batches | Keeps CPU-heavy indexing away from the HTTP thread and limits pending result batches. |
| One shared directed graph | Avoids separate inconsistent representations for architecture, explorer and impact. |
| Tarjan strongly connected components | Identifies circular groups, including self-loops, without labelling all connected files circular. |
| Reverse breadth-first search | Finds potential dependents and one deterministic shortest path to the target; excludes the target even in cycles. |
| Immutable ready snapshots | Prevents partially persisted analysis from being presented as complete; duplicate identity is exact ZIP bytes per owner. |
| MongoDB sessions and owner-scoped queries | Keeps authentication server-side and enforces data isolation at API boundaries. |

Traversal costs for BFS and Tarjan are O(V + E) with adjacency lists; sorting, path reconstruction, database reads and serialization add their own costs. See [technical design](docs/TECHNICAL.md) and [API contracts](docs/API.md).

## Quick start

### Prerequisites

- Git, Node.js **24.x** (verified development runtime: 24.24.0), npm (11.10.0 used during verification).
- A running MongoDB Community server (8.0.34 used in verification) or an accessible MongoDB Atlas cloud database.
- A modern browser. No Docker, ngrok, Code0 account or LLM API key is required for application runtime.

### 1. Clone and install

```sh
git clone https://github.com/KiranKasula24/Atlas.git
cd Atlas
node -v
npm ci
```

On Windows PowerShell, use `npm.cmd` in place of `npm` if script execution is blocked. Make sure Node 24 is active in every terminal. See [setup guide](docs/SETUP.md) for Windows and MongoDB details.

### 2. Configure environment

Copy `.env.example` to `.env` (`Copy-Item .env.example .env` in PowerShell, or `cp .env.example .env` on POSIX). Generate a secret:

```sh
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
```

Edit `.env` for the built, same-origin local application:

```dotenv
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27017
MONGODB_DB=atlas
PORT=3000
APP_ORIGIN=http://127.0.0.1:3000
SESSION_SECRET=REPLACE_WITH_GENERATED_SECRET
```

Use your own MongoDB URI if needed. Keep the generated secret and URI private. Start MongoDB before the application; Atlas initializes its models and indexes automatically. Use an isolated database for Atlas, not an existing application database.

### 3. Build and start

```sh
npm run build
npm start
```

Open **http://127.0.0.1:3000**. The built client is served by Express on the same origin. Verify the database connection via `GET http://127.0.0.1:3000/api/v1/health` (expected response: `{"data":{"status":"ok"}}`).

For the Vite development workflow, instead set `APP_ORIGIN=http://127.0.0.1:5173`, start the compiled backend with `npm start`, and run `npm run dev` in a second terminal. Open http://127.0.0.1:5173. Do not interchange `localhost`, `127.0.0.1` or ports in the configured origin. The same-origin built-client route is implemented; consult [verification status](docs/VERIFICATION.md) for what has actually been exercised.

### 4. Try the sample repository

Download [atlas-demo.zip](examples/atlas-demo.zip) from the repository. Register an account, choose **Import ZIP**, and upload the fixture. Wait for **Ready**, then open Overview, Explore and Impact. In Impact select `src/a.ts`.

| Expected fixture result | Value |
| --- | ---: |
| Archive files discovered | 8 |
| Indexed files | 7 |
| Internal edges | 5 |
| Circular dependency groups | 1 (`a.ts`, `b.ts`) |
| Unresolved references | 1 |
| External references | 1 |
| Skipped files | 1 (synthetic `.env`) |
| Potential dependents of `src/a.ts` | 3 (1 direct, 2 transitive; 1 potential test) |

The archive is authored demonstration data, including a non-secret sentinel to demonstrate filename filtering. These are expected results independently derived from the fixture and backend assertions, not measurements from an unreported browser run. Follow the [guided demonstration](docs/USER_GUIDE.md#guided-demonstration) for exact paths and evidence.

## Screenshots and demonstration

The application can be evaluated locally using the setup instructions and supplied sample ZIP. See [the demonstration guide](docs/USER_GUIDE.md#guided-demonstration). No public deployment is required for local evaluation.

### Repository library
![Repository library](docs/screenshots/01-library.png)

### Architecture overview
![Architecture overview](docs/screenshots/02-overview.png)

### Source explorer
![Source explorer](docs/screenshots/03-explorer.png)

### Dependency graph
![Dependency graph](docs/screenshots/04-graph.png)

### Change impact
![Change impact](docs/screenshots/05-impact.png)

## Testing and verification

```sh
npm run lint
npm run format:check
npm run typecheck
npm run build
npm test
npm run test:spike
```

For integration tests, start a **dedicated MongoDB test deployment** and configure `MONGODB_TEST_URI` in the ignored `.env.test` file (see [setup](docs/SETUP.md#integration-tests)). Then run `npm run test:integration`. The tests generate isolated `atlas_test_…` database names and guard database cleanup.

| Verification milestone | Recorded evidence |
| --- | --- |
| M0 parser feasibility | 11-file/12-edge fixture and 2-file/1-edge no-config fixture passed; virtual filesystem fallback trap passed. |
| M1 database | 3 unit and 13 real MongoDB integration tests passed. |
| M2 auth/ingestion | 16 unit and 25 integration tests passed, including M1 database tests. |
| M3 production indexer/APIs | 15 focused unit tests and 8 focused integration tests passed; 2 targeted regression tests passed afterwards. |
| M4 frontend | Client typecheck, complete server/client production build and formatting succeeded; development server and local backend started. One unused-import lint error was reported. |

These results refer to their respective milestone runs and overlap; they must not be added into a total or treated as a fresh final regression. The developer reported the local website working. Detailed browser acceptance checks, clean final installation, dependency audit and final regression results are not yet recorded in the evidence available for this document. See [verification](docs/VERIFICATION.md) for exact commands, results and remaining checks and [progress ledger](docs/PROGRESS.md) for historical evidence.

## Security and reliability

- bcrypt password hashing, regenerated MongoDB-backed sessions, HttpOnly/SameSite cookies, exact Origin checks on unsafe requests, rate limits and strict input validation.
- Every analysis route checks ownership and readiness; child records and graph endpoints remain scoped to the selected snapshot. Private source is not included in ordinary metadata lists.
- Bounded archive expansion, CRC/size checks, safe path validation, excluded sensitive names, no archive extraction into the host filesystem and no imported-code execution.
- Safe error envelopes, request IDs, minimal logs, explicit failure state, cancellation, bounded worker time, partial-data cleanup and interrupted-job recovery.
- Inert source display, local bundled assets, owner-scoped query cache and cache cleanup on sign-out. Worker threads are not a security sandbox; filtering filenames does not guarantee secret removal.

**Local development limits:** maximum 10 MiB compressed ZIP, 50 MiB expanded data, 10,000 entries, 1,500 retained files, 256 KiB per retained file, 10 MiB total retained source, 5 snapshots per owner, 3 admitted jobs and one active indexing worker. The worker deadline is 60 seconds. Graph output is capped at 100 nodes/500 edges and depth 3. See [security](docs/SECURITY.md) and [technical design](docs/TECHNICAL.md) for the complete threat model and controls.

## Code0-assisted development

Code0 was used to investigate actual Atlas source and validate engineering reasoning. Three distinct activities were completed; no Code0-generated fix is claimed without evidence.

| Activity | How Code0 helped | Independent validation / outcome |
| --- | --- | --- |
| A — Database architecture | Traced model relationships, unique indexes, projections and ownership boundaries. | Compared schemas and route predicates; reused recorded DB and authorization tests. Confirmed service-level integrity requirements. |
| B — Ingestion lifecycle | Traced upload, reservation, validation, worker cancellation and cleanup paths. | Compared implementation and failure-path test assertions; retained single-instance admission and narrow cleanup policy. |
| C — Graph analysis | Traced edge direction, SCC detection and reverse BFS; predicted the authored fixture's impact results. | Derived expected paths independently and checked committed assertions. Confirmed the graph design and noted defensive dangling-edge handling. |

See [the detailed Code0 experience ledger](docs/CODE0_EXPERIENCE.md) for task descriptions, observations, verification, decisions and commit references. Codex was used separately to implement staged changes; the developer reviewed design, ran local checks and retained control of commits.

## Known limitations

Atlas is a scoped static repository explorer, not a semantic call graph, runtime tracer, vulnerability scanner, code editor or AI chatbot. Computed imports, shadowed `require`, config inheritance, bundler-specific aliases and workspace/package resolution can be incomplete. Type-only edges are included in conservative impact results; potential tests are filename-based, not verified test coverage. The analysis is over retained files only. Search scans stored source; large/dense graphs are not benchmarked at the maximum limits. In-memory admission/rate limits and startup recovery assume one service instance per database. No external security audit, public hosting, password reset or email verification is claimed. Upload only code you are authorized to share and remove secrets first.

## Repository structure

```text
Atlas/
├── client/                 # React workspace and bundled UI
│   ├── public/             # Brand asset
│   └── src/
│       ├── app/            # Authenticated shell
│       ├── components/     # shadcn primitives and shared views
│       ├── features/       # Auth, library, overview, explorer, impact
│       ├── hooks/          # Responsive behavior
│       ├── lib/            # Typed API, query/cache and formatting
│       └── styles/         # Light design tokens
├── server/
│   ├── src/
│   │   ├── config/         # Environment and database
│   │   ├── lib/            # Error and persistence utilities
│   │   ├── middleware/     # HTTP controls
│   │   └── modules/        # Auth, repositories, ingestion, indexing, analysis
│   └── tests/              # Unit, integration and ZIP fixtures
├── scripts/spike/          # Reproducible parser feasibility gate
├── examples/               # Authored demo archive
├── docs/                   # Design, API, setup and verification evidence
├── .env.example
├── package.json
└── package-lock.json
```

## Documentation

| Document | Purpose |
| --- | --- |
| [Setup](docs/SETUP.md) | Local prerequisites, environment, development/build/test and troubleshooting |
| [User guide](docs/USER_GUIDE.md) | Features, walkthrough, expected fixture outcomes and interpretation |
| [Technical design](docs/TECHNICAL.md) | Database, worker protocol, parser, graph algorithms and limits |
| [API](docs/API.md) | Routes, request/response contracts and error codes |
| [Security](docs/SECURITY.md) | Threat boundaries, mitigations and operational limitations |
| [Verification](docs/VERIFICATION.md) | Actual results, coverage and final acceptance checklist |
| [Code0 experience](docs/CODE0_EXPERIENCE.md) | Three genuine investigations and independent verification |
| [Product scope](docs/PRODUCT.md) / [Frontend](docs/FRONTEND.md) | Approved scope and interface design decisions |
| [Progress](docs/PROGRESS.md) / [Delivery](docs/DELIVERY.md) | Historical milestone records and original delivery plan (later approved scope supersedes older proposals) |

Development followed feasibility → database → backend → indexing/analysis → frontend → verification. Historical decisions and actual test runs remain available in the progress ledger. Atlas is an independent assessment project by Kiran Kasula.
