import { extname } from "node:path";
import { analyzeBuildConfig } from "./analyzers/buildConfig.js";
import { analyzeFlutter } from "./analyzers/flutter.js";
import { detectFramework } from "./analyzers/framework.js";
import { analyzeReactNative } from "./analyzers/reactNative.js";
import { analyzeSize } from "./analyzers/size.js";
import { decodeManifest } from "./parsers/android/binaryXml.js";
import { detectLayout, manifestPath, type AnalyzerCategory } from "./parsers/android/layout.js";
import { decodeProtoManifest } from "./parsers/android/protoManifest.js";
import { indexArtifact } from "./parsers/android/zipReader.js";
import { ipaCategory, parseIpa } from "./parsers/ios/ipa.js";
import { AuditReportSchema, type AuditReport, type Category, type NotApplicable } from "./report/schema.js";
import { scoreCategories } from "./scoring/score.js";
import { loadWeights } from "./scoring/weights.js";

export async function auditArtifact(path: string): Promise<AuditReport> {
  const index = await indexArtifact(path);
  if (index.type === "unknown") {
    throw new Error(`Unsupported artifact type: ${extname(path)}. Expected .apk, .aab or .ipa.`);
  }
  if (index.type === "ipa") {
    const parsed = await parseIpa(path);
    const categories = [ipaCategory(parsed)];
    const scored = scoreCategories(categories, await loadWeights(path));
    return AuditReportSchema.parse({
      artifact: {
        path,
        type: "ipa",
        sizeBytes: index.sizeBytes,
        framework: "ios"
      },
      categories: scored.categories,
      overallScore: scored.overallScore
    });
  }
  const layout = detectLayout(index);
  const manifestBytes = await index.readEntry(manifestPath(layout));
  const manifest = layout.kind === "aab" ? decodeProtoManifest(manifestBytes) : decodeManifest(manifestBytes);
  const framework = detectFramework(index, layout);
  const size = await analyzeSize(index, layout);
  const buildConfig = await analyzeBuildConfig(index, manifest, layout);
  const frameworkCategory = framework === "react-native" ? await analyzeReactNative(index, layout) : framework === "flutter" ? await analyzeFlutter(index, layout) : undefined;
  const categories: Category[] = [stripExtra(size), stripExtra(buildConfig), ...(frameworkCategory ? [frameworkCategory] : [])];
  const notApplicable: NotApplicable[] = [...(size.notApplicable ?? []), ...(buildConfig.notApplicable ?? [])];
  const scored = scoreCategories(categories, await loadWeights(path));
  return AuditReportSchema.parse({
    artifact: {
      path,
      type: index.type,
      sizeBytes: index.sizeBytes,
      framework
    },
    categories: scored.categories,
    overallScore: scored.overallScore,
    notApplicable
  });
}

function stripExtra(category: AnalyzerCategory): Category {
  return {
    id: category.id,
    score: category.score,
    findings: category.findings
  };
}
