import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { analyzeSize } from "../src/analyzers/size.js";
import { indexArtifact } from "../src/parsers/android/zipReader.js";
import { createZip } from "./helpers/zipFixture.js";

let tempDir: string | undefined;

afterEach(async () => {
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
  tempDir = undefined;
});

describe("duplicate content scan", () => {
  it("reads thousands of same-size groups in one pass", async () => {
    const entries = [];
    for (let pair = 0; pair < 3000; pair += 1) {
      const bytes = Buffer.from(`pair-${pair}-`.padEnd(64 + pair, "x"));
      entries.push({ name: `assets/a${pair}.bin`, bytes, store: true }, { name: `assets/b${pair}.bin`, bytes, store: true });
    }
    tempDir = await mkdtemp(join(tmpdir(), "appaudit-dup-"));
    const path = join(tempDir, "many.apk");
    await writeFile(path, createZip(entries));
    const index = await indexArtifact(path);
    const started = Date.now();
    const size = await analyzeSize(index);
    expect(Date.now() - started).toBeLessThan(10_000);
    const ids = size.findings.map((finding) => finding.id);
    expect(ids.filter((id) => id === "duplicate-file-content")).toHaveLength(10);
    expect(ids).toContain("duplicate-file-content-summary");
  }, 60_000);
});
