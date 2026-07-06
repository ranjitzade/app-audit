# CI usage

`app-audit` can run as a report-only step or as a score gate. CI integration is documented as copyable commands; no hosted CI config is required in this repo.

## GitHub Actions

```yaml
name: app-audit

on:
  pull_request:
  push:
    branches: [main]

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci
      - run: npm run build
      - run: npx app-audit report path/to/app.apk --json --fail-under 80 --fail-on-category build-config:75
```

## Codemagic

```yaml
scripts:
  - name: Audit Android artifact
    script: |
      npm ci
      npm run build
      npx app-audit report build/app/outputs/apk/release/app-release.apk --html app-audit.html --fail-under 80

artifacts:
  - app-audit.html
```

## Gate options

- `--fail-under <score>` exits with code 1 when the overall score is below the threshold.
- `--fail-on-category <id>:<score>` exits with code 1 when a category score is below the threshold. Pass it multiple times for multiple categories.
