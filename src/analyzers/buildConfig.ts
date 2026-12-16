import type { Finding, NotApplicable } from "../report/schema.js";
import { APK_LAYOUT, underModuleDir, type AnalyzerCategory, type ModuleLayout } from "../parsers/android/layout.js";
import type { AndroidManifest } from "../parsers/android/binaryXml.js";
import type { ArtifactIndex } from "../parsers/android/zipReader.js";

const ABI_PATTERN = /^([^/]+)\//;
const APK_BASELINE_PROFILE = "assets/dexopt/baseline.prof";
const AAB_BASELINE_PROFILES = [
  "BUNDLE-METADATA/com.android.tools.build.profiles/baseline.prof",
  "BUNDLE-METADATA/assets.dexopt/baseline.prof"
];

export async function analyzeBuildConfig(index: ArtifactIndex, manifest: AndroidManifest, layout: ModuleLayout = APK_LAYOUT): Promise<AnalyzerCategory> {
  const findings: Finding[] = [];

  if (manifest.debuggable) {
    findings.push({
      id: "android-debuggable",
      severity: "fail",
      title: "Android app is debuggable",
      detail: "android:debuggable=true allows debugger attachment in release-like artifacts."
    });
  }

  if (await hasWeakR8Signal(index, layout)) {
    findings.push({
      id: "r8-missing-or-weak",
      severity: "warn",
      title: "R8 obfuscation appears weak or disabled",
      detail: "Dex strings contain many readable Java/Kotlin class names."
    });
  }

  if (await hasNativeDebugSymbols(index, layout)) {
    findings.push({
      id: "native-debug-symbols",
      severity: "warn",
      title: "Native debug symbols appear bundled",
      detail: "Native libraries contain symbol table markers."
    });
  }

  const profilePaths = layout.kind === "aab" ? AAB_BASELINE_PROFILES : [APK_BASELINE_PROFILE];
  if (!index.entries.some((entry) => profilePaths.includes(entry.name))) {
    findings.push({
      id: "baseline-profile-missing",
      severity: "info",
      title: "Baseline profile missing",
      detail: `${profilePaths[0]} was not found.`
    });
  }

  if (layout.kind === "aab") {
    const notApplicable: NotApplicable[] = [
      { id: "multiple-abis", reason: "A bundle carries every ABI; the store splits it per device." }
    ];
    return { id: "build-config", score: 100, findings, notApplicable };
  }

  const abis = new Set(index.entries.map((entry) => ABI_PATTERN.exec(underModuleDir(layout, entry.name, "lib/") ?? "")?.[1]).filter(Boolean));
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

async function hasWeakR8Signal(index: ArtifactIndex, layout: ModuleLayout): Promise<boolean> {
  const dexEntries = index.entries.filter((entry) => entry.name.endsWith(".dex") && (layout.kind === "apk" || underModuleDir(layout, entry.name, "dex/") !== undefined));
  const bytesByName = await readEntryBytes(index, dexEntries);
  for (const entry of dexEntries) {
    const text = bytesByName.get(entry.name)?.toString("latin1") ?? "";
    const matches = text.match(/Lcom\/[A-Za-z0-9_$/-]{8,};/g) ?? [];
    if (matches.length >= 2) return true;
  }
  return false;
}

async function hasNativeDebugSymbols(index: ArtifactIndex, layout: ModuleLayout): Promise<boolean> {
  const libs = index.entries.filter((entry) => entry.name.endsWith(".so") && (layout.kind === "apk" || underModuleDir(layout, entry.name, "lib/") !== undefined));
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
