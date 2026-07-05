import type { Category, Finding } from "../report/schema.js";
import type { AndroidManifest } from "../parsers/android/binaryXml.js";
import type { ArtifactIndex } from "../parsers/android/zipReader.js";

const ABI_PATTERN = /^lib\/([^/]+)\//;

export async function analyzeBuildConfig(index: ArtifactIndex, manifest: AndroidManifest): Promise<Category> {
  const findings: Finding[] = [];

  if (manifest.debuggable) {
    findings.push({
      id: "android-debuggable",
      severity: "fail",
      title: "Android app is debuggable",
      detail: "android:debuggable=true allows debugger attachment in release-like artifacts."
    });
  }

  if (await hasWeakR8Signal(index)) {
    findings.push({
      id: "r8-missing-or-weak",
      severity: "warn",
      title: "R8 obfuscation appears weak or disabled",
      detail: "Dex strings contain many readable Java/Kotlin class names."
    });
  }

  if (await hasNativeDebugSymbols(index)) {
    findings.push({
      id: "native-debug-symbols",
      severity: "warn",
      title: "Native debug symbols appear bundled",
      detail: "Native libraries contain symbol table markers."
    });
  }

  if (!index.entries.some((entry) => entry.name === "assets/dexopt/baseline.prof")) {
    findings.push({
      id: "baseline-profile-missing",
      severity: "info",
      title: "Baseline profile missing",
      detail: "assets/dexopt/baseline.prof was not found."
    });
  }

  const abis = new Set(index.entries.map((entry) => ABI_PATTERN.exec(entry.name)?.[1]).filter(Boolean));
  if (!manifest.split && abis.size >= 1) {
    findings.push({
      id: "multiple-abis",
      severity: abis.size > 1 ? "warn" : "info",
      title: "Native libraries are packaged in the APK",
      detail: `APK contains native libraries for ${[...abis].join(", ")}.`
    });
  }

  return { id: "build-config", score: 100, findings };
}

async function hasWeakR8Signal(index: ArtifactIndex): Promise<boolean> {
  const dexEntries = index.entries.filter((entry) => entry.name.endsWith(".dex"));
  const bytesByName = await readEntryBytes(index, dexEntries);
  for (const entry of dexEntries) {
    const text = bytesByName.get(entry.name)?.toString("latin1") ?? "";
    const matches = text.match(/Lcom\/[A-Za-z0-9_$/-]{8,};/g) ?? [];
    if (matches.length >= 2) return true;
  }
  return false;
}

async function hasNativeDebugSymbols(index: ArtifactIndex): Promise<boolean> {
  const libs = index.entries.filter((entry) => entry.name.endsWith(".so"));
  const bytesByName = await readEntryBytes(index, libs);
  for (const entry of libs) {
    const text = bytesByName.get(entry.name)?.toString("latin1") ?? "";
    if (text.includes(".symtab") || text.includes(".debug_info")) return true;
  }
  return false;
}

async function readEntryBytes(index: ArtifactIndex, entries: ArtifactIndex["entries"]): Promise<Map<string, Buffer>> {
  const result = new Map<string, Buffer>();
  const missingNames: string[] = [];
  for (const entry of entries) {
    if (entry.bytes) result.set(entry.name, entry.bytes);
    else missingNames.push(entry.name);
  }
  if (missingNames.length > 0) {
    for (const [name, bytes] of await index.readEntries(missingNames)) {
      result.set(name, bytes);
    }
  }
  return result;
}
