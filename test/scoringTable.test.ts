import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHTS } from "../src/scoring/weights.js";
import { renderScoringTable } from "../scripts/genScoringTable.js";

const START = "<!-- scoring-table:start -->";
const END = "<!-- scoring-table:end -->";

describe("scoring table", () => {
  it("has 11 data rows and the closing line", () => {
    const table = renderScoringTable(DEFAULT_WEIGHTS);
    const rows = table.split("\n").filter((line) => line.startsWith("|"));
    expect(rows.length - 2).toBe(11);
    expect(table.trimEnd().endsWith("Other findings use the default penalty for their severity.")).toBe(true);
  });

  it("matches the README block between the markers", async () => {
    const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
    const start = readme.indexOf(START);
    const end = readme.indexOf(END);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const block = readme.slice(start + START.length, end).trim();
    expect(block).toBe(renderScoringTable(DEFAULT_WEIGHTS).trim());
  });
});
