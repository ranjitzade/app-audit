import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import bplistCreator from "bplist-creator";
import { auditArtifact } from "../../src/audit.js";
import { buildManifestFixture } from "../../test/helpers/axmlFixture.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

interface ZipEntryInput {
  name: string;
  bytes: Buffer;
  store?: boolean;
}

await mkdir(root, { recursive: true });

await writeFile(
  join(root, "sample.apk"),
  createZip([
    {
      name: "AndroidManifest.xml",
      bytes: buildManifestFixture({
        packageName: "dev.appaudit.sample",
        minSdk: 23,
        targetSdk: 35,
        debuggable: false
      })
    },
    { name: "classes.dex", bytes: Buffer.from("Lcom/example/MainActivity; Lcom/example/FeatureManager;") },
    { name: "res/raw/message.txt", bytes: Buffer.from("hello sample") },
    { name: "assets/dexopt/baseline.prof", bytes: Buffer.from("profile") }
  ])
);
await writeGolden("sample.apk");

await writeFile(
  join(root, "debuggable.apk"),
  createZip([
    {
      name: "AndroidManifest.xml",
      bytes: buildManifestFixture({
        packageName: "dev.appaudit.debuggable",
        minSdk: 23,
        targetSdk: 35,
        debuggable: true
      })
    },
    { name: "classes.dex", bytes: Buffer.from("Lcom/example/MainActivity; Lcom/example/DebugScreen;") },
    { name: "lib/arm64-v8a/libapp.so", bytes: Buffer.from("ELF .symtab") }
  ])
);
await writeGolden("debuggable.apk");

await writeFile(
  join(root, "multiabi.apk"),
  createZip([
    {
      name: "AndroidManifest.xml",
      bytes: buildManifestFixture({
        packageName: "dev.appaudit.multiabi",
        minSdk: 21,
        targetSdk: 35,
        debuggable: false
      })
    },
    { name: "classes.dex", bytes: Buffer.from("abc") },
    { name: "lib/arm64-v8a/libapp.so", bytes: Buffer.from("ELF") },
    { name: "lib/x86_64/libapp.so", bytes: Buffer.from("ELF") },
    { name: "assets/repeated.txt", bytes: Buffer.from("same same same same same same same"), store: true },
    { name: "res/raw/repeated.txt", bytes: Buffer.from("same same same same same same same"), store: true }
  ])
);
await writeGolden("multiabi.apk");

await writeFile(
  join(root, "clean.apk"),
  createZip([
    {
      name: "AndroidManifest.xml",
      bytes: buildManifestFixture({
        packageName: "dev.appaudit.clean",
        minSdk: 24,
        targetSdk: 35,
        debuggable: false
      })
    },
    { name: "classes.dex", bytes: Buffer.from("La/a; La/b; Lb/a;") },
    { name: "assets/dexopt/baseline.prof", bytes: Buffer.from("profile") },
    { name: "lib/arm64-v8a/libclean.so", bytes: Buffer.from("ELF stripped") }
  ])
);
await writeGolden("clean.apk");

await writeFile(
  join(root, "sample.ipa"),
  createZip([
    {
      name: "Payload/Sample.app/Info.plist",
      bytes: bplistCreator({
        CFBundleIdentifier: "dev.appaudit.sample",
        CFBundleName: "Sample",
        CFBundleShortVersionString: "1.0",
        CFBundleVersion: "1"
      })
    },
    { name: "Payload/Sample.app/Frameworks/Sample.framework/Sample", bytes: Buffer.from("MachO .symtab") },
    { name: "Payload/Sample.app/Assets.car", bytes: Buffer.from("CARHEADER") },
    { name: "Payload/Sample.app.dSYM/Contents/Resources/DWARF/Sample", bytes: Buffer.from("debug symbols") }
  ])
);
await writeGolden("sample.ipa");

async function writeGolden(apkName: string): Promise<void> {
  const report = await auditArtifact(join("fixtures", apkName));
  await writeFile(join(root, apkName.replace(/\.(apk|ipa)$/, ".golden.json")), `${JSON.stringify(report, null, 2)}\n`);
}

function createZip(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const crc = crc32(entry.bytes);
    const compressed = entry.store ? entry.bytes : deflateRawSync(entry.bytes);
    const method = entry.store ? 0 : 8;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(0, 10);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(entry.bytes.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, name, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(0, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(entry.bytes.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);
    offset += local.length + name.length + compressed.length;
  }

  const centralSize = centralParts.reduce((total, part) => total + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, ...centralParts, end]);
}

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}
