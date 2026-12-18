# Atlas — approved M4 frontend specification

Status: design approval proposal for M4, based on backend commit `ec471658ece486fd7eb5e91f907f93e2b31c3bb6`. ZIP import only. This document governs UI decisions and supersedes older dark-theme directions. AGENTS.md and the existing API/security contracts still apply. Do not implement unapproved features or change backend architecture.

## Identity and visual system

- Name: Atlas. Wordmark: `atlas.` (lowercase visual treatment only). Tagline: Understand before you change. Descriptor: Repository intelligence.
- Asset: `client/public/atlas-moth.png`, original user-supplied transparent black 512×512 PNG. The visible artwork occupies approximately x=18–493, y=138–373; do not distort, recolor, redraw or show the large transparent padding as spacing. Use a centered fixed-ratio wrapper (roughly 2:1), `overflow:hidden`, with the square image sized to wrapper width, centered vertically. Mark beside wordmark as decorative; standalone logo alt="Atlas". Header visible art about 40×20px, auth panel 200–280px wide. For favicon use original PNG with `<link rel="icon" type="image/png">`; do not invent a new mark. Do not use the artwork as a full-app watermark. Confirm rights to publish the supplied image before public submission.
- Light only. Botanical Ivory: understated editorial developer tool. Flat surfaces, fine borders, subtle hover backgrounds. No glassmorphism, neon, animated backgrounds, gradients, marketing landing page or gratuitous animation.
- Fonts: `@fontsource-variable/plus-jakarta-sans` UI, `@fontsource-variable/geist-mono` code/paths/line numbers. Bundle locally (Latin subset if practical); no remote font calls. UI family `Plus Jakarta Sans Variable`, mono `Geist Mono Variable`. Body 14px/1.55 weight 450; nav 13px/550; metadata 12px/450; card headings 14px/600; section headings 18px/650; page titles 30px/700 tracking -0.045em; wordmark 28px/750; metric values 32px/700 tabular nums; code 13px/1.6. Mobile title 24px. Avoid uppercase except short technical labels.
- 4px spacing scale: 4, 8, 12, 16, 20, 24, 32, 40, 48. Desktop content padding 32, tablet 24, mobile 16. Card padding 20–24. Sidebar/header controls 36–40px, mobile interactive targets aim for 44px. Radius 10px on cards, 8px controls, 6px small labels; pill only for status. Border 1px, no default big shadows. Hover/focus transition 120–180ms, honor prefers-reduced-motion. Focus ring visible, text labels plus icons for status.

### Theme tokens (CSS variables; map to shadcn/Tailwind)

| Token | Hex | Purpose |
|---|---|---|
| background | #F5F5F0 | canvas |
| card / popover | #FFFFFF | surfaces |
| foreground | #18221D | main text |
| primary | #285C46 | button/selection |
| primary-foreground | #FFFFFF | button text |
| primary-hover | #204B39 | hover |
| secondary / muted | #EAECE5 | neutral panels |
| secondary-foreground | #18221D | neutral text |
| muted-foreground | #5E6963 | metadata |
| accent | #E2EEE5 | selected/tinted surface |
| accent-foreground | #285C46 | selected text |
| border / input | #DDE1D9 | separators |
| ring | #285C46 | focus |
| destructive | #B42318 | failure/destructive |
| success | #237A53 | ready |
| info | #2563A6 | indexing |
| warning | #A16207 | warnings |
| graph-edge | #83948A | default edge |
| graph-cycle | #A16207 | circular group |

Use pale green/blue/amber/red backgrounds behind matching darker semantic text; no status communicated by color alone. Chart colors: #285C46, #6B9679, #2563A6, #B58A43, #8B739D, #A8B2A8. Labels and values always visible, never infer language percentages from missing results. For charts on small screens use a list/table fallback. Verify legibility against WCAG AA for normal text, visible focus and selected states.

## Stack and component reuse

