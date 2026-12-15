# app-audit

Static audit reports for built mobile app artifacts. `app-audit` reads APK, AAB, and IPA files directly and produces scored findings for size, build configuration, framework-specific packaging issues, and iOS packaging risks.

It is designed to feel like Lighthouse for mobile release artifacts: run it locally, save an HTML report, or use score gates in your release pipeline. It never requires a device, simulator, `aapt2`, or `apkanalyzer`.

![Score summary](docs/assets/score-summary.svg)

## Quickstart

```bash
npx app-audit report path/to/app.apk --json
npx app-audit report path/to/app.apk --html app-audit.html
npx app-audit report path/to/app.ipa --fail-under 80 --fail-on-category build-config:75
```

The JSON report includes:

- `artifact`: path, type, size, and detected framework.
- `categories`: scored groups with findings and optional size impact.
- `overallScore`: weighted score from 0 to 100.

## Checks

- Android size breakdown by dex, native libraries, resources, assets, and other entries.
- Duplicate-file and uncompressed-compressible entry detection.
- Build-config findings for debuggable manifests, weak R8 signals, debug symbols, missing baseline profiles, and multi-ABI APKs.
- React Native detection and checks for Hermes, bundle size, plain-bundle module count, and shipped sourcemaps.
- Flutter detection and checks for asset weight, MaterialIcons tree-shaking, JIT artifacts, and missing AOT libraries.
- IPA parsing for `Info.plist`, app/framework/asset size groups, shipped dSYMs, and symbol markers.

## Configuration

Create `.appauditrc` in the working directory or beside the artifact to override scoring penalties:

```json
{
  "weights": {
    "android-debuggable": 100,
    "missing-baseline-profile": 8
  }
}
```

Artifact-local config takes precedence over the current working directory.

## Reports And Gates

```bash
npx app-audit report app-release.apk --html app-audit.html
npx app-audit report app-release.apk --json --fail-under 85
npx app-audit report app-release.apk --fail-on-category size:80 --fail-on-category build-config:90
```

`--fail-under` gates the overall score. `--fail-on-category <id>:<score>` gates a single category and can be passed multiple times.

Copyable pipeline examples live in [docs/ci.md](docs/ci.md). Hosted CI workflow files are intentionally not required by this package.

## Framework Docs

- [React Native checks](docs/react-native.md)
- [Flutter checks](docs/flutter.md)
- [MCP mode](docs/mcp.md)

## Development

```bash
npm ci
npm test
npm run lint
npm run build
```

Fixtures and golden reports are documented in [fixtures/README.md](fixtures/README.md).

## License

MIT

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
