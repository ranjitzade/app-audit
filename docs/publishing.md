# Publishing app-audit 0.2.0

The npm package is published by hand by the repository owner. Builders never run `npm login` or `npm publish`.

## Who does what

- Builders: run the release gate below, open the pull request, and create tags and GitHub releases after the owner confirms the publish.
- Owner: reviews and merges the pull request, then runs `npm login` (2FA) and `npm publish` from an up-to-date `main`.

## Package contents

The tarball ships only:

- `dist/src/` (compiled CLI and library code)
- `docs/*.md` (top-level markdown docs; `docs/plans/` and images are not shipped)
- `README.md`, `LICENSE`, `package.json`

Fixtures, tests and source stay in the repository. No PNG or SVG files are in the tarball.

## Release gate

Run these in order from a clean checkout of the release branch. Stop at the first failure.

1. `npm ci`, then `npm run lint`, `npm run build`, `npm test`, and `npm audit --omit=dev`. The audit must show zero critical and zero high findings.
2. `npm pack` into an empty folder. Install the tarball into a second empty folder and run `npx app-audit report <clean.apk> --json`.
3. Run the same command on the AAB fixture.
4. Run the Action test workflow on the branch with the tarball as `package-spec`.
5. The owner reviews and merges the pull request, then publishes (see below).
6. After the owner confirms the publish, create the `v0.2.0` tag and GitHub release, move the `v0` tag forward, then run the smoke workflow with the default npm spec.

Check the tarball file list with `npm pack --dry-run` before step 2. It must match the list in "Package contents".

## Publish (owner only)

```bash
npm login
npm publish --dry-run
npm publish --access public
npm view app-audit@0.2.0 version
```

Run the dry run first and read its file list. Do not tag before the owner confirms the publish.

## After publish

From a clean machine or a `node:20` container:

```bash
npx app-audit@0.2.0 --version
npx app-audit@0.2.0 report <clean.apk>
```

Check the scorecard, that `report.html` is written, that `--version` prints `0.2.0`, and the exit codes (0, 1, 2).

## Rollback

- Broken release: deprecate it with `npm deprecate app-audit@0.2.0 "<reason>"`, then publish `0.2.1` with the fix. Bump the Action default `package-spec` and move `v0` forward.
- Unpublish only within 72 hours of publish. A removed version number can never be reused, so prefer deprecation.
- Never rewrite or delete the `v0.2.0` tag. If the Action tag is bad, tag a fixed release and move `v0` forward only.
