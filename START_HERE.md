# Start here — first Codex session

1. Extract this pack into a new empty project folder named `atlas` (or inspect before merging into an existing folder). Open the folder in VS Code. Keep all files at repository root, not a nested second atlas folder.
2. In PowerShell check `node -v`, `npm -v`, `git --version`. Node 24 LTS is the planned baseline; install/update manually if necessary. Check MongoDB access (local or Atlas; don't paste credentials into chat). Install Code0 VS Code extension, sign in and confirm access early. Codex can use Code0 context where supported, but you must actually use the extension for the assessment.
3. If this is a new repo, run `git init -b main` (or `git init` then `git branch -M main`); inspect `git status --short`. Commit just these planning files after reviewing them, before implementation: `git add AGENTS.md README.md START_HERE.md docs` then `git commit -m "docs: establish Atlas product and engineering plan"`. If repo already exists, do not reinitialize/reset or overwrite work. Public GitHub can be created/pushed later after checking secrets; no push required now.
4. Open Codex in this folder and give it the prompt below. Work one major stage at a time. Do not paste keys or give access to unrelated repositories. Review changes and approve commits manually. Keep Code0 screenshots/notes redacted.

## First prompt — copy into Codex

Read root AGENTS.md and all referenced docs, including DELIVERY and PROGRESS. This is the Frigga Cloud MERN assessment, Atlas. Scope and stack are approved as described; no feature expansion. Start ONLY M0 (technical feasibility). Inspect Git status and runtime first; report blockers rather than silently changing versions or installing global tools. Create minimal reproducible TypeScript Compiler API spike and authored fixtures as specified in M0. Verify AST extraction, source locations, supported module resolution against a virtual repository map, expected edges, diagnostics and absence of host filesystem fallback. Use official docs for the installed library version. Run the spike/fixture tests and report actual results. Update docs/PROGRESS.md and TECHNICAL.md with verified support/limitations and exact commands. No database models, API server or frontend yet. Do not commit, push or proceed to M1 without my approval. Tell me what to verify in Code0 at the appropriate checkpoint; never claim Code0 usage for me. Finish with changed files, test results, risks, git status/diff summary and suggested commit.

## Subsequent stage prompt (after reviewing and committing previous stage)

Read AGENTS.md and the current docs/PROGRESS.md and docs/DELIVERY.md. Implement only stage [M1/M2/M3/M4/M5] as documented. Inspect existing changes, follow the approved contracts, execute the major stage gate, update documentation as functionality is implemented and report actual results. Stop at Code0 or branding checkpoint if scheduled. Do not commit or proceed without my approval. No invented evidence, no unapproved scope changes.

## Important reminders
- M0 is a feasibility check only. Then database → backend → frontend. Stop before M4 for logo/branding.
- Run major tests at stage boundaries, not after every small file. Do targeted debugging checks as necessary.
- 3–5 actual Code0 activities; 4 meaningful planned activities plus one optional genuine bug investigation. Document independent verification and outcome.
- Keep public repo clean: no secrets, private uploads, copied proprietary content, or fake benchmarks. Final submission requires public GitHub link, README and screenshot/demo.
