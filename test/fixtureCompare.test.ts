import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { auditArtifact } from "../src/audit.js";
import type { AuditReport } from "../src/report/schema.js";

function findingIds(report: AuditReport): string[] {
  return report.categories.flatMap((category) => category.findings.map((finding) => finding.id));
}

describe("clean versus debuggable fixtures", () => {
  it("clean has no warn or fail finding", async () => {
    const report = await auditArtifact("fixtures/clean.apk");
    const severe = report.categories.flatMap((category) => category.findings).filter((finding) => finding.severity !== "info");

    expect(severe).toEqual([]);
    expect(findingIds(report)).not.toContain("r8-missing-or-weak");
    expect(findingIds(report)).not.toContain("android-debuggable");
  });

  it("debuggable carries android-debuggable and scores below clean", async () => {
    const clean = await auditArtifact("fixtures/clean.apk");
    const debuggable = await auditArtifact("fixtures/debuggable.apk");

    expect(findingIds(debuggable)).toContain("android-debuggable");
    expect(debuggable.overallScore).toBe(51);
    expect(debuggable.overallScore).toBeLessThan(clean.overallScore);
  });

  it("clean has the expected scores", async () => {
    const report = await auditArtifact("fixtures/clean.apk");
    const score = (id: string): number | undefined => report.categories.find((category) => category.id === id)?.score;

    expect(score("size")).toBe(100);
    expect(score("build-config")).toBe(92);
    expect(report.overallScore).toBe(96);
  });

  it("clean matches its golden", async () => {
    const report = await auditArtifact("fixtures/clean.apk");
    const golden: unknown = JSON.parse(await readFile("fixtures/clean.golden.json", "utf8"));

    expect(report).toEqual(golden);
  });
});
