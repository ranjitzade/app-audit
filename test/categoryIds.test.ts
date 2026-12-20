import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { auditArtifact } from "../src/audit.js";
import { KNOWN_CATEGORY_IDS } from "../src/report/schema.js";

describe("known category list", () => {
  it("contains every category id an analyzer emits", async () => {
    const files = (await readdir("fixtures")).filter((name) => /\.(apk|aab|ipa)$/.test(name));
    expect(files.length).toBeGreaterThan(0);
    const emitted = new Set<string>();
    for (const file of files) {
      const report = await auditArtifact(join("fixtures", file));
      for (const category of report.categories) emitted.add(category.id);
    }
    const known: readonly string[] = KNOWN_CATEGORY_IDS;
    expect([...emitted].filter((id) => !known.includes(id))).toEqual([]);
    expect([...emitted].sort()).toEqual([...KNOWN_CATEGORY_IDS].sort());
  }, 60_000);
});
