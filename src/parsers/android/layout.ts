import type { Category, NotApplicable } from "../../report/schema.js";
import type { ArtifactIndex } from "./zipReader.js";

export interface ModuleLayout {
  kind: "apk" | "aab";
  roots: string[];
}

export type AnalyzerCategory = Category & { notApplicable?: NotApplicable[] };

export const APK_LAYOUT: ModuleLayout = { kind: "apk", roots: [""] };

const MODULE_MANIFEST = /^([^/]+\/)manifest\/AndroidManifest\.xml$/;

/** Finds the module folders of a bundle (`base/` first). APK and IPA inputs get the flat APK layout. */
export function detectLayout(index: ArtifactIndex): ModuleLayout {
  if (index.type !== "aab") return APK_LAYOUT;
  const roots = index.entries.map((entry) => MODULE_MANIFEST.exec(entry.name)?.[1]).filter((root): root is string => root !== undefined);
  if (roots.length === 0) throw new Error("No module manifest found in bundle");
  const unique = [...new Set(roots)].sort((a, b) => a.localeCompare(b));
  return { kind: "aab", roots: [...unique.filter((root) => root === "base/"), ...unique.filter((root) => root !== "base/")] };
}

export function manifestPath(layout: ModuleLayout): string {
  return layout.kind === "aab" ? "base/manifest/AndroidManifest.xml" : "AndroidManifest.xml";
}

/** Returns the path inside `dir` of any module root, or undefined when the entry is not under it. */
export function underModuleDir(layout: ModuleLayout, entryName: string, dir: "lib/" | "assets/" | "res/" | "dex/"): string | undefined {
  for (const root of layout.roots) {
    const prefix = `${root}${dir}`;
    if (entryName.startsWith(prefix)) return entryName.slice(prefix.length);
  }
  return undefined;
}
