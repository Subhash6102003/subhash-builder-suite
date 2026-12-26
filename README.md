# Subhash Builder Suite

Five cohesive engineering & operations tools unified inside one local-first React 19 + TypeScript + Vite workspace, backed by pure tested engines and a zero-dependency Node CLI scanner.

## Included Modules

1. **Overview & Interactive Portfolio (`#/`)** — Verified engineering profile, shipped repository index, and live entry points into all four workbenches.
2. **Weekday Scheduling & Ops Command (`#/scheduling`)** — Deterministic FSM dispatch queue built on a 500-request synthetic dataset (`public/data/sample-scheduling-500.csv`):
   - Live capacity-physics simulator (manual vs. automated dispatch + human exception routing)
   - Pod routing (`AUTO`, `RAM`, `SHYAM`) and urgency scoring
   - Keyboard-first triage (`j`/`k` step, `b` book live, `e` escalate, `c` callback, `/` search)
   - Strict CSV validation, import, and filtered export
3. **AI Quota Burn-Down OS (`#/quota`)** — Product redesign for dual `5h + weekly` caps:
   - Hourly burn-target and burst-chunk pacing calculator
   - Task-tier model router (`fast` / `balanced` / `deep`)
   - Side-by-side policy comparison (hard cap vs. soft throttle queue vs. 30% rollover pool vs. task-outcome credits)
4. **Founder GTM Outreach Workbench (`#/gtm`)** — Target account pipeline with weighted ICP scoring, multi-step sequence editor, live `{{token}}` interpolation, missing-token and spam-phrase checks, CRUD modal, and CSV export.
5. **Workspace Index & Ship-Readiness (`#/workspace`)** — Pair `npm run scan -- <dir>` (outputs a privacy-safe JSON report with zero absolute paths or file contents) with the interactive readiness dashboard to spot missing tests, stale/empty folders, and duplicate siblings.

## Scripts

```bash
npm install
npm run dev         # Vite dev server on 127.0.0.1:5174
npm run typecheck   # Strict TypeScript check
npm test            # Compiles and runs Node 22 native node:test suite
npm run build       # Typecheck + production Vite build
npm run scan -- ..  # Scans parent directory -> public/workspace-index.local.json
```

## Architecture

- `src/engines/` — Pure, dependency-free TypeScript business logic (`schedulingEngine`, `quotaEngine`, `gtmEngine`, `workspaceEngine`)
- `tests/` — Unit tests run via `node:test` and `node:assert/strict`
- `src/pages/` — Semantic HTML5 views with ideal, loading, empty, and error states
- `src/styles/tokens.css` — 85/10/5 editorial paper surface system (`tabular-nums`, reduced-motion safe transitions)
- `scripts/` — Cross-platform test runner and workspace scanner CLI
