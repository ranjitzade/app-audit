import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { auditArtifact } from "../src/audit.js";
import { AuditReportSchema } from "../src/report/schema.js";
import { detectFramework } from "../src/analyzers/framework.js";
import { analyzeFlutter } from "../src/analyzers/flutter.js";
import { analyzeReactNative } from "../src/analyzers/reactNative.js";
import type { ArtifactIndex } from "../src/parsers/android/zipReader.js";

const bytes = (value: string) => Buffer.from(value);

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
    },
    readEntries: async (names) => {
      const result = new Map<string, Buffer>();
      for (const name of names) {
        const entry = entries.find((candidate) => candidate.name === name);
        if (!entry?.bytes) throw new Error(`missing ${name}`);
        result.set(name, entry.bytes);
      }
      return result;
    },
    visitEntries: async (names, visit) => {
      for (const name of names) {
        const entry = entries.find((candidate) => candidate.name === name);
        if (!entry?.bytes) throw new Error(`missing ${name}`);
        await visit(name, entry.bytes);
      }
    }
  };
}

describe("detectFramework", () => {
  it("detects React Native, Flutter, and native artifacts", () => {
    expect(detectFramework(fakeIndex([{ name: "assets/index.android.bundle", compressedSize: 1, uncompressedSize: 1, compressionMethod: 8 }]))).toBe("react-native");
    expect(detectFramework(fakeIndex([{ name: "lib/arm64-v8a/libflutter.so", compressedSize: 1, uncompressedSize: 1, compressionMethod: 8 }]))).toBe("flutter");
    expect(detectFramework(fakeIndex([{ name: "assets/flutter_assets/AssetManifest.json", compressedSize: 1, uncompressedSize: 1, compressionMethod: 8 }]))).toBe("flutter");
    expect(detectFramework(fakeIndex([{ name: "classes.dex", compressedSize: 1, uncompressedSize: 1, compressionMethod: 8 }]))).toBe("native");
  });
});

describe("analyzeReactNative", () => {
  it("reports Hermes, bundle size/modules, and shipped sourcemaps", async () => {
    const category = await analyzeReactNative(
      fakeIndex([
        { name: "assets/index.android.bundle", compressedSize: 2_000_000, uncompressedSize: 2_000_000, compressionMethod: 8, bytes: bytes("__d(function(){});__d(function(){});") },
        { name: "assets/index.android.bundle.map", compressedSize: 10, uncompressedSize: 10, compressionMethod: 8, bytes: bytes("{}") }
      ])
    );

    expect(category.findings.map((finding) => finding.id)).toEqual(
      expect.arrayContaining(["rn-hermes-missing", "rn-js-bundle-large", "rn-source-map-shipped"])
    );
  });

  it("does not report module counts for Hermes bytecode bundles", async () => {
    const category = await analyzeReactNative(
      fakeIndex([
        { name: "assets/index.android.bundle", compressedSize: 2_000_000, uncompressedSize: 2_000_000, compressionMethod: 8, bytes: Buffer.from([0xc6, 0x1f, 0xbc, 0x03, 0x00]) },
        { name: "lib/arm64-v8a/libhermes.so", compressedSize: 10, uncompressedSize: 10, compressionMethod: 8, bytes: bytes("ELF") }
      ])
    );

    expect(category.findings.find((finding) => finding.id === "rn-js-bundle-large")?.detail).not.toContain("roughly 0 modules");
  });
});

describe("analyzeFlutter", () => {
  it("reports heavy flutter assets, large MaterialIcons font, and JIT artifacts", async () => {
    const category = await analyzeFlutter(
      fakeIndex([
        { name: "flutter_assets/images/hero.png", compressedSize: 6_000_000, uncompressedSize: 6_000_000, compressionMethod: 8 },
        { name: "flutter_assets/fonts/MaterialIcons-Regular.otf", compressedSize: 1_200_000, uncompressedSize: 1_200_000, compressionMethod: 8 },
        { name: "lib/arm64-v8a/libapp.so", compressedSize: 10, uncompressedSize: 10, compressionMethod: 8 },
        { name: "kernel_blob.bin", compressedSize: 10, uncompressedSize: 10, compressionMethod: 8 }
      ])
    );

    expect(category.findings.map((finding) => finding.id)).toEqual(
      expect.arrayContaining(["flutter-assets-large", "flutter-material-icons-not-shaken", "flutter-jit-artifact"])
    );
  });

  it("counts nested assets/flutter_assets paths and reports missing AOT library", async () => {
    const category = await analyzeFlutter(
      fakeIndex([{ name: "assets/flutter_assets/images/hero.png", compressedSize: 6_000_000, uncompressedSize: 6_000_000, compressionMethod: 8 }])
    );

    expect(category.findings.map((finding) => finding.id)).toEqual(expect.arrayContaining(["flutter-assets-large", "flutter-aot-library-missing"]));
  });
});

describe("framework fixtures", () => {
  it("matches committed OSS React Native and Flutter golden reports", async () => {
    const reactNative = await auditArtifact("fixtures/oss-react-native.apk");
    const flutter = await auditArtifact("fixtures/oss-flutter.apk");

    expect(reactNative).toStrictEqual(AuditReportSchema.parse(JSON.parse(await readFile("fixtures/oss-react-native.golden.json", "utf8"))));
    expect(flutter).toStrictEqual(AuditReportSchema.parse(JSON.parse(await readFile("fixtures/oss-flutter.golden.json", "utf8"))));
    expect(reactNative).toMatchObject({
      artifact: { framework: "react-native" },
      categories: expect.arrayContaining([expect.objectContaining({ id: "react-native" })])
    });
    expect(flutter).toMatchObject({
      artifact: { framework: "flutter" },
      categories: expect.arrayContaining([expect.objectContaining({ id: "flutter" })])
    });
    expect(reactNative.categories.find((category) => category.id === "react-native")?.findings.length).toBeGreaterThanOrEqual(2);
    expect(flutter.categories.find((category) => category.id === "flutter")?.findings.length).toBeGreaterThanOrEqual(1);
  }, 20_000);
});
