import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const readmeUrl = new URL("../README.md", import.meta.url);
const root = new URL("..", import.meta.url).pathname;

/** Returns the README text under the `## Flags` heading, up to the next heading. */
function flagsSection(readme: string): string {
  const start = readme.indexOf("\n## Flags");
  expect(start).toBeGreaterThanOrEqual(0);
  const rest = readme.slice(start + 1);
  const next = rest.indexOf("\n## ", 1);
  return next < 0 ? rest : rest.slice(0, next);
}

describe("README", () => {
  it("does not use the old weights key", async () => {
    const readme = await readFile(readmeUrl, "utf8");
    expect(readme).not.toContain('"weights"');
  });

  it("lists only flags that report --help knows", async () => {
    const readme = await readFile(readmeUrl, "utf8");
    const help = execFileSync("npx", ["tsx", "src/cli/index.ts", "report", "--help"], { cwd: root, encoding: "utf8" });
    const flags = flagsSection(readme)
      .split("\n")
      .filter((line) => line.startsWith("|"))
      .map((line) => line.split("|")[1] ?? "")
      .flatMap((cell) => cell.match(/--[a-z][a-z-]*/g) ?? []);
    expect(flags.length).toBeGreaterThanOrEqual(6);
    for (const flag of flags) {
      expect(help, flag).toContain(flag);
    }
  });

  it("uses absolute https image URLs", async () => {
    const readme = await readFile(readmeUrl, "utf8");
    const images = [...readme.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((match) => match[1] ?? "");
    expect(images.length).toBeGreaterThan(0);
    for (const url of images) {
      expect(url.startsWith("https://"), url).toBe(true);
    }
  });

  it("has the required sections", async () => {
    const readme = await readFile(readmeUrl, "utf8");
    expect(readme).toContain("## What this does not do");
    expect(readme).toContain("## Exit codes");
  });

  it("has no em dash and no local path", async () => {
    const readme = await readFile(readmeUrl, "utf8");
    expect(readme).not.toContain("—");
    expect(readme).not.toMatch(/\/Users\/|\/private\/|\/var\/folders\//);
  });
});
