# Local setup and reproducibility

Use these steps from a clean clone. No deployment, API keys or external analysis service is necessary. All commands start in the repository root unless stated otherwise.

## Prerequisites

| Requirement | Details |
| --- | --- |
| Node.js | 24.x LTS, 24.24.0 used during development |
| npm | 11.10.0 used during development; one root npm lockfile |
| MongoDB | Running MongoDB Community 8.0 (8.0.34 used in tests) or an accessible managed MongoDB instance |
| Git and browser | Clone repository and use a modern browser |

Check `node -v`, `npm -v`, `git --version`. In PowerShell use `npm.cmd` if `npm.ps1` is blocked; changing machine-wide execution policy is unnecessary. Ensure the Node 24 executable is active in each terminal, including npm scripts. Prefer a normal installation or version manager over a machine-specific cached executable path.

## Installation

```sh
git clone https://github.com/KiranKasula24/Atlas.git
cd Atlas
npm ci
```

Do not run `npm install` separately inside client and server. The root workspace owns the lockfile. A successful build was observed on the developer's installed M4 tree; fresh M4 lockfile installation is still a final reproducibility check. If `npm ci` reports a mismatch, preserve its error, resolve the manifest/lockfile inconsistency deliberately and commit the corrected lockfile rather than hiding it. Never use `npm audit fix --force` blindly.

## MongoDB setup

### Local Community server

