#!/usr/bin/env node
import { Command } from "commander";
import { auditArtifact } from "../audit.js";

const program = new Command();

program.name("app-audit").description("Static audits for mobile app artifacts.").version("0.1.0");

program
  .command("report")
  .argument("<artifact>", "APK, AAB, or IPA artifact")
  .option("--json", "print JSON report")
  .action(async (artifact: string, options: { json?: boolean }) => {
    const report = await auditArtifact(artifact);
    if (options.json) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      return;
    }
    process.stdout.write(`app-audit report: ${report.overallScore}\n`);
  });

await program.parseAsync();
