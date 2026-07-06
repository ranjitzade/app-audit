# Contributing

## Development

```bash
npm ci
npm test
npm run lint
npm run build
```

Keep changes focused on static artifact analysis. The CLI should not require devices, emulators, simulators, native build tools, `aapt2`, or `apkanalyzer`.

## Tests

- Add unit tests for parser, analyzer, scoring, CLI, and MCP behavior changes.
- Update golden fixture reports only when the report schema or intended findings change.
- Keep OSS fixture provenance in `fixtures/README.md`.

## Reports

Reports should stay schema-valid through `src/report/schema.ts`. Findings should be deterministic for the same artifact across repeated runs.

## Security And Privacy

Do not commit private artifacts, secrets, tokens, raw auth headers, production payloads, or organization-internal strings. Use small generated fixtures or public OSS artifacts with clear provenance.
