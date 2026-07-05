import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
let tempDir: string | undefined;

afterEach(async () => {
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
  tempDir = undefined;
});

describe("report CLI gates", () => {
  it("writes HTML reports", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "appaudit-html-"));
    const output = join(tempDir, "report.html");

    await execFileAsync("tsx", ["src/cli/index.ts", "report", "fixtures/debuggable.apk", "--html", output]);

    const html = await readFile(output, "utf8");
    expect(html).toContain("app-audit");
    expect(html).toContain("android-debuggable");
  });

  it("fails when overall score is below --fail-under", async () => {
    await expect(
      execFileAsync("tsx", ["src/cli/index.ts", "report", "fixtures/debuggable.apk", "--json", "--fail-under", "99"])
    ).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("overall score") });
  });

  it("fails when a category score is below --fail-on-category", async () => {
    await expect(
      execFileAsync("tsx", ["src/cli/index.ts", "report", "fixtures/debuggable.apk", "--fail-on-category", "build-config:99"])
    ).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("build-config") });
  });

  it("rejects malformed category gates", async () => {
    await expect(
      execFileAsync("tsx", ["src/cli/index.ts", "report", "fixtures/debuggable.apk", "--fail-on-category", "build-config:"])
    ).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("Invalid --fail-on-category") });
  });

  it("rejects out-of-range category gates", async () => {
    await expect(
      execFileAsync("tsx", ["src/cli/index.ts", "report", "fixtures/debuggable.apk", "--fail-on-category", "build-config:101"])
    ).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("Invalid --fail-on-category") });
  });
});
