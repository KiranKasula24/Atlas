# Atlas — Repository Intelligence Workspace

Atlas is a planned MERN application that helps developers inspect unfamiliar JavaScript/TypeScript repositories, understand file dependencies and investigate potential change impact. It is an independent project. Code0 is used during development.

## Planned features
- Secure accounts and owner-isolated repository snapshots.
- Bounded ZIP and public GitHub imports, static source indexing and progress.
- Repository overview, code/symbol search, read-only source and dependency graph.
- Circular dependency findings and explainable change-impact traversal.

## Development
See [START_HERE.md](START_HERE.md), [product scope](docs/PRODUCT.md), [technical design](docs/TECHNICAL.md), [API contracts](docs/API.md), [security requirements](docs/SECURITY.md), and [milestones](docs/DELIVERY.md). `AGENTS.md` governs Codex.

Run the M0 parser feasibility check from the repository root with Node 24 LTS active.

```sh
npm ci
npm run test:spike
```

The check compiles the spike in strict mode and runs it against authored in-memory fixtures. MongoDB setup belongs to M1.

## Evidence
[Progress and verification](docs/PROGRESS.md) · [Code0 experience ledger](docs/CODE0_EXPERIENCE.md)
