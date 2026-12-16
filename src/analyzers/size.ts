import { createHash } from "node:crypto";
import type { Finding, NotApplicable } from "../report/schema.js";
import { APK_LAYOUT, underModuleDir, type AnalyzerCategory, type ModuleLayout } from "../parsers/android/layout.js";
import type { ArtifactIndex } from "../parsers/android/zipReader.js";

const MAX_DUPLICATE_FINDINGS = 10;

export interface SizeCategory extends AnalyzerCategory {
  groups: {
    dex: number;
    native: Record<string, number>;
    resources: number;
    assets: number;
    other: number;
  };
}

export async function analyzeSize(index: ArtifactIndex, layout: ModuleLayout = APK_LAYOUT): Promise<SizeCategory> {
  const findings: Finding[] = [];
  const groups: SizeCategory["groups"] = { dex: 0, native: {}, resources: 0, assets: 0, other: 0 };
  const hashes = new Map<string, string[]>();
  const files = index.entries.filter((candidate) => !candidate.name.endsWith("/"));

  for (const entry of files) {
    addToGroup(groups, entry.name, entry.uncompressedSize, layout);
  }

  const storedCandidates = layout.kind === "aab" ? [] : files.filter(shouldCheckStoredCompression);
  const storedBytes = await readEntryBytes(index, storedCandidates);
  for (const entry of storedCandidates) {
    const bytes = storedBytes.get(entry.name);
    if (!bytes) continue;
    if (isCompressible(bytes)) {
      findings.push({
        id: "stored-compressible-entry",
        severity: "warn",
        title: "Compressible entry is stored uncompressed",
        detail: `${entry.name} is stored without ZIP compression.`,
        sizeImpactBytes: entry.uncompressedSize
      });
    }
  }

  const duplicateCandidates = duplicateSizeGroups(files.filter((candidate) => layout.kind !== "aab" || !isBundleMetadata(candidate.name))).flat();
  const digests = await hashEntries(index, duplicateCandidates);
  for (const entry of duplicateCandidates) {
    const hash = digests.get(entry.name);
    if (!hash) continue;
    hashes.set(hash, [...(hashes.get(hash) ?? []), entry.name]);
  }

  const duplicates = [...hashes.values()]
    .filter((names) => names.length > 1)
    .map((names) => ({ names, impact: duplicateImpact(index, names) }))
    .sort((a, b) => b.impact - a.impact);

  for (const duplicate of duplicates.slice(0, MAX_DUPLICATE_FINDINGS)) {
    findings.push({
      id: "duplicate-file-content",
      severity: "warn",
      title: "Duplicate file content",
      detail: `${duplicate.names.join(", ")} have identical content.`,
      sizeImpactBytes: duplicate.impact
    });
  }

  const remainingDuplicates = duplicates.slice(MAX_DUPLICATE_FINDINGS);
  if (remainingDuplicates.length > 0) {
    findings.push({
      id: "duplicate-file-content-summary",
      severity: "info",
      title: "Additional duplicate file groups",
      detail: `${remainingDuplicates.length} smaller duplicate file groups were omitted from detailed output.`,
      sizeImpactBytes: remainingDuplicates.reduce((total, duplicate) => total + duplicate.impact, 0)
    });
  }

  if (layout.kind === "aab") {
    const notApplicable: NotApplicable[] = [
      { id: "stored-compressible-entry", reason: "The store recompresses bundle entries when it builds device APKs." }
    ];
    return { id: "size", score: 100, findings, groups, notApplicable };
  }
  return { id: "size", score: 100, findings, groups };
}

/** Hashes entries in one pass and keeps only the digests, never the file bytes. */
async function hashEntries(index: ArtifactIndex, entries: ArtifactIndex["entries"]): Promise<Map<string, string>> {
  const digests = new Map<string, string>();
  const missingNames: string[] = [];
  for (const entry of entries) {
    if (entry.bytes) digests.set(entry.name, sha256(entry.bytes));
    else missingNames.push(entry.name);
  }
  await index.visitEntries(missingNames, (name, bytes) => {
    digests.set(name, sha256(bytes));
  });
  return digests;
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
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

function addToGroup(groups: SizeCategory["groups"], name: string, size: number, layout: ModuleLayout): void {
  if (name.endsWith(".dex")) {
    groups.dex += size;
    return;
  }
  const abi = /^([^/]+)\//.exec(underModuleDir(layout, name, "lib/") ?? "")?.[1];
  if (abi) {
    groups.native[abi] = (groups.native[abi] ?? 0) + size;
    return;
  }
  if (underModuleDir(layout, name, "res/") !== undefined) groups.resources += size;
  else if (underModuleDir(layout, name, "assets/") !== undefined) groups.assets += size;
  else groups.other += size;
}

function duplicateImpact(index: ArtifactIndex, names: string[]): number {
  return names.slice(1).reduce((total, name) => total + (index.entries.find((entry) => entry.name === name)?.uncompressedSize ?? 0), 0);
}

/** Module manifests, bundle metadata and config pb files (BundleConfig.pb, module root pb) repeat by design. A pb under assets is content. */
function isBundleMetadata(name: string): boolean {
  return (
    name.startsWith("BUNDLE-METADATA/") ||
    name.endsWith("/manifest/AndroidManifest.xml") ||
    name === "BundleConfig.pb" ||
    /^[^/]+\/[^/]+\.pb$/.test(name)
  );
}

function duplicateSizeGroups(entries: ArtifactIndex["entries"]): ArtifactIndex["entries"][] {
  const bySize = new Map<number, ArtifactIndex["entries"]>();
  for (const entry of entries) {
    if (entry.uncompressedSize === 0) continue;
    bySize.set(entry.uncompressedSize, [...(bySize.get(entry.uncompressedSize) ?? []), entry]);
  }
  return [...bySize.values()].filter((group) => group.length > 1);
}

function shouldCheckStoredCompression(entry: ArtifactIndex["entries"][number]): boolean {
  return entry.compressionMethod === 0 && /\.(txt|json|xml|html|css|js|map|properties|proto|csv|svg|lottie)$/i.test(entry.name);
}

function isCompressible(bytes: Buffer): boolean {
  if (bytes.length < 16) return false;
  const unique = new Set(bytes).size;
  return unique / bytes.length < 0.8;
}
