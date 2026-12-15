#!/usr/bin/env node
import { writeFile } from "node:fs/promises";
import { Command, CommanderError } from "commander";
import { auditArtifact } from "../audit.js";
import { runMcpServer } from "../mcp/server.js";
import { renderHtmlReport } from "../report/html.js";
import type { AuditReport } from "../report/schema.js";
import { packageVersion } from "../version.js";

const program = new Command();

program.exitOverride();
program.name("app-audit").description("Static audits for mobile app artifacts.").version(packageVersion());

program.command("mcp").description("start the app-audit MCP stdio server").action(async () => {
  await runMcpServer();
});

program
  .command("report")
  .argument("<artifact>", "APK, AAB, or IPA artifact")
  .option("--json", "print JSON report")
  .option("--html <path>", "write a self-contained HTML report")
  .option("--fail-under <score>", "exit nonzero when overall score is below score")
  .option("--fail-on-category <category:score>", "exit nonzero when category score is below score", collectCategoryGate, [])
  .action(async (artifact: string, options: ReportOptions) => {
    const report = await auditArtifact(artifact);
    if (options.html) {
      await writeFile(options.html, renderHtmlReport(report));
    }
    if (options.json) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    } else {
      process.stdout.write(`app-audit report: ${report.overallScore}\n`);
    }
    enforceGates(report, options);
  });

try {
  await program.parseAsync();
} catch (error) {
  process.exitCode = exitCodeFor(error);
}

interface ReportOptions {
  json?: boolean;
  html?: string;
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
  return [...previous, { id, score }];
}

function enforceGates(report: AuditReport, options: ReportOptions): void {
  const failures: string[] = [];
  const failUnder = options.failUnder == null ? undefined : Number(options.failUnder);
  if (failUnder != null && (!Number.isFinite(failUnder) || failUnder < 0 || failUnder > 100)) {
    throw new Error(`Invalid --fail-under value: ${options.failUnder}. Expected score from 0 to 100.`);
  }
  if (failUnder != null && report.overallScore < failUnder) {
    failures.push(`overall score ${report.overallScore} is below ${failUnder}`);
  }
  for (const gate of options.failOnCategory ?? []) {
    const category = report.categories.find((candidate) => candidate.id === gate.id);
    if (!category) {
      failures.push(`category ${gate.id} was not found`);
    } else if (category.score < gate.score) {
      failures.push(`${gate.id} score ${category.score} is below ${gate.score}`);
    }
  }
  if (failures.length > 0) {
    process.stderr.write(`${failures.join("\n")}\n`);
    process.exitCode = 1;
  }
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
