import { copyFile, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { auditArtifact } from "../src/audit.js";
import { indexArtifact } from "../src/parsers/android/zipReader.js";
import { decodeProtoManifest } from "../src/parsers/android/protoManifest.js";
import { AuditReportSchema } from "../src/report/schema.js";
import { analyzeBuildConfig } from "../src/analyzers/buildConfig.js";
import { detectFramework } from "../src/analyzers/framework.js";
import { analyzeSize } from "../src/analyzers/size.js";
import { analyzeReactNative } from "../src/analyzers/reactNative.js";
import { APK_LAYOUT, detectLayout, manifestPath, underModuleDir } from "../src/parsers/android/layout.js";
import type { ArtifactIndex } from "../src/parsers/android/zipReader.js";
import { scoreCategories } from "../src/scoring/score.js";
import { DEFAULT_WEIGHTS } from "../src/scoring/weights.js";

type Entry = ArtifactIndex["entries"][number];

function entry(name: string, text: string, method = 8): Entry {
  const bytes = Buffer.from(text);
  return { name, compressedSize: bytes.length, uncompressedSize: bytes.length, compressionMethod: method, bytes };
}

function fakeIndex(entries: Entry[], type: ArtifactIndex["type"] = "aab"): ArtifactIndex {
  return {
    path: "fake.aab",
    type,
    sizeBytes: entries.reduce((total, item) => total + item.compressedSize, 0),
    entries,
    readEntry: async (name) => {
      const found = entries.find((candidate) => candidate.name === name);
      if (!found?.bytes) throw new Error(`missing ${name}`);
      return found.bytes;
    },
    readEntries: async (names) => new Map(await Promise.all(names.map(async (name) => [name, await fakeIndex(entries, type).readEntry(name)] as const))),
    visitEntries: async (names, visit) => {
      for (const name of names) await visit(name, await fakeIndex(entries, type).readEntry(name));
    }
  };
}

const MANIFEST = { packageName: "dev.appaudit.bundle", minSdk: 24, targetSdk: 35, debuggable: false };
const modules = [entry("feature/manifest/AndroidManifest.xml", "m"), entry("base/manifest/AndroidManifest.xml", "m")];

describe("module layout", () => {
  it("lists module roots with base first", () => {
    const layout = detectLayout(fakeIndex(modules));
    expect(layout).toEqual({ kind: "aab", roots: ["base/", "feature/"] });
    expect(manifestPath(layout)).toBe("base/manifest/AndroidManifest.xml");
    expect(manifestPath(APK_LAYOUT)).toBe("AndroidManifest.xml");
  });

  it("uses the flat layout for an apk and rejects a bundle without a module manifest", () => {
    expect(detectLayout(fakeIndex([entry("AndroidManifest.xml", "m")], "apk"))).toBe(APK_LAYOUT);
    expect(() => detectLayout(fakeIndex([entry("base/dex/classes.dex", "d")]))).toThrow("No module manifest found in bundle");
  });

  it("maps entries under any module directory", () => {
    const layout = detectLayout(fakeIndex(modules));
    expect(underModuleDir(layout, "feature/lib/x86_64/b.so", "lib/")).toBe("x86_64/b.so");
    expect(underModuleDir(layout, "BUNDLE-METADATA/lib/a.so", "lib/")).toBeUndefined();
    expect(underModuleDir(APK_LAYOUT, "assets/a.json", "assets/")).toBe("a.json");
  });
});

describe("aab aware analyzers", () => {
  it("sums native libraries across modules and counts module resources", async () => {
    const index = fakeIndex([
      ...modules,
      entry("base/lib/arm64-v8a/a.so", "aaaa"),
      entry("feature/lib/arm64-v8a/b.so", "bb"),
      entry("base/res/x.png", "xxx")
    ]);
    const size = await analyzeSize(index, detectLayout(index));
    expect(size.groups.native["arm64-v8a"]).toBe(6);
    expect(size.groups.resources).toBe(3);
  });

  it("reads debug symbols from libraries but not from bundle metadata", async () => {
    const meta = fakeIndex([...modules, entry("BUNDLE-METADATA/com.android.tools.build.debugsymbols/arm64-v8a/libx.so.sym", ".symtab")]);
    const lib = fakeIndex([...modules, entry("base/lib/arm64-v8a/liby.so", ".symtab")]);
    const metaIds = (await analyzeBuildConfig(meta, MANIFEST, detectLayout(meta))).findings.map((finding) => finding.id);
    const libIds = (await analyzeBuildConfig(lib, MANIFEST, detectLayout(lib))).findings.map((finding) => finding.id);
    expect(metaIds).not.toContain("native-debug-symbols");
    expect(libIds).toContain("native-debug-symbols");
  });

  it("does not report multiple ABIs and marks the check not applicable", async () => {
    const index = fakeIndex([...modules, entry("base/lib/arm64-v8a/a.so", "a"), entry("base/lib/x86_64/a.so", "a")]);
    const category = await analyzeBuildConfig(index, MANIFEST, detectLayout(index));
    expect(category.findings.map((finding) => finding.id)).not.toContain("multiple-abis");
    expect(category.notApplicable).toContainEqual({ id: "multiple-abis", reason: "A bundle carries every ABI; the store splits it per device." });
  });

  it("does not flag stored compressible entries and marks the check not applicable", async () => {
    const index = fakeIndex([...modules, entry("base/assets/a.json", '{"a":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}', 0)]);
    const category = await analyzeSize(index, detectLayout(index));
    expect(category.findings.map((finding) => finding.id)).not.toContain("stored-compressible-entry");
    expect(category.notApplicable).toContainEqual({ id: "stored-compressible-entry", reason: "The store recompresses bundle entries when it builds device APKs." });
  });

  it("detects react native from a module asset", () => {
    const index = fakeIndex([...modules, entry("base/assets/index.android.bundle", "__d(")]);
    expect(detectFramework(index, detectLayout(index))).toBe("react-native");
    expect(detectFramework(index)).toBe("native");
  });

  it("finds the baseline profile in bundle metadata only", async () => {
    const withProfile = fakeIndex([...modules, entry("BUNDLE-METADATA/com.android.tools.build.profiles/baseline.prof", "p")]);
    const apkStyle = fakeIndex([...modules, entry("base/assets/dexopt/baseline.prof", "p")]);
    const found = await analyzeBuildConfig(withProfile, MANIFEST, detectLayout(withProfile));
    const missing = await analyzeBuildConfig(apkStyle, MANIFEST, detectLayout(apkStyle));
    expect(found.findings.map((finding) => finding.id)).not.toContain("baseline-profile-missing");
    expect(missing.findings.map((finding) => finding.id)).toContain("baseline-profile-missing");
  });

  it("scores the same with or without the not-applicable signals", async () => {
    const noisy = fakeIndex([...modules, entry("base/lib/arm64-v8a/a.so", "a"), entry("base/lib/x86_64/a.so", "bb"), entry("base/assets/a.json", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", 0)]);
    const quiet = fakeIndex([...modules, entry("base/lib/arm64-v8a/a.so", "a")]);
    const scoreOf = async (index: ArtifactIndex) => {
      const layout = detectLayout(index);
      const size = await analyzeSize(index, layout);
      const build = await analyzeBuildConfig(index, MANIFEST, layout);
      return scoreCategories(
        [
          { id: size.id, score: size.score, findings: size.findings },
          { id: build.id, score: build.score, findings: build.findings }
        ],
        DEFAULT_WEIGHTS
      ).categories.map((category) => [category.id, category.score]);
    };
    expect(await scoreOf(noisy)).toEqual(await scoreOf(quiet));
  });
});

describe("auditArtifact on fixtures/sample.aab", () => {
  let tempDir: string | undefined;

  afterEach(async () => {
    if (tempDir) await rm(tempDir, { recursive: true, force: true });
    tempDir = undefined;
  });

  it("decodes the real bundletool manifest", async () => {
    const index = await indexArtifact("fixtures/sample.aab");
    const manifest = decodeProtoManifest(await index.readEntry("base/manifest/AndroidManifest.xml"));
    expect(manifest.packageName).toBe("dev.appaudit.bundle");
    expect(manifest.minSdk).toBe(24);
    expect(manifest.targetSdk).toBe(35);
    expect(manifest.debuggable).toBe(true);
    expect(manifest.permissions).toContain("android.permission.INTERNET");
  });

  it("audits the bundle with not-applicable checks and no native debug symbol finding", async () => {
    const report = await auditArtifact("fixtures/sample.aab");
    const findings = report.categories.flatMap((category) => category.findings.map((finding) => finding.id));
    expect(report.artifact.type).toBe("aab");
    expect(findings).toContain("android-debuggable");
    expect(findings).toContain("r8-missing-or-weak");
    expect(findings).not.toContain("native-debug-symbols");
    expect(findings).not.toContain("multiple-abis");
    expect(report.notApplicable.map((item) => item.id)).toContain("multiple-abis");
    for (const category of report.categories) expect(category).not.toHaveProperty("notApplicable");
  });

  it("equals the committed golden report", async () => {
    const golden = AuditReportSchema.parse(JSON.parse(await readFile("fixtures/sample-aab.golden.json", "utf8")));
    expect(await auditArtifact("fixtures/sample.aab")).toStrictEqual(golden);
  });

  it("rejects an unsupported extension with a one-line message", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "appaudit-zip-"));
    const copy = join(tempDir, "x.zip");
    await copyFile("fixtures/sample.apk", copy);
    await expect(auditArtifact(copy)).rejects.toThrow("Unsupported artifact type: .zip. Expected .apk, .aab or .ipa.");
  });
});

describe("bundle metadata is not app content", () => {
  it("does not flag the R8 mapping file as a shipped source map", async () => {
    const index = fakeIndex([
      ...modules,
      entry("base/assets/index.android.bundle", "__d("),
      entry("BUNDLE-METADATA/com.android.tools.build.obfuscation/proguard.map", "a -> b:")
    ]);
    const category = await analyzeReactNative(index, detectLayout(index));
    expect(category.findings.map((finding) => finding.id)).not.toContain("rn-source-map-shipped");
  });

  it("still flags a source map inside a module", async () => {
    const index = fakeIndex([...modules, entry("base/assets/index.android.bundle", "__d("), entry("base/assets/index.android.bundle.map", "{}")]);
    const category = await analyzeReactNative(index, detectLayout(index));
    expect(category.findings.map((finding) => finding.id)).toContain("rn-source-map-shipped");
  });

  it("ignores manifests, bundle metadata and pb config files when looking for duplicates", async () => {
    const index = fakeIndex([
      entry("base/manifest/AndroidManifest.xml", "same-manifest"),
      entry("feature/manifest/AndroidManifest.xml", "same-manifest"),
      entry("BundleConfig.pb", "same-config"),
      entry("BUNDLE-METADATA/a/one.txt", "same-meta"),
      entry("BUNDLE-METADATA/b/two.txt", "same-meta"),
      entry("base/native.pb", "same-pb"),
      entry("feature/native.pb", "same-pb"),
      entry("base/assets/a.txt", "same-asset"),
      entry("feature/assets/b.txt", "same-asset")
    ]);
    const size = await analyzeSize(index, detectLayout(index));
    const duplicates = size.findings.filter((finding) => finding.id === "duplicate-file-content");
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]?.detail).toContain("base/assets/a.txt");
  });

  it("checks a pb file under assets for duplicates but still ignores module config pb files", async () => {
    const index = fakeIndex([
      ...modules,
      entry("base/resources.pb", "same-res"),
      entry("feature/resources.pb", "same-res"),
      entry("base/assets/model.pb", "same-model"),
      entry("feature/assets/model.pb", "same-model")
    ]);
    const size = await analyzeSize(index, detectLayout(index));
    const duplicates = size.findings.filter((finding) => finding.id === "duplicate-file-content");
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]?.detail).toContain("base/assets/model.pb");
  });
});
