import { execFile } from "node:child_process";
import { cp, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditArtifact } from "../src/audit.js";
import { AuditReportSchema } from "../src/report/schema.js";

const execFileAsync = promisify(execFile);

describe("auditArtifact and CLI", () => {
  it("returns schema-valid JSON report with scored categories", async () => {
    const report = await auditArtifact("fixtures/sample.apk");

    expect(AuditReportSchema.parse(report)).toStrictEqual(report);
    expect(report.artifact).toMatchObject({
      path: "fixtures/sample.apk",
      type: "apk",
      framework: "native"
    });
    expect(report.categories.map((category) => category.id)).toEqual(["size", "build-config"]);
    expect(report.categories.find((category) => category.id === "build-config")?.score).toBe(85);
    expect(report.overallScore).toBe(93);
  });

});

describe("report output flag matrix", () => {
  let cwd: string;
  const debuggable = resolve("fixtures/debuggable.apk");
  const tsx = resolve("node_modules/.bin/tsx");
  const cli = resolve("src/cli/index.ts");

  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "appaudit-matrix-"));
  });

  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  function run(args: string[]) {
    return execFileAsync(tsx, [cli, ...args], { cwd, env: { ...process.env, NO_COLOR: "1" } });
  }

  it("prints the scorecard and writes report.html with no flags", async () => {
    const { stdout, stderr } = await run(["report", debuggable]);

    expect(stdout.startsWith("app-audit 0.2.0")).toBe(true);
    expect(stderr).toContain("Wrote report.html");
    expect(await readdir(cwd)).toEqual(["report.html"]);
    expect(stdout).toMatchSnapshot();
  });

  it("prints only JSON and writes nothing with --json", async () => {
    const { stdout } = await run(["report", debuggable, "--json"]);

    expect(AuditReportSchema.parse(JSON.parse(stdout)).artifact.type).toBe("apk");
    expect(await readdir(cwd)).toEqual([]);
  });

  it("writes the HTML to the given path with --html", async () => {
    const { stdout } = await run(["report", debuggable, "--html", "out.html"]);

    expect(stdout.startsWith("app-audit 0.2.0")).toBe(true);
    expect(await readdir(cwd)).toEqual(["out.html"]);
    expect(stdout).toMatchSnapshot();
  });

  it("keeps stdout as JSON when --json and --html are combined", async () => {
    const { stdout, stderr } = await run(["report", debuggable, "--json", "--html", "out.html"]);

    expect(() => AuditReportSchema.parse(JSON.parse(stdout))).not.toThrow();
    expect(stderr).toContain("Wrote out.html");
    expect(await readdir(cwd)).toEqual(["out.html"]);
  });

  it("writes no file with --no-html", async () => {
    await run(["report", debuggable, "--no-html"]);

    expect(await readdir(cwd)).toEqual([]);
  });

  it("writes the Markdown summary with --markdown", async () => {
    await run(["report", debuggable, "--markdown", "c.md", "--no-html"]);

    const markdown = await readFile(join(cwd, "c.md"), "utf8");
    expect(markdown.split("\n")[0]).toBe("<!-- app-audit-comment -->");
    expect(await readdir(cwd)).toEqual(["c.md"]);
  });

  it("shows the gate verdict on stdout and in the Markdown when --fail-under is breached", async () => {
    const error = await run(["report", debuggable, "--fail-under", "80", "--markdown", "c.md", "--no-html"]).catch(
      (caught: unknown) => caught
    );

    expect(error).toMatchObject({ code: 1, stdout: expect.stringContaining("FAIL (gate: --fail-under 80)") });
    expect(await readFile(join(cwd, "c.md"), "utf8")).toContain("(gate 80: failed)");
  });

  it("exits 2 with one stderr line when the package version cannot be read", async () => {
    await cp(resolve("src"), join(cwd, "src"), { recursive: true });
    await symlink(resolve("node_modules"), join(cwd, "node_modules"));
    await writeFile(join(cwd, "package.json"), JSON.stringify({ name: "other", type: "module" }));

    const error = await execFileAsync(tsx, [join(cwd, "src/cli/index.ts"), "--version"], { cwd }).catch(
      (caught: unknown) => caught
    );

    expect(error).toMatchObject({ code: 2 });
    const { stderr } = error as { stderr: string };
    expect(stderr).toMatch(/^app-audit: [^\n]*\n$/);
    expect(stderr).not.toContain("    at ");
  });
});
