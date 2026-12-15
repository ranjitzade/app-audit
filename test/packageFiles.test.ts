import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BUILT_CLI = join(ROOT, "dist", "src", "cli", "index.js");
const ALLOWED_PATH = /^(dist\/src\/.+|docs\/[^/]+\.md|README\.md|LICENSE|package\.json)$/;
const built = existsSync(BUILT_CLI);

if (!built) {
  console.warn("SKIP test/packageFiles.test.ts: dist/ is missing. Run `npm run build` first.");
}

interface PackEntry {
  filename: string;
  files: { path: string }[];
}

/** Runs a command and returns stdout. Throws with stderr attached on failure. */
function run(command: string, args: string[], cwd: string): string {
  return execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024
  });
}

describe.skipIf(!built)("published file list", () => {
  let paths: string[] = [];

  beforeAll(() => {
    const out = run("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], ROOT);
    const [entry] = JSON.parse(out) as PackEntry[];
    paths = entry?.files.map((file) => file.path) ?? [];
  });

  it("lists only dist/src, markdown docs, README, LICENSE and package.json", () => {
    const stray = paths.filter((path) => !ALLOWED_PATH.test(path));
    expect(stray).toEqual([]);
  });

  it("includes the built CLI entry point", () => {
    expect(paths).toContain("dist/src/cli/index.js");
  });

  it("ships no PNG or SVG files", () => {
    expect(paths.filter((path) => /\.(png|svg)$/.test(path))).toEqual([]);
  });
});

describe.skipIf(!built)("installed package smoke test", () => {
  let packDir = "";
  let installDir = "";
  let binPath = "";

  beforeAll(() => {
    packDir = mkdtempSync(join(tmpdir(), "app-audit-pack-"));
    installDir = mkdtempSync(join(tmpdir(), "app-audit-install-"));
    const [entry] = JSON.parse(
      run("npm", ["pack", "--pack-destination", packDir, "--json", "--ignore-scripts"], ROOT)
    ) as PackEntry[];
    if (!entry) throw new Error("npm pack produced no entry");
    const tarball = join(packDir, entry.filename);
    writeFileSync(join(installDir, "package.json"), JSON.stringify({ name: "app-audit-smoke", private: true }));
    run("npm", ["install", "--no-audit", "--no-fund", "--ignore-scripts", tarball], installDir);
    binPath = join(installDir, "node_modules", ".bin", "app-audit");
  }, 180_000);

  afterAll(() => {
    if (packDir) rmSync(packDir, { recursive: true, force: true });
    if (installDir) rmSync(installDir, { recursive: true, force: true });
  });

  it("installed bin prints the package.json version", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version: string };
    expect(run(binPath, ["--version"], installDir).trim()).toBe(pkg.version);
  }, 60_000);
});
