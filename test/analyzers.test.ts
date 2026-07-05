import { describe, expect, it } from "vitest";
import { analyzeBuildConfig } from "../src/analyzers/buildConfig.js";
import { analyzeSize } from "../src/analyzers/size.js";
import type { ArtifactIndex } from "../src/parsers/android/zipReader.js";

const bytes = (text: string) => Buffer.from(text);

function fakeIndex(entries: ArtifactIndex["entries"]): ArtifactIndex {
  return {
    path: "fake.apk",
    type: "apk",
    sizeBytes: entries.reduce((total, entry) => total + entry.compressedSize, 0),
    entries,
    readEntry: async (name) => {
      const entry = entries.find((candidate) => candidate.name === name);
      if (!entry?.bytes) throw new Error(`missing ${name}`);
      return entry.bytes;
    }
  };
}

describe("analyzers", () => {
  it("groups artifact size, duplicate content, and compressible stored entries", async () => {
    const index = fakeIndex([
      { name: "classes.dex", compressedSize: 20, uncompressedSize: 100, compressionMethod: 8, bytes: bytes("Lcom/example/MainActivity;") },
      { name: "lib/arm64-v8a/libapp.so", compressedSize: 50, uncompressedSize: 50, compressionMethod: 0, bytes: bytes("ELF symbols") },
      { name: "assets/a.txt", compressedSize: 80, uncompressedSize: 80, compressionMethod: 0, bytes: bytes("same same same same same same same") },
      { name: "res/raw/a.txt", compressedSize: 80, uncompressedSize: 80, compressionMethod: 0, bytes: bytes("same same same same same same same") }
    ]);

    const category = await analyzeSize(index);

    expect(category.id).toBe("size");
    expect(category.groups.native["arm64-v8a"]).toBe(50);
    expect(category.findings.map((finding) => finding.id)).toEqual(
      expect.arrayContaining(["duplicate-file-content", "stored-compressible-entry"])
    );
  });

  it("flags unsafe build configuration signals", async () => {
    const index = fakeIndex([
      { name: "classes.dex", compressedSize: 120, uncompressedSize: 120, compressionMethod: 8, bytes: bytes("Lcom/example/MainActivity; Lcom/example/FeatureManager; Lcom/example/DebugScreen;") },
      { name: "lib/arm64-v8a/libapp.so", compressedSize: 50, uncompressedSize: 50, compressionMethod: 8, bytes: bytes(".symtab") }
    ]);

    const category = await analyzeBuildConfig(index, {
      packageName: "dev.appaudit.sample",
      minSdk: 23,
      targetSdk: 35,
      debuggable: true
    });

    expect(category.findings.map((finding) => finding.id)).toEqual(
      expect.arrayContaining([
        "android-debuggable",
        "r8-missing-or-weak",
        "native-debug-symbols",
        "baseline-profile-missing",
        "multiple-abis"
      ])
    );
  });
});
