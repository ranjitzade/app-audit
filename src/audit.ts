import { analyzeBuildConfig } from "./analyzers/buildConfig.js";
import { analyzeFlutter } from "./analyzers/flutter.js";
import { detectFramework } from "./analyzers/framework.js";
import { analyzeReactNative } from "./analyzers/reactNative.js";
import { analyzeSize } from "./analyzers/size.js";
import { decodeManifest } from "./parsers/android/binaryXml.js";
import { indexArtifact } from "./parsers/android/zipReader.js";
import { ipaCategory, parseIpa } from "./parsers/ios/ipa.js";
import { AuditReportSchema, type AuditReport, type Category } from "./report/schema.js";
import { scoreCategories } from "./scoring/score.js";
import { loadWeights } from "./scoring/weights.js";

export async function auditArtifact(path: string): Promise<AuditReport> {
  const index = await indexArtifact(path);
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
  const manifestBytes = await index.readEntry("AndroidManifest.xml");
  const manifest = decodeManifest(manifestBytes);
  const framework = detectFramework(index);
  const size = await analyzeSize(index);
  const buildConfig = await analyzeBuildConfig(index, manifest);
  const frameworkCategory = framework === "react-native" ? await analyzeReactNative(index) : framework === "flutter" ? await analyzeFlutter(index) : undefined;
  const categories: Category[] = [stripExtra(size), buildConfig, ...(frameworkCategory ? [frameworkCategory] : [])];
  const scored = scoreCategories(categories, await loadWeights(path));
  return AuditReportSchema.parse({
    artifact: {
      path,
      type: index.type,
      sizeBytes: index.sizeBytes,
      framework
    },
    categories: scored.categories,
    overallScore: scored.overallScore
  });
}

function stripExtra(category: Category): Category {
  return {
    id: category.id,
    score: category.score,
    findings: category.findings
  };
}
