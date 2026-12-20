import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { DEFAULT_WEIGHTS, type ScoreWeights } from "../src/scoring/weights.js";

const START = "<!-- scoring-table:start -->";
const END = "<!-- scoring-table:end -->";

/** Renders the README scoring table from the weights, never by hand. */
export function renderScoringTable(weights: ScoreWeights): string {
  const lines = ["| Finding | Penalty |", "| --- | --- |"];
  for (const severity of ["info", "warn", "fail"] as const) {
    lines.push(`| Default for \`${severity}\` findings | ${weights.defaultPenalties[severity]} |`);
  }
  for (const [id, penalty] of Object.entries(weights.findings)) {
    lines.push(`| \`${id}\` | ${penalty} |`);
  }
  lines.push("", "Other findings use the default penalty for their severity.");
  return lines.join("\n");
}

/** Replaces only the text between the two marker lines. */
export function replaceTableBlock(readme: string, table: string): string {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start < 0 || end < start) {
    throw new Error("README.md is missing the scoring-table markers");
  }
  return `${readme.slice(0, start + START.length)}\n${table}\n${readme.slice(end)}`;
}

async function main(): Promise<void> {
  const table = renderScoringTable(DEFAULT_WEIGHTS);
  if (!process.argv.includes("--write")) {
    process.stdout.write(`${table}\n`);
    return;
  }
  const readmeUrl = new URL("../README.md", import.meta.url);
  const readme = await readFile(readmeUrl, "utf8");
  await writeFile(readmeUrl, replaceTableBlock(readme, table));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
