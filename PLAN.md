# Plan: `app-audit` — Open-source "Lighthouse for mobile"

**Working directory (independent):** `/Users/ranjitzade/Developer/Explorations/app-audit/` — new git repo, private until Phase 5.
**Executable by agents without this conversation's context. All decisions below are made; do not re-litigate.**

## Model execution policy (HARD CONDITION)
| Model | Role | Allowed |
|-------|------|---------|
| Opus | Orchestrator & reviewer ONLY | Task dispatch, PR/diff review vs. this plan, phase go/no-go. **Zero implementation code.** |
| Sonnet | Complex implementation | Parsers, analyzers, scoring engine, framework detection, MCP server |
| Haiku | Mechanical tasks | Scaffolding, CLI wiring, fixtures, templates, docs, test boilerplate, CI config |

Every task below is tagged `[S]` (Sonnet) or `[H]` (Haiku). Opus reviews at each `GATE`.

## Objective
CLI that takes a built mobile artifact (APK/AAB first, IPA later) and emits a scored (0–100 per category) audit report — size, build-config, framework-specific checks — usable locally and as a CI gate. Positioning: the missing open-source cross-framework "Lighthouse for mobile." Moat/boundary: **static artifact analysis only — never requires a device or runtime.**

## Fixed technical decisions
- **Language:** TypeScript (Node ≥20). Reason: npm distribution to RN/mobile-web devs, easiest MCP SDK integration.
- **Package layout:** monorepo-lite, single package `app-audit`, `src/` modules: `cli/`, `parsers/android/`, `parsers/ios/`, `analyzers/`, `scoring/`, `report/`, `mcp/`.
- **Key deps:** `yauzl` (zip), `@xmldom/xmldom` + Android binary-XML decoder (implement `parsers/android/binaryXml.ts` — AXML format is documented; no native tooling dependency), `commander` (CLI), `zod` (report schema), `vitest` (tests), `@modelcontextprotocol/sdk` (Phase 4).
- **No shelling out to `aapt2`/`apkanalyzer`** — pure-JS parsing so the tool works with `npx app-audit` alone. This is a differentiator; treat it as a hard constraint.
- **Report schema (zod, `src/report/schema.ts`):** `{ artifact: {path, type, sizeBytes, framework}, categories: [{id, score, findings: [{id, severity: info|warn|fail, title, detail, sizeImpactBytes?}]}], overallScore }`.

## Phases

### Phase 1 — Android core (v0.1)
| ID | Task | Model |
|----|------|-------|
| 1.1 | Scaffold: `npm init`, TS strict config, vitest, eslint, GitHub Actions (lint+test), `commander` CLI skeleton with `report <artifact>` command | H |
| 1.2 | Zip reader: stream APK/AAB central directory, per-entry name/compressed/uncompressed sizes → `ArtifactIndex` | S |
| 1.3 | Binary XML decoder for `AndroidManifest.xml` (AXML chunks: string pool, resource map, start-element attrs) → typed manifest object (package, minSdk/targetSdk, debuggable flag, abi splits) | S |
| 1.4 | Size analyzer: group entries → categories (dex, native libs per-ABI, resources, assets, other); detect duplicate files by content hash; flag uncompressed-but-compressible entries | S |
| 1.5 | Build-config analyzer: findings for `debuggable=true`, missing R8 (heuristic: unobfuscated class-name density in dex string tables), bundled debug symbols (`.so` with symtab), missing baseline profile (`assets/dexopt/baseline.prof` absence), multiple ABIs in a non-split APK | S |
| 1.6 | Fixtures: 3 small sample APKs (build from open-source apps or minimal Gradle project committed under `fixtures/`), golden-report JSON snapshots | H |
| 1.7 | JSON output writer + `--json` flag; exit code 0 always in Phase 1 | H |

**GATE 1 (Opus):** `app-audit report fixtures/sample.apk --json` produces schema-valid findings; parser unit coverage ≥80%; no shell-outs anywhere.

### Phase 2 — Scoring + HTML report + CI gate
| ID | Task | Model |
|----|------|-------|
| 2.1 | Scoring engine: per-category score = 100 − Σ(weighted finding penalties), weights in `scoring/weights.ts`, overridable via `.appauditrc` | S |
| 2.2 | HTML report: single self-contained file (inline CSS), Lighthouse-style category dials, findings table with size impact | H |
| 2.3 | `--fail-under <score>` and `--fail-on-category <id>:<score>` → nonzero exit; docs for GitHub Actions/Codemagic usage | H |
| 2.4 | Dogfood: run against Jupiter's staging APK locally (private, never committed); file issues for false positives found | S |

**GATE 2 (Opus):** scored HTML report renders; dogfood findings judged plausible by Ranjit; false positives from 2.4 fixed or downgraded to `info`.

### Phase 3 — Framework detection + packs
| ID | Task | Model |
|----|------|-------|
| 3.1 | Detector: RN (`index.android.bundle` / `libhermes.so`), Flutter (`libflutter.so`, `flutter_assets/`), else native → `framework` field | S |
| 3.2 | RN pack: Hermes on/off, JS bundle size + (if plain bundle) module-count heuristic, sourcemaps accidentally shipped | S |
| 3.3 | Flutter pack: `flutter_assets` weight, icon-font tree-shaking check (MaterialIcons size threshold), AOT vs JIT artifacts | S |
| 3.4 | Pack fixtures (one OSS RN app APK, one OSS Flutter app APK) + docs page per pack | H |

**GATE 3 (Opus):** correct framework detection on all fixtures; ≥3 meaningful checks per pack.

### Phase 4 — iOS + MCP mode
| ID | Task | Model |
|----|------|-------|
| 4.1 | IPA parser: zip index, `Info.plist` (binary plist decoder), app-size breakdown (frameworks, asset catalogs via CAR header sizes only — no full decode), shipped `.dSYM`/symbols check | S |
| 4.2 | MCP server (`app-audit mcp`): tools `audit_artifact(path) → report JSON`, `get_findings(category)`; stdio transport | S |
| 4.3 | MCP docs + Claude Code config example; iOS fixtures | H |

**GATE 4 (Opus):** sample IPA report; MCP tools callable from a live Claude Code session.

### Phase 5 — Publish
| ID | Task | Model |
|----|------|-------|
| 5.1 | README (score screenshot, quickstart, CI recipes), CONTRIBUTING, MIT license, npm publish workflow | H |
| 5.2 | Sweep: confirm zero Jupiter-internal artifacts/strings in repo or fixtures | S |

**GATE 5 (Opus):** public-readiness review → publish `v0.1.0` to npm + GitHub.

## Verification
Per phase: `npm test` green + gate review. End-to-end: audit 3 public OSS apps; scores stable across two runs (determinism check). CI example proven by a real failing `--fail-under` run.

## Risks
AXML/dex parsing edge cases (mitigate: fixture breadth, fall back to `warn: unparseable` never crash). Scope creep toward runtime (hard rule: reject any task needing a device).
