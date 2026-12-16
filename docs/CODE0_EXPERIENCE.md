# Code0 development experience — evidence ledger

**Status: no activities completed yet.** The assessment requires 3–5 real activities documenting how Code0 helped, independent verification and outcome. Codex alone does not count. Code0 is not a runtime component of Atlas. Install from https://marketplace.visualstudio.com/items?itemName=frigga.code0 and follow https://www.frigga.cloud/docs/code0/install-and-connect . Code0 can provide graph/context/feature mapping and use a connected coding agent such as Codex. Verify your actual extension capabilities, sign-in and repository indexing. Do not send imported private code to Code0; index Atlas's own development repo only.

## Planned opportunities (not claimed usage)

| Checkpoint | Actual question to investigate | Independent verification |
|---|---|---|
| A — M1/M2 | Show persistence model relationships and how the current code establishes ownership. Identify paths that could expose another user's repo. | Inspect model/index and owner predicates; run two-user authorization and uniqueness tests. |
| B — M2 | Trace archive upload through validation, queue, worker and cleanup. Identify any error exit that fails to release capacity or temp data. | Read specific functions/lines, reproduce with malformed archive or forced failure, inspect DB/temp state; fix only verified problem. |
| C — M3 | Trace graph construction and impact analysis. Explain import direction and whether cycles can return the selected file or duplicate dependents. | Manually derive expected fixture graph/paths; run BFS/SCC and integration tests. |
| D — M4 | Map an actual user action (e.g. selecting a file and analysing impact) from React through API and persistence. Is an incorrect file ID or stale request handled? | Browser network trace, source inspection, actual API/Playwright test, inspect resulting DB state if relevant. |
| E — M5 optional | Investigate a real defect, regression, security/test gap or maintainability issue. Ask for reviewed plan before change. | Reproduce before, inspect patch, test after and record outcome. Omit if no distinct worthwhile task. |

Use Code Graph/Feature Mapping where available, and chat/plan with Codex for context-assisted debugging. Save real prompts, findings and screenshots (redact tokens, account data and private paths). An independently rejected suggestion is valid evidence if it explains why. Do not repeat trivial component generation just to reach five activities.

## Copy this section for each actual activity

### Activity [number] — [specific task]
- Date and stage:
- Code0 capability actually used:
- Why this task needed Code0:
- Exact prompt/action:
- Observed graph/findings/suggestion (file references):
- Independent verification (commands, manual check, expected vs actual):
- Accepted/rejected suggestion and reason:
- Final outcome, including no change if justified:
- Relevant commit hash (after approved commit):
- Evidence screenshot or local notes path (optional):

Leave blank until actually performed. At final README, summarize 3–5 completed activities accurately; link to this ledger. No fabricated claims, metrics, screenshots or dates.
