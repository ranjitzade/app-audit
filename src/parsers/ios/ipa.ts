import { parseBuffer } from "bplist-parser";
import { indexArtifact, type ArtifactIndex } from "../android/zipReader.js";
import type { Category, Finding } from "../../report/schema.js";

export interface IpaInfo {
  bundleIdentifier?: string;
  bundleName?: string;
  version?: string;
  build?: string;
}

export interface IpaParseResult {
  index: ArtifactIndex;
  info: IpaInfo;
  groups: {
    frameworks: number;
    assetCatalogs: number;
    app: number;
    other: number;
  };
  findings: Finding[];
}

export async function parseIpa(path: string): Promise<IpaParseResult> {
  const index = await indexArtifact(path);
  const infoEntry = index.entries.find((entry) => /^Payload\/[^/]+\.app\/Info\.plist$/.test(entry.name));
  if (!infoEntry) throw new Error("IPA Info.plist not found");
  const info = decodeInfoPlist(await index.readEntry(infoEntry.name));
  const groups = groupIpaEntries(index);
  const findings = await analyzeIpaFindings(index, groups);
  return { index, info, groups, findings };
}

export function ipaCategory(parsed: IpaParseResult): Category {
  return {
    id: "ios",
    score: 100,
    findings: parsed.findings
  };
}

function decodeInfoPlist(buffer: Buffer): IpaInfo {
  const parsed = parseBuffer(buffer)[0];
  if (!isRecord(parsed)) throw new Error("Unable to parse Info.plist");
  return {
    bundleIdentifier: stringValue(parsed.CFBundleIdentifier),
    bundleName: stringValue(parsed.CFBundleName),
    version: stringValue(parsed.CFBundleShortVersionString),
    build: stringValue(parsed.CFBundleVersion)
  };
}

function groupIpaEntries(index: ArtifactIndex): IpaParseResult["groups"] {
  const groups = { frameworks: 0, assetCatalogs: 0, app: 0, other: 0 };
  for (const entry of index.entries.filter((candidate) => !candidate.name.endsWith("/"))) {
    if (/^Payload\/[^/]+\.app\/Frameworks\//.test(entry.name)) groups.frameworks += entry.uncompressedSize;
    else if (entry.name.endsWith(".car")) groups.assetCatalogs += entry.uncompressedSize;
    else if (/^Payload\/[^/]+\.app\//.test(entry.name)) groups.app += entry.uncompressedSize;
    else groups.other += entry.uncompressedSize;
  }
  return groups;
}

async function analyzeIpaFindings(index: ArtifactIndex, groups: IpaParseResult["groups"]): Promise<Finding[]> {
  const findings: Finding[] = [];
  if (groups.assetCatalogs > 0) {
    findings.push({
      id: "ios-asset-catalogs",
      severity: "info",
      title: "Asset catalogs packaged",
      detail: `Compiled asset catalogs total ${groups.assetCatalogs} bytes.`,
      sizeImpactBytes: groups.assetCatalogs
    });
  }

  const dsym = index.entries.find((entry) => entry.name.includes(".dSYM/"));
  if (dsym) {
    findings.push({
      id: "ios-dsym-shipped",
      severity: "fail",
      title: "dSYM bundle is packaged",
      detail: `${dsym.name} appears to ship debug symbols.`,
      sizeImpactBytes: dsym.uncompressedSize
    });
  }

  const machoEntries = index.entries.filter((entry) => /^Payload\/[^/]+\.app\/(Frameworks\/.*|[^/]+)$/.test(entry.name));
  const bytesByName = await index.readEntries(machoEntries.map((entry) => entry.name));
  for (const entry of machoEntries) {
    const text = bytesByName.get(entry.name)?.toString("latin1") ?? "";
    if (text.includes(".symtab") || text.includes("__DWARF")) {
      findings.push({
        id: "ios-native-symbols",
        severity: "warn",
        title: "Native symbols appear bundled",
        detail: `${entry.name} contains symbol markers.`,
        sizeImpactBytes: entry.uncompressedSize
      });
      break;
    }
  }
  return findings;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}