- React + TypeScript + Vite, root npm workspace `client`, React Router, Tailwind, shadcn/ui (Radix variant consistently), TanStack Query, Lucide, shadcn Chart/Recharts, @xyflow/react + @dagrejs/dagre. Use the existing one root lockfile, no new package manager or Next.js. Check compatible installed versions and use official docs for exact CLI/API; avoid unnecessary dependencies. Do not use a separate design framework.
- Import official shadcn components as needed: Sidebar, Button, Input, Label, Card, Badge, Dialog, AlertDialog, Sheet, DropdownMenu, Select, Tabs, Table, Skeleton, Alert, Progress, Tooltip, ScrollArea, Separator, Collapsible, Resizable, Breadcrumb, Sonner, Chart. Command only if useful for file selection; do not implement global command palette or shortcuts unless needed. Use native file input and a shadcn-styled drop area; drag/drop and browse same validation. Use accessible recursive Collapsible/file buttons instead of installing a tree library. App-specific compositions, file tree, graph nodes and domain-specific panels are expected; never hand-roll generic dialogs/buttons/selects/tabs.
- Aceternity UI: use the free static Grid and Dot Backgrounds (https://ui.aceternity.com/components/grid-and-dot-backgrounds) only on auth illustration panel or empty library canvas. Reuse its static pattern; omit animated variants and unnecessary motion dependency. React Bits not necessary. Do not combine several competing styles or rely on paid components.
- Graph: React Flow + Dagre (left-to-right), built-in Background (dots, subtle), Controls and optional MiniMap for >20 nodes; use fixed node dimensions for layout; no node/edge creation, deletion or editing. Cycles supported; use arrowheads; file labels plain text. One reusable graph component. Lazy load graph and editor routes/components if straightforward.
- Source viewer: local `monaco-editor` ESM integration, optionally @monaco-editor/react with local loader, no external CDN. Configure Vite workers using installed-version official Monaco guide. Read-only, light `vs` or modest custom light theme, line numbers, highlight referenced line and reveal it, horizontal scroll, automatic layout, minimap off. Disable editing, execution, links/remote language services and unnecessary language diagnostics. Use editor worker plus language workers only where needed; no type acquisition/network. Dispose old models, use unique repository/file model identity. If Monaco integration conflicts with existing CSP or build and cannot be fixed promptly, use a safe inert `<pre>` line-number viewer with local syntax highlighting (or plain text) and line navigation; document the fallback, do not weaken CSP. Never render uploaded HTML/SVG/Markdown as active content.

## App shell and responsive rules

- Auth pages are separate. All other pages share a compact desktop shell: 224px left sidebar, top header 60px, main pane `min-width:0`. Sidebar brand row, Workspace heading, Repositories link; when a repository is selected show repository name and Overview / Explore / Impact links. Bottom account initials, display name, dropdown with Sign out. No fake settings, notifications, analytics or teams. Sidebar collapsible via shadcn; mobile uses Sheet and clear active page label. Breadcrumb in header on repo pages; optional link back to library. No redundant second navigation system. Use text truncation and title/tooltip for long paths.
- At >=1200px, Explorer uses 3 resizable panels (tree ~24%, center ~50%, details ~26%, reasonable minimum widths). At 768–1199px, tree + main and details via sheet/tab. At <768px, stacked tabs Files / Source / Graph / Details and bottom/inline controls, no page-level horizontal overflow. Other pages use 4→2→1 metric columns; overview two-column sections→stacked; tables contained with local scrolling or mobile rows. Ensure flex children use min-width/min-height 0 and editor/graph containers have explicit usable height (at least 360px desktop and 300px mobile).
- Width for library/overview/impact up to ~1440px, center if larger; Explorer fills available width/height. Main content uses consistent page heading and subtitle; sticky toolbars only where useful. Keyboard-friendly navigation, skip-to-content, semantic headings, accessible labels, shadcn focus management, error messages announced politely. Avoid excessive loading spinners; skeletons only for initial loading, keep prior data only within the same repository/query ownership context.

## Screens, data and behavior

### Public login / register: `/login`, `/register`
- Split desktop 50/50: left form on white (max width 400), right ivory illustration panel with original moth, subtle static dots, tagline and short factual copy. Mobile hide decorative panel, brand + form. No marketing nav or fake metrics.
- Email, password; display name on register; show/hide password button, labels, inline validation, submit state, link to other auth route. Backend minimum 12 Unicode code points and maximum 72 UTF-8 bytes, email <=254, display name 1–80; client mirrors constraints and still handles server errors. No password reset route, OAuth or remember-me toggle. Login/register success → /repositories (or validated internal return URL); existing authenticated user redirected. Never store passwords or session tokens in localStorage.

### Repositories: `/repositories`
- Header: "Repositories" + short subtitle + primary `Import ZIP` button. Top small capacity label (e.g. 2 / 5 snapshots; use actual API total), no pretend stats. Main white surface with compact table/list: repository name, ZIP source, status, created/updated date, Open, overflow menu Delete (only allowed states); optional responsive cards on phone. Ready opens overview. Queued/indexing opens status detail, failed opens error detail, deleting shows pending and permits retry as API supports. Sort uses server ordering. Empty state: icon/illustration, short explanation, import button, no fake repositories. Keep pagination simple (server max 5 snapshots per user today).
- Import Dialog: optional name (1–120 trimmed; omit blank so server default applies), one `.zip` up to 10 MiB, accessible native file input + drop area, chosen filename/size/remove, clear privacy warning "Only upload code you are authorized to share. Filename filtering cannot detect every secret. Remove secrets before uploading." State limits and JS/TS support. Show upload busy state (indeterminate unless real progress is available). Multipart field `archive`, optional `name`; no manual multipart content-type. No URL field. Handle 202 queued and 200 reused ready; notify duplicate reuse accurately. Invalidate list and navigate to detail. Disable double-submit. Failure toast plus inline error with request ID where available.
- Status screen via overview route: stage label, actual counts discovered/indexed/bytes and skipped count; use indeterminate progress during reading/analyzing if denominator not meaningful; no fake percentages, no fabricated ETA. Poll detail every ~2s only queued/indexing/deleting; stop when terminal; list polling only while active rows. Failed: safe public message, error code, duplicateOf link if supplied, delete action; retry means user imports again, no nonexistent retry endpoint. Delete confirmation via AlertDialog; delete ready/failed or resume deleting, reject active. Clear relevant query cache and navigate to library on success.

### Overview: `/repositories/:id/overview`
- Breadcrumb and repo name, Ready badge, small secondary date/source, buttons Explore files and Analyze impact. If not ready use status view above; no analysis requests before ready.
- 4 equal KPI cards: Indexed files, Physical source lines, Internal dependencies, Symbols (extraction includes export markers and omitted symbols as documented). Use API stats/counts only. No quality score, invented productivity metrics, code health grade or runtime predictions.
- Next grid 60/40: language distribution horizontal bar or donut plus legend/counts (shadcn Chart/Recharts); structural diagnostics summary with unresolved, external, unsupported, skipped, syntax and config counts (explicit external != error). Use warning badges only for actual warnings; empty states for zero counts.
- Next grid 50/50: Most depended-on (incoming degree) and Most dependencies (outgoing degree); path, degree, clickable to Explorer. Circular dependency groups show member list (not every pair an edge); each link to Explorer, useful empty state "No circular groups detected in the indexed graph." Diagnostics list shows safe code/message/path/line and links to source when path resolvable. Explain static indexed coverage and skipped files in compact info line.

### Explore: `/repositories/:id/explore?file=<id>&line=<n>&view=source|graph`
- Main developer workspace: left file tree with folders, file icons, count and active row; tree built from flat `/files` paths, preserve case; collapsed branches by default except selected ancestors. Search input with scope select (All, Path, Symbol, Content), min 2 max 120, debounce 350ms, query paging 25, cancel stale requests. Results show file path, kind, optional symbol/line/snippet as text; clicking selects file and line, clears stale view as necessary. Empty query shows tree, no request. Do not filter away selected file or show fake matches. Tree and search keyboard usable.
- Center: selected file breadcrumb/basename, path and language, Source / Graph tabs. Source viewer uses `/files/:fileId` read-only content; copy source optional local action, jump to line and highlight via real 1-based evidence. No editing/save/run/download feature. When no selection show friendly prompt; choose first structural file on initial entry if available, otherwise first text file; do not override explicit valid deep link. If unknown ID, safe missing-state link back to tree.
- Graph tab: fetch `/graph?fileId=...&depth=1&direction=both`; direction segmented/select (Both, Incoming, Outgoing), depth 1–3, fit view, zoom/pan; display totalNodes/totalEdges and truncation when true. Dagre LR, node white with compact filename/path, 180×60 approximate, root green-tint + dark green border, selected focus ring; muted gray-green directed edges with arrowheads importer → imported. Highlight only selected root, not unverified cycle status. Click node selects/navigates to its file; if desired use explicit "Open source" action. Edges are not editable. Accessible alternative list of returned nodes/edges; clear empty graph (root only) state. No invented edge evidence on graph edges; details from file API.
- Right inspector: tabs or accordions Symbols / Dependencies / Diagnostics. Symbols: name/kind/line, jump in source; omission count. Dependencies: Incoming (dependents) and Outgoing (imports), actual totals and truncated flags. Outgoing evidence line belongs to current importer; incoming evidence line belongs to the other importer — open that other file at evidence line. Show specifier/kind/type-only and line:column; evidence cap/omitted count. Diagnostics: external/unresolved/computed/unsupported with plain text and evidence line. Distinguish external package not an error. Mobile details as tab or Sheet. Link "Analyze impact" for selected file. Clear old file data when selection changes.

### Impact: `/repositories/:id/impact?file=<id>`
- Title "Change impact"; explanation "Potential dependents inferred from indexed static imports, not guaranteed runtime effects." Reusable searchable file selector using local `/files` list, no new API. Keep selection in URL; empty select if none, optional initial explicit file from Explore. Request `/impact/:fileId?page=1&pageSize=25`; reset page on selection.
- Four metrics: Total potential dependents, Direct (distance 1), Transitive (>1), Potential test files (filename heuristic). Empty result is valid; show no dependents detected within indexed scope. Table columns File, Relationship, Distance, Explanation, Test (only if isTest). Show direct/transitive with text and badges; shortest path dependent → ... → target, fold long paths with expand; click file/path segment to Explore. Paginate from real total. No claims about test coverage or actual runtime breakage.
- Reuse graph component for incoming neighborhood (depth <=3). Label "Nearby dependents" and clarify graph is bounded and induced, not complete impact set; full impact list is authoritative. On smaller screens, table/list first, graph optional tab. Do not pretend graph edge direction is reversed; arrows remain importer → imported.

## Client architecture and data contracts

```
client/
  public/atlas-moth.png
  src/
    app/            # router, providers, app shell, route guards
    assets/         # other approved local assets only
    components/ui/  # official shadcn generated components
    components/shared/ # brand, empty/error states, common layout
    features/auth/
    features/repositories/
    features/overview/
    features/explorer/
    features/impact/
    lib/            # api client, query keys, formatting, utils
    styles/         # central theme tokens
    main.tsx
```

Actual file counts follow need; no empty layers. Type API response shapes to docs/API.md and actual route DTOs, not speculative fields. `fetch` wrapper uses relative `/api/v1`, `credentials:'same-origin'`, AbortSignal, JSON envelope `{data: ...}` and typed `{error:{code,message,requestId}}`; handle non-JSON network failures safely. Do not manually set browser Origin; Vite proxy forwards real browser origin. POST JSON only where required; FormData no manual content type; DELETE no body. Honor 401 (clear auth/private cache and redirect), 403, 404, 409 not-ready/limit, 413, 415, 422, 429 (Retry-After when supplied), 503/network offline. No infinite retries on client errors; at most one transient GET retry. Do not retry mutations automatically. Server is source of truth.

TanStack Query keys namespace by authenticated user ID and repository ID, plus query parameters and file ID. Pass query signal through API; use `enabled` for authenticated/ready status. On logout/auth loss cancel requests and clear cache (including previous editor models) before rendering another user's workspace; invalidate affected lists/details after import/delete. No persistent private cache, no source in browser localStorage, no external telemetry. Use query state instead of Redux/Zustand. URL search params for selected file/line/view, typed and validated; reset pagination on query or target change. Treat imported names, diagnostics, snippets, and code as untrusted plain text, no HTML injection. Do not weaken existing CSP or session rules.

Development: Vite fixed port 5173 (strictPort) on 127.0.0.1; `/api` proxy to `http://127.0.0.1:3000` (backend default), preserve Origin, no wildcard CORS. Set APP_ORIGIN=http://127.0.0.1:5173 in dev; use that exact address, not localhost interchangeably. Keep single root lockfile; add practical root dev/build scripts and documented terminal commands (two terminals fine). For reviewer-friendly production build, serve built client assets from Express on the same origin if feasible: API remains mounted first, SPA fallback applies only to non-API GET navigation, no private source served as static files, no wildcard origin changes, maintain existing Helmet and security. Existing backend binds loopback and production HTTPS requires an exact trusted proxy IP; preserve this contract and document deployment separately. Do not attempt hosting in M4. Production static serving may be finalized in M5 if needed, but a local complete workflow is mandatory. Verify local font and Monaco worker paths with browser devtools/CSP; no remote CDN. If a minimal backend change is needed for static serving, document and test that path only.

## Compact M4 acceptance gate and delivery

1. Implement entire frontend in one milestone without mid-stage interruption. Existing backend tests passed; no full backend regression now unless modified behavior requires focused test. One client lint/typecheck/build gate and a single real browser smoke flow (Playwright if already easy to configure, otherwise manual with actual evidence). Do not spend credits building exhaustive test infrastructure.
2. Real browser: register/login → import small deterministic fixture ZIP → observe progress → ready overview → open source and evidence → graph direction/depth → impact path → reload/reopen → delete → logout; include one real error state and verify auth cache cleared. Use a dedicated development/test DB, not production. Check desktop ~1440px and mobile ~390px viewport with no layout overflow and operable navigation. A second real repository ZIP smoke (Atlas itself or small MERN public repo) is desirable; if it exceeds limits, report observed failure, do not hide it or change limits arbitrarily. No invented screenshots or results. Capture actual screenshots for README (library/overview, explorer, impact; redact sensitive data). If browser automation unavailable, report exact manual steps/checks not run.
3. Update docs/API.md only if contract changes; docs/TECHNICAL.md for client architecture; docs/SECURITY.md for frontend controls; docs/PROGRESS.md with actual results/limitations; README with exact start/build steps, current features, screenshots if captured. Preserve CODE0 evidence ledger for actual supplied activity outputs; don't invent. Final regression M5. Do not commit/push. Proposed commit `feat(ui): complete Atlas repository intelligence workspace`. Stop for approval and Code0 D after M4.

## Official references
- shadcn Vite setup: https://ui.shadcn.com/docs/installation/vite
- shadcn theming: https://ui.shadcn.com/docs/theming
- Sidebar: https://ui.shadcn.com/docs/components/radix/sidebar
- Resizable: https://ui.shadcn.com/docs/components/radix/resizable
- Aceternity static patterns: https://ui.aceternity.com/components/grid-and-dot-backgrounds
- React Flow layout: https://reactflow.dev/learn/layouting/layouting and https://reactflow.dev/examples/layout/dagre
- React Flow components: https://reactflow.dev/learn/concepts/built-in-components
- Monaco ESM integration: https://github.com/microsoft/monaco-editor/blob/main/docs/integrate-esm.md
- Fontsource: https://fontsource.org/fonts/plus-jakarta-sans/use and https://fontsource.org/fonts/geist-mono/install
- Vite proxy: https://vite.dev/config/server-options.html#server-proxy
- TanStack Query: https://tanstack.com/query/latest/docs/framework/react/overview

This is an implementation specification, not a claim that the frontend has been built or visually verified. Use original artwork, approved theme and actual API data.
