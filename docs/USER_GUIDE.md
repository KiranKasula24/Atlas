# User guide and demonstration

Atlas is a private, read-only static repository understanding workspace. This guide explains both the features and how to evaluate them with deterministic sample data. Only upload code you are authorized to share. Remove actual secrets before creating the archive.

## Core workflows

| Page | Actions and interpretation |
| --- | --- |
| Register / login | Create an account using display name, email and a password (minimum 12 Unicode code points, maximum 72 UTF-8 bytes); sign in to a private workspace. Sign out from the account menu. |
| Repositories | View saved ZIP snapshots, status and timestamps; import by browse/drop, give an optional name, open a snapshot and delete ready/failed snapshots. Repeated identical ready uploads by the same owner reuse the existing snapshot. |
| Job status | Watch discovery/indexed counters and stage. Progress is indeterminate where no reliable percentage exists. Failed jobs show safe errors and can be deleted; retry by importing again. |
| Overview | Inspect actual indexed counts, language distribution, structural diagnostic counts, top incoming and outgoing degree, circular groups and diagnostic details. Click relevant paths to open Explorer. External package references are not automatically errors. |
| Explore | Navigate the hierarchical file tree and choose a file; search All/Path/Symbol/Content (2–120 characters, case-insensitive literal matching, paginated). Read source in Monaco, select symbols or evidence to reveal the line, and switch to the dependency graph. |
| Graph | Pan/zoom/fit the graph, select nodes, change depth (1–3) or direction. Arrows always point from importer to imported. View total counts, truncation and an accessible list of nodes/edges. |
| Inspector | Symbols, incoming dependents, outgoing imports and unresolved/external/computed reference diagnostics. Incoming reference locations belong to the dependent importer, outgoing locations to the current importer. Evidence is bounded and omission counts are shown. |
| Impact | Choose a target file or open from Explorer. See all detected potential dependents with direct/transitive classification, distance, shortest explanation path and potential test-file labels. Nearby graph is a bounded subset; the paginated result list is authoritative for total reachability. |

On narrow displays, the shell uses a mobile navigation sheet and Explorer uses Files / Source / Graph / Details tabs. On desktop, the three explorer panels are resizable. No source editing, execution, AI chat or public repository sharing is offered.

## Guided demonstration

Use [atlas-demo.zip](../examples/atlas-demo.zip), an authored fixture derived from the production ZIP integration test. It includes a dummy `.env` containing a harmless sentinel (not a credential) solely to demonstrate excluded-file handling.

1. Start MongoDB and Atlas as described in [SETUP.md](SETUP.md). Register a fresh test account; sign out and sign back in.
2. Choose **Import ZIP**, select `atlas-demo.zip`, enter a name such as `Atlas demo`, and submit. Observe queued/indexing/ready or the final status if the small fixture completes quickly.
3. Open Overview and compare the counts with the table below. Find the circular group and the unresolved-reference and excluded-file diagnostics.
4. Open Explore and select `src/a.ts`. Inspect `Alpha` and select its symbol location (line 5). Search `Alpha` in Symbol scope. Search `[x]+` in Content scope to demonstrate literal matching of regex-like characters in `src/c.ts`.
5. Inspect outgoing evidence from `a.ts` to `b.ts` (alias `@app/b`) and `style.css`. Inspect incoming evidence from `b.ts` to `a.ts`. Click the evidence and verify the line is shown in the correct importer.
6. Open the Graph tab. Switch Incoming / Outgoing / Both and depth. Confirm arrow direction, visible nodes and that the circular relationship contains both directed edges.
7. Open Impact for `src/a.ts`. Compare all results and explanation paths to the table below. The target does not appear as its own dependent even though it participates in a cycle.
8. Refresh a nested route, then reopen the snapshot from the library. Re-import the exact same ZIP (same bytes) to verify duplicate reuse. Test a second account separately to confirm the snapshot is private. Delete the snapshot only after taking screenshots.

### Expected indexed fixture

| Metric | Expected |
| --- | ---: |
| Discovered files | 8 |
| Retained files | 7 |
| Internal edges | 5 |
| Circular groups | 1 |
| Unresolved references | 1 |
| External references | 1 |
| Skipped files | 1 |

