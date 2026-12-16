import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { cwd } from "node:process";
import { z } from "zod";

export interface ScoreWeights {
  defaultPenalties: Record<"info" | "warn" | "fail", number>;
  findings: Record<string, number>;
}

/** Every finding id the analyzers can emit. A drift test keeps it in step with src. */
export const KNOWN_FINDING_IDS = [
  "android-debuggable",
  "baseline-profile-missing",
  "duplicate-file-content",
  "duplicate-file-content-summary",
  "flutter-aot-library-missing",
  "flutter-assets-large",
  "flutter-assets-size",
  "flutter-jit-artifact",
  "flutter-material-icons-not-shaken",
  "ios-asset-catalogs",
  "ios-dsym-shipped",
  "ios-native-symbols",
  "multiple-abis",
  "native-debug-symbols",
  "r8-missing-or-weak",
  "rn-hermes-missing",
  "rn-js-bundle-large",
  "rn-js-bundle-size",
  "rn-source-map-shipped",
  "stored-compressible-entry"
] as const;

const WeightsOverrideSchema = z.strictObject({
  defaultPenalties: z
    .strictObject({
      info: z.number().min(0).optional(),
      warn: z.number().min(0).optional(),
      fail: z.number().min(0).optional()
    })
    .optional(),
  findings: z.partialRecord(z.enum(KNOWN_FINDING_IDS), z.number().min(0)).optional()
});

export const DEFAULT_WEIGHTS: ScoreWeights = {
  defaultPenalties: {
    info: 2,
    warn: 10,
    fail: 35
  },
  findings: {
    "android-debuggable": 60,
    "r8-missing-or-weak": 15,
    "native-debug-symbols": 12,
    "baseline-profile-missing": 4,
    "multiple-abis": 8,
    "duplicate-file-content": 3,
    "duplicate-file-content-summary": 1,
    "stored-compressible-entry": 2
  }
};

export async function loadWeights(artifactPath: string): Promise<ScoreWeights> {
  const rcPaths = [...new Set([join(cwd(), ".appauditrc"), join(dirname(artifactPath), ".appauditrc")])];
  let weights = DEFAULT_WEIGHTS;
  for (const rcPath of rcPaths) {
    weights = await mergeWeightsFromFile(weights, rcPath);
  }
  return weights;
}

async function mergeWeightsFromFile(base: ScoreWeights, rcPath: string): Promise<ScoreWeights> {
  let text: string;
  try {
    text = await readFile(rcPath, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return base;
    }
    throw error;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Invalid .appauditrc (${rcPath}): not valid JSON`);
  }
  const unsafePath = findPrototypeKey(json, []);
  if (unsafePath) {
    throw new Error(`Invalid .appauditrc (${rcPath}): forbidden key ${unsafePath.join(".")}`);
  }
  const result = WeightsOverrideSchema.safeParse(json);
  if (!result.success) {
    throw new Error(`Invalid .appauditrc (${rcPath}): ${describeIssues(result.error.issues)}`);
  }
  return {
    defaultPenalties: { ...base.defaultPenalties, ...result.data.defaultPenalties },
    findings: { ...base.findings, ...result.data.findings }
  };
}

/** Returns the path of the first `__proto__` key found anywhere in parsed JSON. */
function findPrototypeKey(value: unknown, path: string[]): string[] | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  for (const [key, child] of Object.entries(value)) {
    if (key === "__proto__") return [...path, key];
    const found = findPrototypeKey(child, [...path, key]);
    if (found) return found;
  }
  return undefined;
}

function describeIssues(issues: readonly z.core.$ZodIssue[]): string {
  return issues
    .map((issue) => {
      const path = issue.path.map(String);
      if (issue.code === "unrecognized_keys") {
        return `unknown key ${issue.keys.map((key) => [...path, key].join(".")).join(", ")}`;
      }
      if (issue.code === "invalid_key") {
        return `unknown finding id at ${path.join(".")}`;
      }
      return `${path.join(".") || "(root)"}: ${issue.message}`;
    })
    .join("; ")
    .replace(/\s+/g, " ");
}
