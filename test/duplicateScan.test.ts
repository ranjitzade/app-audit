import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { analyzeSize } from "../src/analyzers/size.js";
import { indexArtifact, type ArtifactIndex } from "../src/parsers/android/zipReader.js";
import { createZip } from "./helpers/zipFixture.js";

let tempDir: string | undefined;

afterEach(async () => {
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
  tempDir = undefined;
});

describe("duplicate content scan", () => {
  it("reads thousands of same-size groups in one pass over the archive", async () => {
    const entries = [];
    for (let pair = 0; pair < 3000; pair += 1) {
      const bytes = Buffer.from(`pair-${pair}-`.padEnd(64 + pair, "x"));
      entries.push({ name: `assets/a${pair}.bin`, bytes, store: true }, { name: `assets/b${pair}.bin`, bytes, store: true });
    }
    tempDir = await mkdtemp(join(tmpdir(), "appaudit-dup-"));
    const path = join(tempDir, "many.apk");
    await writeFile(path, createZip(entries));
    const real = await indexArtifact(path);
    let passes = 0;
    const index: ArtifactIndex = {
      ...real,
      readEntry: (name) => {
        passes += 1;
        return real.readEntry(name);
      },
      readEntries: (names) => {
        passes += 1;
        return real.readEntries(names);
      },
      visitEntries: (names, visit) => {
        passes += 1;
        return real.visitEntries(names, visit);
      }
    };
    const size = await analyzeSize(index);
    expect(passes).toBe(1);
    const ids = size.findings.map((finding) => finding.id);
    expect(ids.filter((id) => id === "duplicate-file-content")).toHaveLength(10);
    expect(ids).toContain("duplicate-file-content-summary");
  }, 60_000);

  it("never holds more than one candidate in memory and reads the archive once", async () => {
    const texts = ["alpha-content", "bravo-content", "alpha-content", "bravo-content"];
    const entries: ArtifactIndex["entries"] = texts.map((text, i) => ({
      name: `assets/f${i}.bin`,
      compressedSize: text.length,
      uncompressedSize: text.length,
      compressionMethod: 8
    }));
    let passes = 0;
    let live = 0;
    let peak = 0;
    const index: ArtifactIndex = {
      path: "fake.apk",
      type: "apk",
      sizeBytes: 100,
      entries,
      readEntry: async () => {
        throw new Error("unexpected readEntry");
      },
      readEntries: async () => {
        throw new Error("readEntries keeps every buffer; duplicates must use visitEntries");
      },
      visitEntries: async (names, visit) => {
        passes += 1;
        for (const name of names) {
          live += 1;
          peak = Math.max(peak, live);
          const i = Number(/f(\d)/.exec(name)?.[1]);
          await visit(name, Buffer.from(texts[i] ?? ""));
          live -= 1;
        }
      }
    };
    const size = await analyzeSize(index);
    expect(passes).toBe(1);
    expect(peak).toBe(1);
    expect(size.findings.filter((finding) => finding.id === "duplicate-file-content")).toHaveLength(2);
  });

  it("the zip reader finishes one visit before it reads the next entry", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "appaudit-visit-"));
    const path = join(tempDir, "visit.apk");
    await writeFile(path, createZip([1, 2, 3, 4].map((n) => ({ name: `assets/${n}.bin`, bytes: Buffer.from(`entry-${n}`) }))));
    const index = await indexArtifact(path);
    let running = 0;
    let peak = 0;
    const seen: string[] = [];
    await index.visitEntries(["assets/1.bin", "assets/3.bin", "assets/4.bin"], async (name) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      seen.push(name);
      running -= 1;
    });
    expect(peak).toBe(1);
    expect(seen.sort()).toEqual(["assets/1.bin", "assets/3.bin", "assets/4.bin"]);
  });
});
