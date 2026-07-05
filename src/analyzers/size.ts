import { createHash } from "node:crypto";
import type { Category, Finding } from "../report/schema.js";
import type { ArtifactIndex } from "../parsers/android/zipReader.js";

export interface SizeCategory extends Category {
  groups: {
    dex: number;
    native: Record<string, number>;
    resources: number;
    assets: number;
    other: number;
  };
}

export async function analyzeSize(index: ArtifactIndex): Promise<SizeCategory> {
  const findings: Finding[] = [];
  const groups: SizeCategory["groups"] = { dex: 0, native: {}, resources: 0, assets: 0, other: 0 };
  const hashes = new Map<string, string[]>();

  for (const entry of index.entries.filter((candidate) => !candidate.name.endsWith("/"))) {
    addToGroup(groups, entry.name, entry.uncompressedSize);
    const bytes = entry.bytes ?? (await index.readEntry(entry.name));
    const hash = createHash("sha256").update(bytes).digest("hex");
    hashes.set(hash, [...(hashes.get(hash) ?? []), entry.name]);
    if (entry.compressionMethod === 0 && isCompressible(entry.name, bytes)) {
      findings.push({
        id: "stored-compressible-entry",
        severity: "warn",
        title: "Compressible entry is stored uncompressed",
        detail: `${entry.name} is stored without ZIP compression.`,
        sizeImpactBytes: entry.uncompressedSize
      });
    }
  }

  for (const names of hashes.values()) {
    if (names.length > 1) {
      findings.push({
        id: "duplicate-file-content",
        severity: "warn",
        title: "Duplicate file content",
        detail: `${names.join(", ")} have identical content.`,
        sizeImpactBytes: duplicateImpact(index, names)
      });
    }
  }

  return { id: "size", score: 100, findings, groups };
}

function addToGroup(groups: SizeCategory["groups"], name: string, size: number): void {
  if (name.endsWith(".dex")) {
    groups.dex += size;
    return;
  }
  const abi = /^lib\/([^/]+)\//.exec(name)?.[1];
  if (abi) {
    groups.native[abi] = (groups.native[abi] ?? 0) + size;
    return;
  }
  if (name.startsWith("res/")) groups.resources += size;
  else if (name.startsWith("assets/")) groups.assets += size;
  else groups.other += size;
}

function duplicateImpact(index: ArtifactIndex, names: string[]): number {
  return names.slice(1).reduce((total, name) => total + (index.entries.find((entry) => entry.name === name)?.uncompressedSize ?? 0), 0);
}

function isCompressible(name: string, bytes: Buffer): boolean {
  if (/\.(png|jpg|jpeg|webp|gif|mp3|mp4|so|dex)$/i.test(name)) return false;
  if (bytes.length < 16) return false;
  const unique = new Set(bytes).size;
  return unique / bytes.length < 0.8;
}
