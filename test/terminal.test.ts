import { describe, expect, it } from "vitest";
import { auditArtifact } from "../src/audit.js";
import type { AuditReport, Finding } from "../src/report/schema.js";
import { groupedTopIssues, renderScorecard, shouldUseColor, topIssues } from "../src/report/terminal.js";

function synthetic(findings: Finding[], extra: Partial<AuditReport> = {}): AuditReport {
  return {
    artifact: { path: "x/app.apk", type: "apk", sizeBytes: 1000, framework: "native" },
    categories: [{ id: "size", score: 90, findings }],
    overallScore: 90,
    notApplicable: [],
    ...extra
  };
}

function finding(id: string, severity: Finding["severity"], sizeImpactBytes?: number): Finding {
  return { id, severity, title: id, detail: "d", ...(sizeImpactBytes === undefined ? {} : { sizeImpactBytes }) };
}

describe("renderScorecard", () => {
  it("renders header, overall, bars and top issues for debuggable.apk", async () => {
    const report = await auditArtifact("fixtures/debuggable.apk");
    const out = renderScorecard(report, { version: "0.2.0", color: false });
    expect(out.split("\n")[0]).toMatch(/^app-audit 0\.2\.0 {3}debuggable\.apk {3}apk, native,/);
    expect(out).toContain("Overall   51 / 100");
    const overall = out.split("\n").find((line) => line.startsWith("Overall")) ?? "";
    expect(overall).not.toMatch(/PASS|FAIL/);
    const bar = "#".repeat(Math.round(1 / 5)) + "-".repeat(20 - Math.round(1 / 5));
    expect(out).toMatch(new RegExp(`build-config\\s+1\\s+${bar}`));
    const afterTop = out.split("Top issues")[1] ?? "";
    const firstRow = afterTop.split("\n").find((line) => line.trim().length > 0) ?? "";
    expect(firstRow).toContain("FAIL  android-debuggable");
  });

  it("shows the gate verdict", async () => {
    const report = await auditArtifact("fixtures/debuggable.apk");
    const out = renderScorecard(report, {
      version: "0.2.0",
      color: false,
      gate: { failUnder: 80, categoryGates: [], passed: false }
    });
    expect(out).toContain("FAIL (gate: --fail-under 80)");
    const passed = renderScorecard(report, {
      version: "0.2.0",
      color: false,
      gate: { failUnder: 10, categoryGates: [{ id: "size", score: 5 }], passed: true }
    });
    expect(passed).toContain("PASS (gate: --fail-under 10, --fail-on-category size:5)");
  });

  it("prints none when there are no warn or fail findings", () => {
    const out = renderScorecard(synthetic([finding("a", "info")]), { version: "0.2.0", color: false });
    expect(out).toContain("Top issues\n  none");
  });

  it("prints a not applicable block", () => {
    const out = renderScorecard(synthetic([], { notApplicable: [{ id: "multiple-abis", reason: "r" }] }), {
      version: "0.2.0",
      color: false
    });
    expect(out).toContain("Not applicable");
    expect(out).toMatch(/multiple-abis\s+r/);
  });

  it("notes the uploaded size for bundles", () => {
    const base = synthetic([]);
    const out = renderScorecard({ ...base, artifact: { ...base.artifact, type: "aab" } }, { version: "0.2.0", color: false });
    expect(out).toContain("bundle size as uploaded, not the per-device download size");
  });

  it("only emits ANSI codes when color is on", () => {
    const report = synthetic([finding("a", "fail")]);
    expect(renderScorecard(report, { version: "0.2.0", color: false })).not.toContain("\u001b[");
    expect(renderScorecard(report, { version: "0.2.0", color: true })).toContain("\u001b[");
  });
});

describe("topIssues", () => {
  it("ranks by size impact among equal severities", () => {
    const issues = topIssues(synthetic([finding("small", "warn", 100), finding("big", "warn", 500)]), 5);
    expect(issues.map((i) => i.finding.id)).toEqual(["big", "small"]);
  });

  it("ranks fail before a larger warn and never lists info", () => {
    const issues = topIssues(
      synthetic([finding("warn-big", "warn", 9000), finding("fail-small", "fail"), finding("note", "info", 99999)]),
      5
    );
    expect(issues.map((i) => i.finding.id)).toEqual(["fail-small", "warn-big"]);
  });

  it("keeps report order on ties and honours the limit", () => {
    const issues = topIssues(synthetic([finding("a", "warn"), finding("b", "warn"), finding("c", "warn")]), 2);
    expect(issues.map((i) => i.finding.id)).toEqual(["a", "b"]);
  });
});

describe("grouped top issues", () => {
  const repeated = [
    ...Array.from({ length: 10 }, () => finding("duplicate-file-content", "warn", 100)),
    finding("other", "warn", 5)
  ];

  it("groups findings with the same id into one counted row", () => {
    const grouped = groupedTopIssues(synthetic(repeated), 5);
    expect(grouped.map((g) => [g.finding.id, g.count])).toEqual([
      ["duplicate-file-content", 10],
      ["other", 1]
    ]);
  });

  it("applies the limit to groups, not findings", () => {
    const grouped = groupedTopIssues(synthetic([...repeated, finding("third", "warn")]), 3);
    expect(grouped).toHaveLength(3);
  });

  it("prints the count in the scorecard only when above one", () => {
    const out = renderScorecard(synthetic(repeated), { version: "0.2.0", color: false });
    expect(out).toContain("  WARN  duplicate-file-content  duplicate-file-content (10)\n");
    expect(out).toContain("  WARN  other  other\n");
  });

  it("keeps the report itself ungrouped", () => {
    const report = synthetic(repeated);
    groupedTopIssues(report, 5);
    expect(report.categories[0]?.findings).toHaveLength(11);
  });
});

describe("shouldUseColor", () => {
  it("respects NO_COLOR and TTY", () => {
    expect(shouldUseColor({ NO_COLOR: "1" }, true)).toBe(false);
    expect(shouldUseColor({}, false)).toBe(false);
    expect(shouldUseColor({}, true)).toBe(true);
    expect(shouldUseColor({ NO_COLOR: "" }, true)).toBe(true);
  });
});
