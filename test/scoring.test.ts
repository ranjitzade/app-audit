import { readdir, readFile } from "node:fs/promises";
import { chdir, cwd } from "node:process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import { scoreCategories } from "../src/scoring/score.js";
import { KNOWN_FINDING_IDS, loadWeights } from "../src/scoring/weights.js";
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

  it("applies both .appauditrc files, with the artifact folder winning on a shared key", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "appaudit-"));
    const artifactDir = join(tempDir, "artifacts");
    await mkdir(artifactDir);
    await writeFile(
      join(tempDir, ".appauditrc"),
      JSON.stringify({ findings: { "android-debuggable": 10, "multiple-abis": 20 } })
    );
    await writeFile(
      join(artifactDir, ".appauditrc"),
      JSON.stringify({ findings: { "android-debuggable": 80, "r8-missing-or-weak": 30 } })
    );
    chdir(tempDir);

    const weights = await loadWeights(join(artifactDir, "sample.apk"));

    expect(weights.findings["multiple-abis"]).toBe(20);
    expect(weights.findings["r8-missing-or-weak"]).toBe(30);
    expect(weights.findings["android-debuggable"]).toBe(80);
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

describe("strict .appauditrc", () => {
  async function loadRc(content: string): Promise<Error> {
    tempDir = await mkdtemp(join(tmpdir(), "appaudit-"));
    await writeFile(join(tempDir, ".appauditrc"), content);
    try {
      await loadWeights(join(tempDir, "sample.apk"));
    } catch (error) {
      if (error instanceof Error) return error;
    }
    throw new Error("loadWeights did not reject");
  }

  it("rejects the old weights key", async () => {
    const error = await loadRc('{"weights":{}}');
    expect(error.message).toContain(".appauditrc");
    expect(error.message).toContain("weights");
    expect(error.message).not.toContain("\n");
  });

  it("names an unknown defaultPenalties key", async () => {
    expect((await loadRc('{"defaultPenalties":{"warnn":3}}')).message).toContain("defaultPenalties.warnn");
  });

  it("names a misspelled finding id", async () => {
    expect((await loadRc('{"findings":{"android-debugable":80}}')).message).toContain("findings.android-debugable");
  });

  it("names a finding with a negative weight", async () => {
    expect((await loadRc('{"findings":{"android-debuggable":-1}}')).message).toContain("findings.android-debuggable");
  });

  it("rejects a __proto__ key at the top level", async () => {
    const error = await loadRc('{"__proto__":{"findings":{}}}');
    expect(error.message).toContain("__proto__");
    expect(error.message).not.toContain("\n");
  });

  it("rejects a __proto__ key nested anywhere", async () => {
    expect((await loadRc('{"findings":{"__proto__":5}}')).message).toContain("__proto__");
    expect((await loadRc('{"defaultPenalties":{"warn":3,"extra":{"a":[{"__proto__":1}]}}}')).message).toContain("__proto__");
  });

  it("rejects invalid JSON", async () => {
    expect((await loadRc("{")).message).toContain("not valid JSON");
  });

  it("keeps KNOWN_FINDING_IDS in step with the finding ids in src", async () => {
    const found = new Set<string>();
    const entries = await readdir(join(originalCwd, "src"), { recursive: true });
    for (const entry of entries) {
      if (!entry.endsWith(".ts")) continue;
      const text = await readFile(join(originalCwd, "src", entry), "utf8");
      for (const match of text.matchAll(/id: "([a-z0-9-]+)",\s*severity:/g)) found.add(match[1] ?? "");
    }
    expect(found.size).toBe(20);
    for (const id of found) expect(KNOWN_FINDING_IDS).toContain(id);
  });
});
