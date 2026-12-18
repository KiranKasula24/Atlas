# Product specification — Atlas v1

## Goal
Independent browser-based static repository intelligence workspace. Help a developer understand an unfamiliar JS/TS repository and investigate potential consequences of changes. Not a Code0 clone, affiliated product, code editor, runtime tracer, vulnerability scanner or general AI assistant. Frigga's assessment requires MongoDB, Express, React, Node; Code0 is a development tool only, not a runtime dependency.

## Scope and journeys
1. Register/login/logout; private repository list; import a repository ZIP; view real job progress; reopen/delete persisted snapshots. ZIP import works offline after setup and is the only supported import method for v1. User must have authorization to upload code; publicly hosted demo should use public/demo code only.
2. Overview: indexed file count, physical lines of code (not logical LOC), language distribution, internal edge count, symbol count, top incoming/outgoing degree, circular dependency groups, unresolved references and skipped-file reasons. No quality score. Architecture findings reuse the same graph as Explore.
3. Explore: navigable file tree, path and symbol-name search, bounded literal content search; read-only source with line numbers; incoming/outgoing dependencies with evidence; focused interactive dependency graph (one-hop by default, expand within cap); accessible list alternative. Link symbol/edge to source line.
4. Impact: choose one file, reverse BFS over internal edges; show direct vs transitive dependents, shortest distance and one deterministic shortest explanation path, potential test files (filename heuristic), accessible list plus bounded graph. No claims of actual runtime effects. Reopen existing data without source retrieval.

## File coverage
Structural: `.js .jsx .mjs .cjs .ts .tsx .mts .cts` via TS Compiler API. Support static ESM import/export-from, literal CommonJS require and literal dynamic import; flag type-only and dynamic references. Symbols: named top-level functions/classes/interfaces/type aliases/enums, variable declarations (including arrow functions), named/default exports and simple CommonJS exports. Not full semantic binding, member-level call graph or runtime trace.
Text viewing/search: HTML, CSS/SCSS/SASS/LESS, JSON/JSONC, Markdown, YAML, SVG as plain text, TXT, XML, TOML, common config text, and common other-language extensions (e.g. py/java/go/rs/c/cpp/h/rb/php/sh/sql). Explicit allowlist, no generic binary preview. Supporting files may be resolved as import targets by exact literal path; their contents are not structurally parsed. package.json and tsconfig/jsconfig are read as data for supported configuration. HTML links, CSS imports, framework routing, asset graphs and arbitrary build aliases are out of scope. No rendering HTML/SVG/Markdown as executable/active content.
Ignore build/cache/dependency dirs, lockfiles, secrets and binaries per SECURITY. Unsupported and oversized files recorded as skipped. A MERN repo may use unsupported resolution mechanisms; never claim all MERN repos are fully mapped.

## Navigation
Public auth routes; `/repositories` list/import; `/repositories/:id/overview`, `/explore`, `/impact` with selected file in URL query where useful. Architecture lives in Overview. No graph page duplicate. Responsive desktop panels and mobile stacked tabs/sheets. Empty, loading, queued, failed, partial diagnostics, success and delete confirmation states. No extra dashboard metrics or report system required. No snapshot comparison/reindex in place; import again as a separate immutable snapshot (same owner+archive hash returns existing ready snapshot). No AI chat, agents, code editing, private GitHub OAuth, multi-language analysis, full text semantic search or arbitrary network access.

## Acceptance
A fresh user can import a small authored demo ZIP, see progress, navigate to a known symbol, see an evidenced dependency, see a known cycle, run impact for a file and validate its explanation, reopen after restart and delete it. A second user cannot access it. Malicious/oversized archives fail safely. Missing imports and unsupported syntax are explicit diagnostics rather than fabricated edges.