The common `repo/` wrapper is removed. The remaining files are `tsconfig.json`, `src/a.ts`, `src/b.ts`, `src/c.ts`, `src/c.test.ts`, `src/solo.mjs`, `src/style.css`. The excluded `.env` is not indexed. `@app/b` resolves via the configuration; `./missing` is unresolved, and `node:path` is external.

```mermaid
flowchart LR
    T[c.test.ts] --> C[c.ts]
    C --> B[b.ts]
    B --> A[a.ts]
    A --> B
    A --> S[style.css]
    I[solo.mjs]
    J[tsconfig.json]
```

### Expected change impact for `src/a.ts`

| File | Distance | Classification | Shortest path |
| --- | ---: | --- | --- |
| `src/b.ts` | 1 | Direct | b.ts → a.ts |
| `src/c.ts` | 2 | Transitive | c.ts → b.ts → a.ts |
| `src/c.test.ts` | 3 | Transitive, potential test | c.test.ts → c.ts → b.ts → a.ts |

Totals: **3 potential dependents, 1 direct, 2 transitive, 1 potential test**. `style.css` is an outgoing dependency of the target, not a dependent. `solo.mjs` and the configuration file are disconnected. The circular group is `[src/a.ts, src/b.ts]`. These are expected values from the authored fixture and recorded integration assertions, not a new browser run.

## How the analysis works

### Indexing and module resolution

The ZIP validator retains supported UTF-8 text in a virtual map. The TypeScript Compiler API parses structural files without emitting or executing code. It records supported named declarations, export markers and import/re-export/dynamic/require evidence at 1-based source coordinates. The resolver uses only the archive map and supported configuration options. Each resolved internal target becomes a directed edge; repeated references are grouped with bounded evidence. Unknown or computed references remain explicit diagnostics.

### Architecture

Incoming degree counts distinct files importing a file; outgoing degree counts distinct internal dependencies it imports. High degree is an observation, not a quality or risk score. Tarjan SCC identifies mutually reachable groups, including a self-loop. A circular group is not a claim that every pair is directly connected. Physical lines are counted from retained file text, not logical executable lines. Symbol counts refer to retained extraction evidence, including export markers.

### Impact

Edges represent importer → imported. Reverse BFS begins at the selected target and walks incoming edges. First visit gives the shortest hop count. Predecessor pointers reconstruct an explanation from a dependent to the target along original edge direction. A visited set handles cycles and the root is excluded. Sorting by distance then stable file ordering makes ties reproducible. Test labels use `.test.*`, `.spec.*`, or `__tests__/` conventions; they do not measure test coverage.

## Coverage and limitations

| Input / behavior | Support |
| --- | --- |
| JS/TS including JSX/TSX, MJS/CJS, MTS/CTS | Structural analysis plus text |
| CSS/SCSS/SASS/LESS, HTML, JSON/JSONC, Markdown, YAML, SVG, XML, TXT, TOML, INI/CFG/CONF | Text inspection/search; retained files can be exact literal import targets |
| Python, Java, Go, Rust, C/C++, headers, Ruby, PHP, shell, SQL | Text only; not language-specific AST analysis |
| Common config filenames (README, LICENSE, Makefile, Dockerfile, selected dotfiles) | Text when retained by allowlist |
| npm packages and Node built-ins | External classification when recognized; no fabricated graph nodes |
| Config inheritance, conditional package exports/imports, workspace resolution, computed imports, bundler plugins | Not fully supported; diagnostics/limitations apply |
| Runtime calls, dynamic behavior, actual breakage, transitive runtime execution, semantic type checking | Not claimed |

Limits: 10 MiB compressed, 50 MiB total expanded, 10,000 entries, 1,500 retained files, 256 KiB per retained file, 10 MiB retained source, 5 snapshots per owner, one active indexing worker and 3 admitted reservations per process. Aggregate overflow rejects the import; unsupported/oversized individual files are skipped. Filename-based filtering cannot guarantee removal of sensitive text. An archive with one common leading folder may have that folder removed even if it was not a GitHub wrapper. Keep the ZIP scope intentional. Graph display caps and evidence truncation are explicitly surfaced; dense graph and maximum-size import performance are not benchmarked.

See [TECHNICAL.md](TECHNICAL.md), [API.md](API.md) and [SECURITY.md](SECURITY.md) for implementation contracts.
