import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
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
      framework: "unknown"
    });
    expect(report.categories.map((category) => category.id)).toEqual(["size", "build-config"]);
    expect(report.categories.find((category) => category.id === "build-config")?.score).toBe(85);
    expect(report.overallScore).toBe(93);
  });

  it("prints JSON for report --json and exits zero", async () => {
    const { stdout } = await execFileAsync("tsx", ["src/cli/index.ts", "report", "fixtures/sample.apk", "--json"]);
    const report = AuditReportSchema.parse(JSON.parse(stdout));

    expect(report.artifact.path).toBe("fixtures/sample.apk");
  });
});
