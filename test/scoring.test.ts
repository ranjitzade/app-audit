import { chdir, cwd } from "node:process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import { scoreCategories } from "../src/scoring/score.js";
import { loadWeights } from "../src/scoring/weights.js";
import type { Category } from "../src/report/schema.js";

let tempDir: string | undefined;
const originalCwd = cwd();

afterEach(async () => {
  chdir(originalCwd);
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
  tempDir = undefined;
});

describe("scoreCategories", () => {
  it("subtracts weighted finding penalties per category and averages overall score", () => {
    const categories: Category[] = [
      {
        id: "build-config",
        score: 100,
        findings: [
          { id: "android-debuggable", severity: "fail", title: "Debuggable", detail: "debuggable" },
          { id: "baseline-profile-missing", severity: "info", title: "Baseline", detail: "missing" }
        ]
      },
      {
        id: "size",
        score: 100,
        findings: [{ id: "duplicate-file-content", severity: "warn", title: "Duplicate", detail: "same" }]
      }
    ];

    const scored = scoreCategories(categories, {
      defaultPenalties: { info: 1, warn: 10, fail: 40 },
      findings: { "baseline-profile-missing": 3, "duplicate-file-content": 12 }
    });

    expect(scored.categories.map((category) => [category.id, category.score])).toEqual([
      ["build-config", 57],
      ["size", 88]
    ]);
    expect(scored.overallScore).toBe(73);
  });
});

describe("loadWeights", () => {
  it("loads .appauditrc overrides from the artifact directory", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "appaudit-"));
    await writeFile(
      join(tempDir, ".appauditrc"),
      JSON.stringify({
        defaultPenalties: { info: 2, warn: 7, fail: 30 },
        findings: { "android-debuggable": 80 }
      })
    );

    const weights = await loadWeights(join(tempDir, "sample.apk"));

    expect(weights.defaultPenalties.warn).toBe(7);
    expect(weights.findings["android-debuggable"]).toBe(80);
  });

  it("loads .appauditrc overrides from the current working directory", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "appaudit-"));
    await mkdir(join(tempDir, "artifacts"));
    await writeFile(
      join(tempDir, ".appauditrc"),
      JSON.stringify({
        findings: { "r8-missing-or-weak": 1 }
      })
    );
    chdir(tempDir);

    const weights = await loadWeights(join(tempDir, "artifacts", "sample.apk"));

    expect(weights.findings["r8-missing-or-weak"]).toBe(1);
  });

  it("lets artifact-local .appauditrc override current working directory config", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "appaudit-"));
    const artifactDir = join(tempDir, "artifacts");
    await mkdir(artifactDir);
    await writeFile(join(tempDir, ".appauditrc"), JSON.stringify({ findings: { "android-debuggable": 10 } }));
    await writeFile(join(artifactDir, ".appauditrc"), JSON.stringify({ findings: { "android-debuggable": 80 } }));
    chdir(tempDir);

    const weights = await loadWeights(join(artifactDir, "sample.apk"));

    expect(weights.findings["android-debuggable"]).toBe(80);
  });
});
