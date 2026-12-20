import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { auditArtifact } from "../src/audit.js";
import { indexArtifact } from "../src/parsers/android/zipReader.js";
import { createZip, type ZipEntryInput } from "./helpers/zipFixture.js";

let tempDir: string | undefined;

afterEach(async () => {
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
  tempDir = undefined;
});

const HERMES_MAGIC = Buffer.from([0xc6, 0x1f, 0xbc, 0x03, 0xc1, 0x03, 0x19, 0x1f]);

async function buildBundle(): Promise<string> {
  const manifest = await (await indexArtifact("fixtures/sample.aab")).readEntry("base/manifest/AndroidManifest.xml");
  const text = (name: string, content: string): ZipEntryInput => ({ name, bytes: Buffer.from(content) });
  const libs = ["arm64-v8a", "armeabi-v7a", "x86", "x86_64"].flatMap((abi) => [
    text(`base/lib/${abi}/libhermes.so`, `hermes runtime for ${abi}`),
    text(`base/lib/${abi}/libappmodules.so`, `app modules for ${abi}`)
  ]);
  const entries: ZipEntryInput[] = [
    text("BundleConfig.pb", "bundle-config"),
    { name: "base/manifest/AndroidManifest.xml", bytes: manifest },
    { name: "feature/manifest/AndroidManifest.xml", bytes: manifest },
    { name: "assetpack/manifest/AndroidManifest.xml", bytes: manifest },
    text("base/resources.pb", "base resources"),
    text("base/native.pb", "base native"),
    text("feature/resources.pb", "base resources"),
    text("base/dex/classes.dex", "dex 035 base one"),
    text("base/dex/classes2.dex", "dex 035 base two, longer"),
    text("feature/dex/classes.dex", "dex 035 feature"),
    ...libs,
    { name: "base/assets/index.android.bundle", bytes: Buffer.concat([HERMES_MAGIC, Buffer.from("hermes bytecode payload")]) },
    text("feature/assets/feature.json", '{"feature":true}'),
    text("assetpack/assets/pack.bin", "asset pack payload"),
    text("BUNDLE-METADATA/com.android.tools.build.obfuscation/proguard.map", "com.example.A -> a.a:"),
    text("BUNDLE-METADATA/com.android.tools.build.profiles/baseline.prof", "baseline profile bytes"),
    text("BUNDLE-METADATA/com.android.tools.build.debugsymbols/arm64-v8a/libhermes.so.sym", ".symtab debug symbols")
  ];
  tempDir = await mkdtemp(join(tmpdir(), "appaudit-rn-bundle-"));
  const path = join(tempDir, "rn.aab");
  await writeFile(path, createZip(entries));
  return path;
}

describe("a bundle shaped like a real react native app", () => {
  it("raises none of the bundle-only false alarms", async () => {
    const report = await auditArtifact(await buildBundle());
    const findings = report.categories.flatMap((category) => category.findings.map((finding) => finding.id));
    expect(report.artifact.type).toBe("aab");
    expect(report.artifact.framework).toBe("react-native");
    expect(findings).not.toContain("rn-source-map-shipped");
    expect(findings).not.toContain("multiple-abis");
    expect(findings).not.toContain("native-debug-symbols");
    expect(findings).not.toContain("baseline-profile-missing");
    expect(findings).not.toContain("rn-hermes-missing");
    expect(findings).not.toContain("duplicate-file-content");
    expect(report.notApplicable.map((item) => item.id)).toEqual(expect.arrayContaining(["multiple-abis"]));
  });
});
