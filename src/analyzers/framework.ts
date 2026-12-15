import { APK_LAYOUT, underModuleDir, type ModuleLayout } from "../parsers/android/layout.js";
import type { ArtifactIndex } from "../parsers/android/zipReader.js";

export type Framework = "react-native" | "flutter" | "native";

export function detectFramework(index: ArtifactIndex, layout: ModuleLayout = APK_LAYOUT): Framework {
  if (index.entries.some((entry) => underModuleDir(layout, entry.name, "assets/") === "index.android.bundle" || entry.name.endsWith("/libhermes.so"))) {
    return "react-native";
  }
  if (index.entries.some((entry) => entry.name.endsWith("/libflutter.so") || isFlutterAsset(entry.name, layout))) {
    return "flutter";
  }
  return "native";
}

function isFlutterAsset(name: string, layout: ModuleLayout): boolean {
  return name.startsWith("flutter_assets/") || (underModuleDir(layout, name, "assets/")?.startsWith("flutter_assets/") ?? false);
}
