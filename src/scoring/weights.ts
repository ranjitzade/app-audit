import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { cwd } from "node:process";
import { z } from "zod";

export interface ScoreWeights {
  defaultPenalties: Record<"info" | "warn" | "fail", number>;
  findings: Record<string, number>;
}

const WeightsOverrideSchema = z.object({
  defaultPenalties: z
    .object({
      info: z.number().min(0).optional(),
      warn: z.number().min(0).optional(),
      fail: z.number().min(0).optional()
    })
    .optional(),
  findings: z.record(z.string(), z.number().min(0)).optional()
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
  try {
    const parsed = WeightsOverrideSchema.parse(JSON.parse(await readFile(rcPath, "utf8")));
    return {
      defaultPenalties: {
        ...base.defaultPenalties,
        ...parsed.defaultPenalties
      },
      findings: {
        ...base.findings,
        ...parsed.findings
      }
    };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return base;
    }
    throw error;
  }
}
