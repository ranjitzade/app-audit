import { describe, expect, it } from "vitest";
import { auditArtifact } from "../src/audit.js";
import { COMMENT_MARKER, renderMarkdown } from "../src/report/markdown.js";
import type { AuditReport, Finding } from "../src/report/schema.js";

function synthetic(findings: Finding[], extra: Partial<AuditReport> = {}): AuditReport {
  return {
    artifact: { path: "x/app.apk", type: "apk", sizeBytes: 1000, framework: "native" },
    categories: [{ id: "size", score: 90, findings }],
    overallScore: 90,
    notApplicable: [],
    ...extra
  };
}

describe("renderMarkdown", () => {
  it("renders a failed gate for debuggable.apk", async () => {
    const report = await auditArtifact("fixtures/debuggable.apk");
    const out = renderMarkdown(report, { failUnder: 80, categoryGates: [], passed: false });
    expect(out.startsWith("<!-- app-audit-comment -->\n### app-audit: 51 / 100 (gate 80: failed)\n")).toBe(true);
    expect(COMMENT_MARKER).toBe("<!-- app-audit-comment -->");
    expect(out).toContain("| Category | Score |");
    expect(out).toContain("| build-config |");
    expect(out).toContain("| Check | Severity |");
    expect(out).toContain("| android-debuggable | fail |");
    expect(out).toMatch(/\|\n\n\| Check/);
  });

  it("renders a passed gate and a bare heading without a gate", async () => {
    const report = await auditArtifact("fixtures/debuggable.apk");
    expect(renderMarkdown(report, { failUnder: 10, categoryGates: [], passed: true })).toContain("(gate 10: passed)");
    expect(renderMarkdown(report).split("\n")[1]).toBe("### app-audit: 51 / 100");
  });

  it("groups repeated findings into one row with a count", () => {
    const dup = { id: "duplicate-file-content", severity: "warn" as const, title: "Duplicate file content", detail: "d" };
    const out = renderMarkdown(synthetic([dup, dup, dup]));
    expect(out).toContain("| duplicate-file-content | warn | Duplicate file content (3) |");
    expect(out.match(/\| duplicate-file-content \|/g)).toHaveLength(1);
  });

  it("says so when nothing is warn or fail", () => {
    const out = renderMarkdown(synthetic([{ id: "a", severity: "info", title: "t", detail: "d" }]));
    expect(out).toContain("No warn or fail findings.");
    expect(out).not.toContain("| Check |");
  });

  it("neutralises pipes, backticks, newlines, html and mentions in untrusted text", () => {
    const evil = "a|b `c`\n\n<img src=x onerror=1> <!-- app-audit-comment --> @bob [l](http://x) &amp; ![i](u)";
    const report = synthetic(
      [{ id: "x|y", severity: "fail", title: evil, detail: "d" }],
      {
        artifact: { path: `dir/${evil}.apk`, type: "apk", sizeBytes: 1, framework: evil },
        categories: [{ id: "cat|`", score: 5, findings: [{ id: "x|y", severity: "fail", title: evil, detail: "d" }] }]
      }
    );
    const out = renderMarkdown(report, { failUnder: 80, categoryGates: [], passed: false });
    expect(out.split(COMMENT_MARKER).length).toBe(2);
    expect(out).not.toMatch(/<(?!!-- app-audit-comment)/);
    expect(out).not.toMatch(/[^\\]\|[^ \n]/);
    expect(out).not.toContain("@bob");
    expect(out).not.toContain("](");
    expect(out).not.toMatch(/(?<!\\)`/);
    const cols = (row: string): number => row.replace(/\\\|/g, "").split("|").length;
    const rows = out.split("\n").filter((l) => l.startsWith("|"));
    expect(rows).toHaveLength(6);
    expect(rows.slice(0, 3).map(cols)).toEqual([4, 4, 4]);
    expect(rows.slice(3).map(cols)).toEqual([5, 5, 5]);
    const checkRows = out.split("\n").filter((l) => l.includes("x\\|y"));
    expect(checkRows).toHaveLength(1);
    expect(checkRows[0]!.replace(/\\\|/g, "").split("|")).toHaveLength(5);
  });
});
