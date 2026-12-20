import type { Category, Finding } from "../report/schema.js";
import { APK_LAYOUT, underModuleDir, type ModuleLayout } from "../parsers/android/layout.js";
import type { ArtifactIndex } from "../parsers/android/zipReader.js";

const LARGE_FLUTTER_ASSETS_BYTES = 5_000_000;
const LARGE_MATERIAL_ICONS_BYTES = 500_000;

export async function analyzeFlutter(index: ArtifactIndex, layout: ModuleLayout = APK_LAYOUT): Promise<Category> {
  const findings: Finding[] = [];
  const flutterAssetsBytes = index.entries
    .filter((entry) => isFlutterAsset(entry.name, layout))
    .reduce((total, entry) => total + entry.uncompressedSize, 0);

  if (flutterAssetsBytes >= LARGE_FLUTTER_ASSETS_BYTES) {
    findings.push({
      id: "flutter-assets-large",
      severity: "warn",
      title: "Flutter assets are large",
      detail: `flutter_assets entries total ${flutterAssetsBytes} bytes.`,
      sizeImpactBytes: flutterAssetsBytes
    });
  } else if (flutterAssetsBytes > 0) {
    findings.push({
      id: "flutter-assets-size",
      severity: "info",
      title: "Flutter assets size",
      detail: `flutter_assets entries total ${flutterAssetsBytes} bytes.`,
      sizeImpactBytes: flutterAssetsBytes
    });
  }

  const materialIcons = index.entries.find((entry) => /MaterialIcons/i.test(entry.name));
  if (materialIcons && materialIcons.uncompressedSize >= LARGE_MATERIAL_ICONS_BYTES) {
    findings.push({
      id: "flutter-material-icons-not-shaken",
      severity: "warn",
      title: "MaterialIcons font appears unshaken",
      detail: `${materialIcons.name} is ${materialIcons.uncompressedSize} bytes.`,
      sizeImpactBytes: materialIcons.uncompressedSize
    });
  }

  const jitArtifact = index.entries.find((entry) => /(^|\/)(kernel_blob\.bin|isolate_snapshot_data|vm_snapshot_data)$/.test(entry.name));
  if (jitArtifact) {
    findings.push({
      id: "flutter-jit-artifact",
      severity: "fail",
      title: "Flutter JIT artifact is packaged",
      detail: `${jitArtifact.name} is usually not expected in release AOT artifacts.`,
      sizeImpactBytes: jitArtifact.uncompressedSize
    });
  }

  if (!index.entries.some((entry) => entry.name.endsWith("/libapp.so"))) {
    findings.push({
      id: "flutter-aot-library-missing",
      severity: "warn",
      title: "Flutter AOT library not detected",
      detail: "libapp.so was not found. Release Flutter artifacts usually include an AOT application library."
    });
  }

  return { id: "flutter", score: 100, findings };
}

function isFlutterAsset(name: string, layout: ModuleLayout): boolean {
  return name.startsWith("flutter_assets/") || (underModuleDir(layout, name, "assets/")?.startsWith("flutter_assets/") ?? false);
}
