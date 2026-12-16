import { basename } from "node:path";
import type { AuditReport, Finding } from "./schema.js";

export interface GateOutcome {
  failUnder?: number;
  categoryGates: Array<{ id: string; score: number }>;
  passed: boolean;
}

const BAR_WIDTH = 20;
const TOP_ISSUE_LIMIT = 5;

/** Lists warn and fail findings, fail first, then by size impact, then report order. */
export function topIssues(report: AuditReport, limit: number): Array<{ categoryId: string; finding: Finding }> {
  const all = report.categories.flatMap((category) =>
    category.findings
      .filter((finding) => finding.severity === "warn" || finding.severity === "fail")
      .map((finding) => ({ categoryId: category.id, finding }))
  );
  const indexed = all.map((entry, index) => ({ entry, index }));
  indexed.sort((a, b) => {
    const rank = (a.entry.finding.severity === "fail" ? 0 : 1) - (b.entry.finding.severity === "fail" ? 0 : 1);
    if (rank !== 0) return rank;
    const size = (b.entry.finding.sizeImpactBytes ?? 0) - (a.entry.finding.sizeImpactBytes ?? 0);
    return size !== 0 ? size : a.index - b.index;
  });
  return indexed.slice(0, limit).map((item) => item.entry);
}

/** Same ranking as topIssues, but findings with the same id become one row with a count. */
export function groupedTopIssues(
  report: AuditReport,
  limit: number
): Array<{ categoryId: string; finding: Finding; count: number }> {
  const groups = new Map<string, { categoryId: string; finding: Finding; count: number }>();
  for (const entry of topIssues(report, Number.MAX_SAFE_INTEGER)) {
    const existing = groups.get(entry.finding.id);
    if (existing) {
      existing.count += 1;
    } else {
      groups.set(entry.finding.id, { ...entry, count: 1 });
    }
  }
  return [...groups.values()].slice(0, limit);
}

/** Color is off when NO_COLOR is set and non-empty, or when output is not a TTY. */
export function shouldUseColor(env: Record<string, string | undefined>, isTTY: boolean): boolean {
  const noColor = env.NO_COLOR;
  if (noColor !== undefined && noColor !== "") return false;
  return isTTY;
}

/** Renders the plain-text scorecard printed by `app-audit report`. */
export function renderScorecard(
  report: AuditReport,
  options: { version: string; color: boolean; gate?: GateOutcome }
): string {
  const paint = (code: string, text: string): string => (options.color ? `\u001b[${code}m${text}\u001b[0m` : text);
  const scoreColor = (score: number): string => (score >= 80 ? "32" : score >= 50 ? "33" : "31");
  const megabytes = (report.artifact.sizeBytes / (1024 * 1024)).toFixed(1);
  const lines: string[] = [];

  lines.push(
    `app-audit ${options.version}   ${basename(report.artifact.path)}   ${report.artifact.type}, ${report.artifact.framework}, ${megabytes} MB`
  );
  if (report.artifact.type === "aab") {
    lines.push("Size is the bundle size as uploaded, not the per-device download size.");
  }
  lines.push("");

  let overall = `Overall   ${paint(scoreColor(report.overallScore), `${report.overallScore} / 100`)}`;
  if (options.gate) {
    const label = gateLabel(options.gate);
    overall += options.gate.passed ? `   ${paint("32", "PASS")} (gate: ${label})` : `   ${paint("31", "FAIL")} (gate: ${label})`;
  }
  lines.push(overall, "", "Categories");
  const width = Math.max(0, ...report.categories.map((category) => category.id.length));
  for (const category of report.categories) {
    const filled = Math.round(category.score / 5);
    const bar = "#".repeat(filled) + "-".repeat(BAR_WIDTH - filled);
    lines.push(
      `  ${category.id.padEnd(width)}  ${String(category.score).padStart(3)}  ${paint(scoreColor(category.score), bar)}`
    );
  }

  lines.push("", "Top issues");
  const issues = groupedTopIssues(report, TOP_ISSUE_LIMIT);
  if (issues.length === 0) {
    lines.push("  none");
  }
  for (const { finding, count } of issues) {
    const tag = finding.severity === "fail" ? paint("31", "FAIL") : paint("33", "WARN");
    lines.push(`  ${tag}  ${finding.id}  ${finding.title}${count > 1 ? ` (${count})` : ""}`);
  }

  if (report.notApplicable.length > 0) {
    lines.push("", "Not applicable");
    for (const item of report.notApplicable) {
      lines.push(`  ${item.id}  ${item.reason}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

function gateLabel(gate: GateOutcome): string {
  const parts: string[] = [];
  if (gate.failUnder !== undefined) parts.push(`--fail-under ${gate.failUnder}`);
  for (const category of gate.categoryGates) parts.push(`--fail-on-category ${category.id}:${category.score}`);
  return parts.join(", ");
}
