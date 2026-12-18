# Atlas — Repository Intelligence Workspace

Atlas is a planned MERN application that helps developers inspect unfamiliar JavaScript/TypeScript repositories, understand file dependencies and investigate potential change impact. It is an independent project. Code0 is used during development.

## Backend capabilities
- ZIP import, static JavaScript/TypeScript indexing, and private MongoDB snapshots with progress, duplicate reuse and deletion.
- Repository and file metadata, read-only source, literal search, bounded dependency graphs, cycle groups and explainable change impact.
- ZIP is the only supported import method for v1. The browser workspace is planned.

## Development
See [START_HERE.md](START_HERE.md), [product scope](docs/PRODUCT.md), [technical design](docs/TECHNICAL.md), [API contracts](docs/API.md), [security requirements](docs/SECURITY.md), and [milestones](docs/DELIVERY.md). `AGENTS.md` governs Codex.

Use Node 24 LTS and run these commands from the repository root.

```sh
npm ci
npm run lint
npm run format:check
npm run typecheck
npm run build
npm test
npm run test:spike
```

### Run the backend

Copy `.env.example` to `.env`. Set `MONGODB_URI` and `MONGODB_DB` for your development database, set `APP_ORIGIN` to the exact local client or proxy origin, and use the generated value below for `SESSION_SECRET`.

```sh
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
npm run build
npm start
```

The backend listens on `127.0.0.1:3000` by default. Check `GET /api/v1/health` for database readiness. Registration, login, logout, current-user, ZIP import and owner-scoped repository analysis routes are implemented. Use the exact configured `Origin` for POST and DELETE requests and retain the session cookie. Upload only repositories you are authorized to share. Poll the returned repository ID until its status is ready or failed. Ready snapshots support source, search, graph, architecture and impact. The parser reports supported static evidence, unresolved imports and syntax diagnostics. [Implemented endpoints](docs/API.md)

### MongoDB integration tests

Start a dedicated MongoDB test deployment. With MongoDB Community 8.0 available on your PATH, run this in a separate PowerShell window.

```powershell
New-Item -ItemType Directory -Force .\atlas-test-data | Out-Null
mongod --dbpath .\atlas-test-data --bind_ip 127.0.0.1 --port 27018
```

From the Atlas root, put this line in the ignored `.env.test` file or export the equivalent environment variable.

```dotenv
MONGODB_TEST_URI=mongodb://127.0.0.1:27018
```

```sh
npm run test:integration
```

The suite requires a real connection. It uses a fresh `atlas_test_<random ID>` database and checks its name before cleanup. Keep the test deployment separate from development and production. For a hosted test deployment, supply a test-only URI with permission to create indexes and drop the generated test databases. Setup options are documented in the [MongoDB Community installation guide](https://www.mongodb.com/docs/v8.0/installation/).

## Evidence
[Progress and verification](docs/PROGRESS.md) · [Code0 experience ledger](docs/CODE0_EXPERIENCE.md)
