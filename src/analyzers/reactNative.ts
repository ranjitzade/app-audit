import type { Category, Finding } from "../report/schema.js";
import { APK_LAYOUT, underModuleDir, type ModuleLayout } from "../parsers/android/layout.js";
import type { ArtifactIndex } from "../parsers/android/zipReader.js";

const LARGE_BUNDLE_BYTES = 1_500_000;

export async function analyzeReactNative(index: ArtifactIndex, layout: ModuleLayout = APK_LAYOUT): Promise<Category> {
  const findings: Finding[] = [];
  const bundle = index.entries.find((entry) => underModuleDir(layout, entry.name, "assets/") === "index.android.bundle");
  const hasHermes = index.entries.some((entry) => entry.name.endsWith("/libhermes.so"));

  if (!hasHermes) {
    findings.push({
      id: "rn-hermes-missing",
      severity: "warn",
      title: "Hermes runtime not detected",
      detail: "libhermes.so was not found. React Native apps usually benefit from Hermes in release builds."
    });
  }

  if (bundle) {
    const bundleBytes = await readOptionalEntry(index, bundle.name);
    const moduleCount = bundleBytes && isPlainBundle(bundleBytes) ? countPlainBundleModules(bundleBytes.toString("utf8")) : undefined;
    if (bundle.uncompressedSize >= LARGE_BUNDLE_BYTES) {
      findings.push({
        id: "rn-js-bundle-large",
        severity: "warn",
        title: "Large JavaScript bundle",
        detail: moduleCount == null ? `${bundle.name} is ${bundle.uncompressedSize} bytes.` : `${bundle.name} is ${bundle.uncompressedSize} bytes with roughly ${moduleCount} modules.`,
        sizeImpactBytes: bundle.uncompressedSize
      });
    } else {
      findings.push({
        id: "rn-js-bundle-size",
        severity: "info",
        title: "JavaScript bundle size",
        detail: moduleCount == null ? `${bundle.name} is ${bundle.uncompressedSize} bytes.` : `${bundle.name} is ${bundle.uncompressedSize} bytes with roughly ${moduleCount} modules.`,
        sizeImpactBytes: bundle.uncompressedSize
      });
    }
  }

  /** Bundle metadata (such as the R8 mapping) never reaches a device, so only module content counts. */
  const sourcemaps = index.entries.filter((entry) => /\.map$/i.test(entry.name) && layout.roots.some((root) => entry.name.startsWith(root)));
  for (const sourcemap of sourcemaps) {
    findings.push({
      id: "rn-source-map-shipped",
      severity: "fail",
      title: "Source map is packaged",
      detail: `${sourcemap.name} appears to be shipped in the artifact.`,
      sizeImpactBytes: sourcemap.uncompressedSize
    });
  }

  return { id: "react-native", score: 100, findings };
}

async function readOptionalEntry(index: ArtifactIndex, name: string): Promise<Buffer | undefined> {
  try {
    return await index.readEntry(name);
  } catch {
    return undefined;
  }
}

function countPlainBundleModules(bundle: string): number {
  return (bundle.match(/__d\(/g) ?? []).length;
}

function isPlainBundle(bytes: Buffer): boolean {
  const prefix = bytes.subarray(0, 64).toString("utf8");
  return prefix.includes("__d(") || prefix.includes("(function(") || prefix.includes("function");
}
