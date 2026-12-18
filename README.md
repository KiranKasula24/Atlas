# Atlas — Repository Intelligence Workspace

Atlas is a planned MERN application that helps developers inspect unfamiliar JavaScript/TypeScript repositories, understand file dependencies and investigate potential change impact. It is an independent project. Code0 is used during development.

## Planned features
- Secure accounts and owner-isolated repository snapshots.
- Bounded ZIP and public GitHub imports, static source indexing and progress.
- Repository overview, code/symbol search, read-only source and dependency graph.
- Circular dependency findings and explainable change-impact traversal.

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

The server workspace currently provides the database foundation. HTTP endpoints and frontend features are planned. Copy `.env.example` to `.env` for application configuration. Set `MONGODB_URI` to the development MongoDB connection string and `MONGODB_DB` to the application database name. The configuration parser reads exported environment variables. The M0 check still runs against its authored in-memory fixtures.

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
