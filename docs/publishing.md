# Publishing

This package uses a manual npm release workflow while hosted CI setup is paused.

## Preconditions

- `npm whoami` succeeds for an npm account with publish access.
- The working tree is clean.
- `package.json` has the intended version.

## Release Check

```bash
npm ci
npm run lint
npm test
npm run build
npm pack --dry-run
```

Inspect the dry-run file list before publishing. The package should include `dist/src/`, `docs/`, `README.md`, `LICENSE`, and package metadata only. Fixtures stay in the source repository and are not shipped in the npm tarball.

## Publish

```bash
npm publish --access public
git tag v0.1.0
git push origin v0.1.0
```

Run `npm publish --dry-run` first when changing package contents or release scripts.
