# app-audit

Static audit for built mobile app artifacts. Point it at an APK, AAB or IPA and it prints a scorecard, writes a self-contained `report.html`, and can fail your CI job when the score drops. It reads the file only: no device, no simulator, no `aapt2`, no `apkanalyzer`.

![HTML report for a React Native APK](https://raw.githubusercontent.com/ranjitzade/app-audit/main/docs/assets/report.png)

## Install and quickstart

Needs Node 20 or newer.

```bash
npx app-audit report app-release.apk
```

Real output for the open source React Native app in `fixtures/oss-react-native.apk`. Findings with the same id are grouped into one row with a count:

```text
Wrote report.html
app-audit 0.2.0   oss-react-native.apk   apk, react-native, 27.0 MB

Overall   74 / 100

Categories
  size           69  ##############------
  build-config   73  ###############-----
  react-native   80  ################----

Top issues
  WARN  rn-js-bundle-large  Large JavaScript bundle
  WARN  duplicate-file-content  Duplicate file content (10)
  WARN  r8-missing-or-weak  R8 obfuscation appears weak or disabled
  WARN  multiple-abis  Native libraries are packaged in the APK
  WARN  rn-hermes-missing  Hermes runtime not detected
```

The default run writes `report.html` in the current folder. The same command works on `.aab` and `.ipa` files. No other file extension is accepted.

## Flags

| Flag | What it does |
| --- | --- |
| `--json` | Print the JSON report to stdout instead of the scorecard. Writes no file unless `--html` is also given. |
| `--html <path>` | Write the HTML report to `<path>` (default `report.html`). |
| `--no-html` | Do not write an HTML report. |
| `--markdown <path>` | Write a Markdown summary, the text the GitHub Action posts as a pull request comment. |
| `--fail-under <score>` | Exit 1 when the overall score is below `<score>`. |
| `--fail-on-category <category:score>` | Exit 1 when one category is below its score. Repeat the flag for more categories. Categories: `size`, `build-config`, `react-native`, `flutter`, `ios`. |

Status lines such as `Wrote report.html` go to stderr, so `--json` output stays parseable. Colour is off when `NO_COLOR` is set or output is not a terminal.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | The artifact was analysed and every gate passed (or no gate was set). |
| 1 | The artifact was analysed and a gate was breached. |
| 2 | The artifact could not be analysed: missing or unreadable file, unsupported type, bad flag or bad config. One line on stderr, no stack trace. |

A gate run on the same app (`--fail-under 90`), then a missing file:

```text
Overall   74 / 100   FAIL (gate: --fail-under 90)
...
overall score 74 is below 90
```

```text
$ npx app-audit report nope.apk
app-audit: ENOENT: no such file or directory, stat 'nope.apk'
```

The first exits 1, the second exits 2. `--fail-on-category` with a name that is not a known category is also exit 2.

## What it checks

- Android size breakdown by dex, native libraries, resources, assets and other entries.
- Duplicate-file and stored-but-compressible entry detection.
- Build config: debuggable manifest, weak or missing R8 signals, bundled native debug symbols, missing baseline profile, multi-ABI APKs.
- React Native: Hermes, JavaScript bundle size, source maps in the artifact. See [docs/react-native.md](docs/react-native.md).
- Flutter: asset weight, MaterialIcons tree-shaking, JIT artifacts, missing AOT library. See [docs/flutter.md](docs/flutter.md).
- iOS (IPA): `Info.plist`, app, framework and asset sizes, shipped dSYMs, symbol markers.

### Android App Bundles

For an `.aab`, app-audit audits the bundle as uploaded. Per-device download size needs the store's splitting and is out of scope, so the size category is the bundle size, not what a phone downloads.

Checks that do not make sense for a bundle are listed under "Not applicable" and never change the score. Real output for the bundle in `fixtures/sample.aab` (shortened):

```text
app-audit 0.2.0   sample.aab   aab, native, 0.0 MB
Size is the bundle size as uploaded, not the per-device download size.
...
Not applicable
  stored-compressible-entry  The store recompresses bundle entries when it builds device APKs.
  multiple-abis  A bundle carries every ABI; the store splits it per device.
```

How far this is verified: the manifest reader is tested on a small bundle built with bundletool and on synthetic bundles shaped like a React Native app (base module, a feature module, an asset pack, native libraries for four ABIs). It has not been run against a bundle published to a store.

## Scoring

Each category starts at 100 and every finding in it subtracts a penalty, never going below 0. The overall score is the plain average of the category scores, rounded. These are the default penalties:

<!-- scoring-table:start -->
| Finding | Penalty |
| --- | --- |
| Default for `info` findings | 2 |
| Default for `warn` findings | 10 |
| Default for `fail` findings | 35 |
| `android-debuggable` | 60 |
| `r8-missing-or-weak` | 15 |
| `native-debug-symbols` | 12 |
| `baseline-profile-missing` | 4 |
| `multiple-abis` | 8 |
| `duplicate-file-content` | 3 |
| `duplicate-file-content-summary` | 1 |
| `stored-compressible-entry` | 2 |

Other findings use the default penalty for their severity.
<!-- scoring-table:end -->

## Configuration

Create `.appauditrc` in the working directory or beside the artifact to change penalties. If both exist, both apply. A value in the file beside the artifact overrides the same value in the working folder's file.

```json
{
  "defaultPenalties": { "warn": 8 },
  "findings": {
    "android-debuggable": 100,
    "baseline-profile-missing": 8
  }
}
```

The file is strict. An unknown key, a misspelled finding id or a negative number exits 2 and names the key:

```text
app-audit: Invalid .appauditrc (...): unknown key weights
```

## CI

A composite GitHub Action runs the audit, writes the report to the job summary and, on pull requests from the same repository, posts one sticky comment. It is report-only unless you set `fail-under`.

```yaml
permissions:
  contents: read
  pull-requests: write

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: ./build-app.sh
      - uses: ranjitzade/app-audit@v0
        with:
          artifact: build/app/outputs/apk/release/app-release.apk
          fail-under: "80"
```

`pull-requests: write` is needed for the comment. Inputs, fork behaviour and a Codemagic example are in [docs/ci.md](docs/ci.md).

## What this does not do

- It does not check code signing, and it does not analyse iOS signing or provisioning.
- It uses no runtime or device data: no startup time, memory, crashes or real download size.
- Its findings are heuristics, not proof. A clean score does not mean the app is safe or small.
- "R8 weak or missing" is a signal read from the artifact, not a verification of your R8 configuration.
- It does not read source code, only the built file.
- It does not give per-device download sizes for bundles.
- It makes no network calls and starts no shell commands from `src/`. A test scans the source for network and shell use and fails on a match. That is a guard against regressions, not a proof.

## MCP

`npx app-audit mcp` starts a stdio MCP server with two tools, `audit_artifact` and `get_findings`. Setup is in [docs/mcp.md](docs/mcp.md).

## Development

```bash
npm ci
npm run lint
npm run build
npm test
```

Fixtures and golden reports are documented in [fixtures/README.md](fixtures/README.md). Publishing is a manual owner step, see [docs/publishing.md](docs/publishing.md).

## License

MIT
