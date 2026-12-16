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

  it("renders not-applicable checks with their reason", () => {
    const html = renderHtmlReport({
      artifact: { path: "app.aab", type: "aab", sizeBytes: 10, framework: "native" },
      categories: [{ id: "size", score: 100, findings: [] }],
      overallScore: 100,
      notApplicable: [{ id: "multiple-abis", reason: "A bundle carries every ABI; the store splits it per device." }]
    } satisfies AuditReport);
    expect(html).toContain("Not applicable");
    expect(html).toContain("multiple-abis");
    expect(html).toContain("A bundle carries every ABI; the store splits it per device.");
    expect(html).toContain("bundle size as uploaded, not the per-device download size");
  });

  it("omits the bundle note and the not-applicable section for an apk", () => {
    const html = renderHtmlReport({
      artifact: { path: "app.apk", type: "apk", sizeBytes: 10, framework: "native" },
      categories: [],
      overallScore: 100,
      notApplicable: []
    } satisfies AuditReport);
    expect(html).not.toContain("Not applicable");
    expect(html).not.toContain("per-device download size");
  });
});
