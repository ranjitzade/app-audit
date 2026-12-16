# CI usage

`app-audit` runs as a report-only step by default. Add `--fail-under` or the Action's `fail-under` input to turn the score into a gate.

## GitHub Action

The repository ships a composite Action. It audits one APK, AAB or IPA, writes the Markdown report to the job summary, and on same-repo pull requests posts or updates one sticky comment.

```yaml
name: app-audit

on:
  pull_request:

permissions:
  contents: read
  pull-requests: write

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Build the app
        run: ./build-app.sh
      - name: Audit the artifact
        uses: ranjitzade/app-audit@v0
        with:
          artifact: build/app/outputs/apk/release/app-release.apk
          fail-under: "80"
```

The Action sets up Node 24 with `actions/setup-node`. That changes the Node version for every later step in the caller's job, so put steps that need a different version before it, or set the version again afterwards.

`pull-requests: write` is required for the sticky comment. Without it the comment step warns and the job still gets the step summary.

### Inputs

| Input | Default | Meaning |
|---|---|---|
| `artifact` | none (required) | Path to the APK, AAB or IPA to audit. Paths with spaces are fine. |
| `fail-under` | `""` | Fail the job when the overall score is below this number. Empty means report only. |
| `comment` | `"true"` | Post or update the sticky pull request comment. Only runs on same-repo pull requests. |
| `package-spec` | `app-audit@<version>` | npm package spec, or a path to a tarball, that provides the `app-audit` command. The default is the version in `package.json`. |

Output: `exit-code` (0 pass, 1 gate breached, 2 could not analyse).

### Gate behaviour

- **Report only (default):** `fail-under` is empty. The job passes whenever the report is written.
- **Gate:** `fail-under` is set and the score is below it. The job fails in the last step with a `::error::` line. The summary and comment are still written first.
- **Could not analyse (exit 2):** the job fails at once with a `::error::` line. This is not a gate breach, so the comment is not updated with a verdict.

### The `.appauditrc` file is part of the gate

An `.appauditrc` committed to the repository changes the penalties, so it changes the score and the gate result. A pull request that edits it can make a failing build pass. Review changes to that file like any other CI configuration.

### Fork pull requests

Forks get a read-only token, so the comment step is skipped by its `if:` condition. The step summary is still written, and the gate still decides the job result. Nothing is posted to the fork's pull request.

### Smoke check after a release

`.github/workflows/action-smoke.yml` runs on `workflow_dispatch` only. It audits `fixtures/clean.apk` with the published package and skips the comment. Run it by hand after the package is published.

## Codemagic

Use the CLI exit codes in a script step. The example keeps the build green on a report, fails on a gate breach, and fails on any analysis error.

```yaml
scripts:
  - name: Audit Android artifact
    script: |
      set +e
      npx --yes app-audit@0.2.0 report --html app-audit.html --fail-under 80 \
        -- build/app/outputs/apk/release/app-release.apk
      code=$?
      set -e
      case "$code" in
        0) echo "app-audit passed" ;;
        1) echo "app-audit gate breached (score below 80)"; exit 1 ;;
        2) echo "app-audit could not analyse the artifact"; exit 2 ;;
        *) echo "app-audit exited with unexpected code $code"; exit "$code" ;;
      esac

artifacts:
  - app-audit.html
```

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Analysed, and every gate passed (or no gate was set). |
| 1 | Analysed, but a gate was breached (`--fail-under` or `--fail-on-category`). |
| 2 | Could not analyse: missing file, not a valid artifact, or bad config. Prints one line to stderr. |

## Gate options

- `--fail-under <score>` exits with code 1 when the overall score is below the threshold.
- `--fail-on-category <id>:<score>` exits with code 1 when a category score is below the threshold. Pass it multiple times for multiple categories.
- `--no-html` skips `report.html`. Use it with `--markdown` when you only want the comment file.
