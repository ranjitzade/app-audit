import type { ArtifactIndex } from "../parsers/android/zipReader.js";

export type Framework = "react-native" | "flutter" | "native";

export function detectFramework(index: ArtifactIndex): Framework {
  if (index.entries.some((entry) => entry.name === "assets/index.android.bundle" || entry.name.endsWith("/libhermes.so"))) {
    return "react-native";
  }
  if (index.entries.some((entry) => entry.name.endsWith("/libflutter.so") || isFlutterAsset(entry.name))) {
    return "flutter";
  }
  return "native";
}

function isFlutterAsset(name: string): boolean {
  return name.startsWith("flutter_assets/") || name.startsWith("assets/flutter_assets/");
}
