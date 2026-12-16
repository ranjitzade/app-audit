import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const tsx = resolve("node_modules/.bin/tsx");
const cli = resolve("src/cli/index.ts");
const debuggable = resolve("fixtures/debuggable.apk");
const sample = resolve("fixtures/sample.apk");
let tempDir: string;

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "appaudit-cli-"));
});

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

function run(args: string[], cwd: string = tempDir) {
  return execFileAsync(tsx, [cli, ...args], { cwd });
}

describe("report CLI gates", { timeout: 60_000 }, () => {
  it("writes HTML reports", async () => {
    const output = join(tempDir, "report.html");

    await run(["report", debuggable, "--html", output]);

    const html = await readFile(output, "utf8");
    expect(html).toContain("app-audit");
    expect(html).toContain("android-debuggable");
  });

  it("fails when overall score is below --fail-under", async () => {
    await expect(run(["report", debuggable, "--json", "--fail-under", "99"])).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining("overall score")
    });
  });

  it("fails when a category score is below --fail-on-category", async () => {
    await expect(run(["report", debuggable, "--fail-on-category", "build-config:99", "--no-html"])).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining("build-config")
    });
  });

  it("rejects malformed category gates", async () => {
    await expect(run(["report", debuggable, "--fail-on-category", "build-config:"])).rejects.toMatchObject({
      code: 2,
      stderr: expect.stringContaining("Invalid --fail-on-category")
    });
  });

  it("rejects an unknown category name with one line listing the valid names", async () => {
    const error = await run(["report", debuggable, "--fail-on-category", "buildconfig:50", "--no-html"]).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: 2 });
    const { stderr } = error as { stderr: string };
    expect(stderr).toMatch(/^app-audit: [^\n]*\n$/);
    for (const name of ["size", "build-config", "react-native", "flutter", "ios"]) expect(stderr).toContain(name);
    expect(stderr).toContain("buildconfig");
  });

  it("keeps exit 1 for a known category that this artifact does not have", async () => {
    await expect(run(["report", debuggable, "--fail-on-category", "flutter:50", "--no-html"])).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining("category flutter was not found")
    });
  });

  it("rejects out-of-range category gates", async () => {
    await expect(run(["report", debuggable, "--fail-on-category", "build-config:101"])).rejects.toMatchObject({
      code: 2,
      stderr: expect.stringContaining("Invalid --fail-on-category")
    });
  });
});

describe("exit codes and one-line errors", { timeout: 60_000 }, () => {
  it("prints the package version and exits 0", async () => {
    const { stdout } = await run(["--version"]);
    expect(stdout.trim()).toBe("0.2.0");
  });

  it("prints help and exits 0", async () => {
    const { stdout } = await run(["--help"]);
    expect(stdout).toContain("Usage: app-audit");
  });

  it("exits 2 when no command is given", async () => {
    await expect(run([])).rejects.toMatchObject({ code: 2 });
  });

  it("exits 2 with one stderr line for a missing file", async () => {
    const error = await run(["report", "does-not-exist.apk"]).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: 2 });
    const { stderr } = error as { stderr: string };
    expect(stderr).toMatch(/^app-audit: .*does-not-exist\.apk.*\n$/);
    expect(stderr).not.toContain("    at ");
  });

  it("exits 2 with one stderr line for a non-ZIP file named apk", async () => {
    const file = join(tempDir, "notzip.apk");
    await writeFile(file, "hello");
    const error = await run(["report", file]).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: 2 });
    const { stderr } = error as { stderr: string };
    expect(stderr).toMatch(/^app-audit: [^\n]*\n$/);
    expect(stderr).not.toContain("    at ");
  });

  it("exits 2 with one stderr line for a directory path", async () => {
    const dir = join(tempDir, "folder.apk");
    await mkdir(dir);
    const error = await run(["report", dir]).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: 2 });
    const { stderr } = error as { stderr: string };
    expect(stderr).toMatch(/^app-audit: [^\n]*\n$/);
    expect(stderr).not.toContain("    at ");
  });

  it("exits 2 for an unknown option", async () => {
    await expect(run(["report", "--bogus", sample])).rejects.toMatchObject({ code: 2 });
  });

  it("exits 2 when the artifact argument is missing", async () => {
    await expect(run(["report"])).rejects.toMatchObject({ code: 2 });
  });

  it("exits 0 when --fail-under is met", async () => {
    await expect(run(["report", sample, "--fail-under", "10"])).resolves.toBeDefined();
  });

  it("collapses a multi-line config error to one stderr line", async () => {
    await writeFile(join(tempDir, ".appauditrc"), JSON.stringify({ defaultPenalties: { info: "x" } }));
    await copyFile(sample, join(tempDir, "sample.apk"));
    const error = await run(["report", "sample.apk"]).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: 2 });
    const { stderr } = error as { stderr: string };
    expect(stderr).toMatch(/^[^\n]*\n$/);
  });
});