Install from the [official MongoDB Community installation guide](https://www.mongodb.com/docs/v8.0/installation/). Start the installed service, or run `mongod` manually with a dedicated data directory. MongoDB Compass is optional and is not the database server.

Windows PowerShell (if `mongod` is on PATH):

```powershell
New-Item -ItemType Directory -Force "$env:LOCALAPPDATA\Atlas\mongo-data" | Out-Null
mongod --dbpath "$env:LOCALAPPDATA\Atlas\mongo-data" --bind_ip 127.0.0.1 --port 27017
```

If you use the official portable ZIP distribution, invoke its extracted `mongod.exe` by full path with `&`, using the same arguments. If MongoDB was installed as a Windows service, use `Get-Service *mongo*` and start that service from an elevated terminal if stopped. Do not run two MongoDB processes against the same data directory. Keep a manually started process running until Atlas has stopped.

```powershell
Test-NetConnection 127.0.0.1 -Port 27017
```

Expected: `TcpTestSucceeded : True`. On other operating systems, follow the corresponding official installation/service instructions. Keep an unauthenticated development database bound to loopback; never expose port 27017 publicly.

### Managed database (optional)

Supply the provider's MongoDB connection URI, grant access to the intended database and configure network access according to your provider. Use a dedicated application database and least-privilege credentials that allow application reads/writes and required index creation. Never share or commit the URI or credentials. No managed database account is needed for the local option.

## Environment variables

Copy `.env.example` into `.env` in the repository root:

```powershell
Copy-Item .env.example .env
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
```

POSIX shell: `cp .env.example .env` then the same Node command. Paste the generated secret into `.env`; do not leave the placeholder. Example for a local production build served by Express:

```dotenv
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27017
MONGODB_DB=atlas
PORT=3000
APP_ORIGIN=http://127.0.0.1:3000
SESSION_SECRET=REPLACE_WITH_GENERATED_SECRET
```

| Field | Meaning |
| --- | --- |
| `NODE_ENV` | `development` for local HTTP; real production configuration requires HTTPS. Building with Vite does not require setting server NODE_ENV to production. |
| `MONGODB_URI` | Required connection URI; MongoDB must be reachable. |
| `MONGODB_DB` | Required application database name: lowercase initial letter, lowercase letters/digits/underscore, max 63 characters; reserved names and `atlas_test_` prefix rejected. |
| `PORT` | Backend port, default 3000. Vite proxy expects 3000 unless deliberately reconfigured. |
| `APP_ORIGIN` | Exact browser origin, no trailing slash/path. Local built client: `http://127.0.0.1:3000`; Vite dev: `http://127.0.0.1:5173`. |
| `SESSION_SECRET` | Required canonical base64url encoding of at least 32 random bytes. Generate a unique secret, not a password string. |
| `TRUST_PROXY_IP` | Optional for local HTTP; required for HTTPS, configured as the exact trusted reverse-proxy IP. Do not set blanket proxy trust. |
| `MONGODB_TEST_URI` | Test-only connection, normally stored in ignored `.env.test`, not needed for running app. |

Existing shell environment variables may override file values; check for stale values when troubleshooting. Never share `.env` or `.env.test`. Atlas creates its collections/indexes on startup; do not manually create them in Compass.

## Run the built application (single HTTP service)

```sh
npm run build
npm start
```

Keep MongoDB and Express running. Open `http://127.0.0.1:3000`. Express serves `client/dist` and mounts the REST API at `/api/v1`. Browser routes use the SPA fallback, not API routes. No Vite process is required. This serving path exists in source; verify login/import and nested-route refresh as part of the final acceptance gate. The server remains loopback-bound.

## Run in development mode

Set `APP_ORIGIN=http://127.0.0.1:5173`. Start MongoDB, then use two terminals:

```sh
# Terminal 1 — compile backend and start Express
npm run build -w @atlas/server
npm start
```

```sh
# Terminal 2 — start frontend development server
npm run dev
```

Open `http://127.0.0.1:5173`. Vite proxies `/api` to port 3000. Restart Express after changing `.env`; backend source changes require rebuilding the server. Do not open another origin while testing authentication. Expected backend log includes `Atlas listening`. The developer verified local Vite startup, MongoDB connectivity and Express startup using this arrangement.

## Check readiness

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/v1/health
```

Expected HTTP 200 with JSON `{"data":{"status":"ok"}}`. HTTP 503 indicates backend/database unavailability. This is not an authentication check.

## Integration tests

Use a separate test-only MongoDB deployment, not your development or production instance. For local MongoDB on Windows:

```powershell
New-Item -ItemType Directory -Force "$env:LOCALAPPDATA\Atlas\mongo-test-data" | Out-Null
mongod --dbpath "$env:LOCALAPPDATA\Atlas\mongo-test-data" --bind_ip 127.0.0.1 --port 27018
```

Create ignored `.env.test` in the root (or set the equivalent shell variable):

```dotenv
MONGODB_TEST_URI=mongodb://127.0.0.1:27018
```

In a separate terminal with Node 24:

```sh
npm run lint
npm run format:check
npm run typecheck
npm test
npm run test:spike
npm run test:integration
```

The integration command compiles the backend and runs Vitest integration suites using the test-only URI. Tests create fresh `atlas_test_…` databases, check the generated name before cleanup, and require permission to create indexes and drop those generated databases. Keep test data separate. See [verification](VERIFICATION.md) for recorded results, not assumptions about a future run.

## Troubleshooting

| Symptom | Check / remedy |
| --- | --- |
| `npm.ps1 cannot be loaded` | Use `npm.cmd` in PowerShell. |
| Unsupported engine or Node API | Check Node 24 in the active terminal, then reinstall dependencies if necessary. |
| `STARTUP_FAILED` | Check `.env`, secret format, MongoDB URI/server, DB permissions and whether port 3000 is occupied. Logs intentionally avoid exposing connection credentials. |
| `ECONNREFUSED 127.0.0.1:3000` in Vite | Start the compiled Express backend and confirm health endpoint. |
| MongoDB port 27017 unreachable | Start `mongod` or the Windows service; Compass alone is insufficient. |
| 403 `FORBIDDEN_ORIGIN` on login/import/delete | Match `APP_ORIGIN` exactly to the browser address and restart Express. Do not disable the guard. |
| 401 | Session is absent or expired; sign in again. |
| 409 / 429 during imports | Wait for active work to finish, delete unneeded failed/ready snapshots or respect the returned retry interval. |
| ZIP fails or skips files | Check supported extensions, archive structure, limits and diagnostics. Use the supplied sample ZIP first. |
| Large Vite chunk warning | Monaco is lazy-loaded; warning is not a build failure. Do not suppress or claim benchmarked performance. |
| Built client not appearing | Run `npm run build` from root and verify `client/dist/index.html`; restart Express after the build. |

For safe environment diagnosis after compilation:

```sh
node --env-file-if-exists=.env --input-type=module -e 'import { parseEnvironment } from "./server/dist/config/env.js"; try { parseEnvironment(); console.log("Environment valid"); } catch (e) { console.error(e.message); process.exitCode = 1; }'
```

It prints invalid field names, not values. Do not paste private environment values into public issues or screenshots.

## Shutdown and persistence

Stop Vite (if used), then Express with Ctrl+C; allow graceful shutdown to finish before stopping MongoDB. Data remains in the MongoDB data directory and snapshots can be reopened when the database and app restart. Do not delete the data directory to fix startup problems. Public hosting is outside this assessment setup; if deploying later, configure HTTPS, proxy trust, a secured database and additional operational abuse controls. Do not expose the MongoDB or development Vite port.
