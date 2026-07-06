# app-audit — Agent Bootstrap

**Start here: read `PLAN.md` in this folder before doing anything.** It is the single source of truth: objective, fixed technical decisions (do not re-litigate), phased task tables, review gates, verification, rollback.

All implementation happens inside this directory (it becomes its own git repo).

## Model execution policy (HARD CONDITION — applies to every agent/session)
- **Opus (or any top-tier model): orchestrator & reviewer ONLY.** Dispatch tasks, review diffs against PLAN.md, run gate reviews. Writes ZERO implementation code.
- **Sonnet: complex implementation** — tasks tagged [S] in PLAN.md.
- **Haiku: mechanical tasks** — tasks tagged [H] in PLAN.md (scaffolding, configs, docs, fixtures, test boilerplate).
- If you are a single-model session (e.g. Codex): follow the task tables in order, respect phase gates — stop at each GATE and request human/orchestrator review before proceeding.

## Working rules
- Execute phases in order; do not skip gates. Exit criteria are evidence-based — produce the evidence, don't assert.
- Track progress in `PROGRESS.md` (create it): task ID, status, evidence/links. Update it every session.
- This project is independent — do not modify sibling project folders. Cross-references in PLAN.md are read-only context.
- Never commit secrets, tokens, or organization-internal artifacts (see PLAN.md risk/verification sections).
- Executors are swappable per task ID (Sonnet, Haiku, or Codex). When assigned specific task IDs, execute ONLY those tasks; log each to PROGRESS.md with evidence. Gate reviews always go to the Opus orchestrator regardless of who executed.
