import { describe, expect, it } from "vitest";
import { auditArtifact } from "../src/audit.js";
import { parseIpa } from "../src/parsers/ios/ipa.js";

describe("parseIpa", () => {
  it("parses IPA Info.plist, size breakdown, and symbol findings", async () => {
    const parsed = await parseIpa("fixtures/sample.ipa");

    expect(parsed.info).toMatchObject({
      bundleIdentifier: "dev.appaudit.sample",
      bundleName: "Sample"
    });
    expect(parsed.groups.frameworks).toBeGreaterThan(0);
    expect(parsed.findings.map((finding) => finding.id)).toEqual(
      expect.arrayContaining(["ios-dsym-shipped", "ios-native-symbols", "ios-asset-catalogs"])
    );
  });

  it("returns a scored IPA report from auditArtifact", async () => {
    const report = await auditArtifact("fixtures/sample.ipa");

    expect(report.artifact).toMatchObject({ type: "ipa", framework: "ios" });
    expect(report.categories.map((category) => category.id)).toEqual(["ios"]);
  });
});
