#!/usr/bin/env node
import { writeFile } from "node:fs/promises";
import { Command, CommanderError } from "commander";
import { auditArtifact } from "../audit.js";
import { runMcpServer } from "../mcp/server.js";
import { renderHtmlReport } from "../report/html.js";
import { renderMarkdown } from "../report/markdown.js";
import { KNOWN_CATEGORY_IDS, type AuditReport } from "../report/schema.js";
import { type GateOutcome, renderScorecard, shouldUseColor } from "../report/terminal.js";
import { packageVersion } from "../version.js";

const program = new Command();

program.exitOverride();
program.name("app-audit").description("Static audits for mobile app artifacts.");

program.command("mcp").description("start the app-audit MCP stdio server").action(async () => {
  await runMcpServer();
});

program
  .command("report")
  .argument("<artifact>", "APK, AAB, or IPA artifact")
  .option("--json", "print JSON report")
  .option("--html <path>", "write a self-contained HTML report (default: report.html)")
  .option("--no-html", "do not write an HTML report")
  .option("--markdown <path>", "write a Markdown summary for a pull request comment")
  .option("--fail-under <score>", "exit nonzero when overall score is below score")
  .option("--fail-on-category <category:score>", "exit nonzero when category score is below score", collectCategoryGate, [])
  .action(async (artifact: string, options: ReportOptions) => {
    const report = await auditArtifact(artifact);
    const gate = evaluateGates(report, options);
    const htmlPath =
      options.html === false ? undefined : typeof options.html === "string" ? options.html : options.json ? undefined : "report.html";
    if (htmlPath) {
      await writeFile(htmlPath, renderHtmlReport(report));
      process.stderr.write(`Wrote ${htmlPath}\n`);
    }
    if (options.markdown) {
      await writeFile(options.markdown, renderMarkdown(report, gate.configured ? gate : undefined));
      process.stderr.write(`Wrote ${options.markdown}\n`);
    }
    if (options.json) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    } else {
      const color = shouldUseColor(process.env, process.stdout.isTTY === true);
      process.stdout.write(
        `${renderScorecard(report, { version: packageVersion(), color, gate: gate.configured ? gate : undefined })}\n`
      );
    }
    if (gate.failures.length > 0) {
      process.stderr.write(`${gate.failures.join("\n")}\n`);
      process.exitCode = 1;
    }
  });

try {
  program.version(packageVersion());
  await program.parseAsync();
} catch (error) {
  process.exitCode = exitCodeFor(error);
}

interface ReportOptions {
  json?: boolean;
  html?: string | false;
  markdown?: string;
  failUnder?: string;
  failOnCategory?: CategoryGate[];
}

interface CategoryGate {
  id: string;
  score: number;
}

function collectCategoryGate(value: string, previous: CategoryGate[]): CategoryGate[] {
  const [id, scoreValue] = value.split(":");
  const score = Number(scoreValue);
  if (!id || scoreValue == null || scoreValue.trim() === "" || !Number.isFinite(score) || score < 0 || score > 100) {
    throw new Error(`Invalid --fail-on-category value: ${value}. Expected <id>:<score>.`);
  }
  if (!(KNOWN_CATEGORY_IDS as readonly string[]).includes(id)) {
    throw new Error(`Unknown category in --fail-on-category: ${id}. Valid categories: ${KNOWN_CATEGORY_IDS.join(", ")}.`);
  }
  return [...previous, { id, score }];
}

/** Checks the gates; `configured` is false when no gate flag was given. */
function evaluateGates(report: AuditReport, options: ReportOptions): GateOutcome & { failures: string[]; configured: boolean } {
  const failures: string[] = [];
  const failUnder = options.failUnder == null ? undefined : Number(options.failUnder);
  if (failUnder != null && (!Number.isFinite(failUnder) || failUnder < 0 || failUnder > 100)) {
    throw new Error(`Invalid --fail-under value: ${options.failUnder}. Expected score from 0 to 100.`);
  }
  if (failUnder != null && report.overallScore < failUnder) {
    failures.push(`overall score ${report.overallScore} is below ${failUnder}`);
  }
  const categoryGates = options.failOnCategory ?? [];
  for (const gate of categoryGates) {
    const category = report.categories.find((candidate) => candidate.id === gate.id);
    if (!category) {
      failures.push(`category ${gate.id} was not found`);
    } else if (category.score < gate.score) {
      failures.push(`${gate.id} score ${category.score} is below ${gate.score}`);
    }
  }
  return {
    ...(failUnder != null ? { failUnder } : {}),
    categoryGates,
    passed: failures.length === 0,
    failures,
    configured: failUnder != null || categoryGates.length > 0
  };
}

/** Maps a thrown error to an exit code; non-commander errors print one stderr line. */
function exitCodeFor(error: unknown): number {
  if (error instanceof CommanderError) {
    return error.code === "commander.helpDisplayed" || error.code === "commander.version" ? 0 : 2;
  }
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`app-audit: ${message.split("\n")[0]}\n`);
  return 2;
}
