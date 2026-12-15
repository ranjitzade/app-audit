import { describe, expect, it } from "vitest";
import { renderHtmlReport } from "../src/report/html.js";
import type { AuditReport } from "../src/report/schema.js";

describe("renderHtmlReport", () => {
  it("renders a self-contained scored report with category dials and findings", () => {
    const html = renderHtmlReport({
      artifact: { path: "fixtures/debuggable.apk", type: "apk", sizeBytes: 1234, framework: "unknown" },
      categories: [
        {
          id: "build-config",
          score: 42,
          findings: [{ id: "android-debuggable", severity: "fail", title: "Debuggable", detail: "debuggable=true", sizeImpactBytes: 2048 }]
        }
      ],
      overallScore: 42,
      notApplicable: []
    } satisfies AuditReport);

    expect(html).toContain("<!doctype html>");
    expect(html).toContain("fixtures/debuggable.apk");
    expect(html).toContain("build-config");
    expect(html).toContain("Debuggable");
    expect(html).toContain("2.0 KB");
    expect(html).toContain("score-dial");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("http://");
    expect(html).not.toContain("https://");
  });
});
