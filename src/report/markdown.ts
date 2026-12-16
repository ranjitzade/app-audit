import type { AuditReport } from "./schema.js";
import { groupedTopIssues, type GateOutcome } from "./terminal.js";

export const COMMENT_MARKER = "<!-- app-audit-comment -->";

const MAX_CELL = 200;

/**
 * Makes untrusted text safe for one markdown table cell: control characters
 * become spaces, HTML and mentions become entities, markdown syntax is escaped.
 */
function cell(text: string): string {
  const flat = text.replace(/[\p{Cc}\s]+/gu, " ").trim();
  const clipped = flat.length > MAX_CELL ? `${flat.slice(0, MAX_CELL)}...` : flat;
  return clipped
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/@/g, "&#64;")
    .replace(/[\\|`*_[\]()!~#]/g, (c) => (c === "|" ? "\\|" : `\\${c}`));
}

function heading(report: AuditReport, gate?: GateOutcome): string {
  const base = `### app-audit: ${report.overallScore} / 100`;
  if (!gate) return base;
  const label = gate.failUnder === undefined ? "gate" : `gate ${gate.failUnder}`;
  return `${base} (${label}: ${gate.passed ? "passed" : "failed"})`;
}

/** Renders the sticky PR comment. Every report string is untrusted and escaped. */
export function renderMarkdown(report: AuditReport, gate?: GateOutcome): string {
  const lines: string[] = [COMMENT_MARKER, heading(report, gate), ""];
  lines.push("| Category | Score |", "| --- | --- |");
  for (const category of report.categories) {
    lines.push(`| ${cell(category.id)} | ${category.score} |`);
  }
  lines.push("");
  const issues = groupedTopIssues(report, 10);
  if (issues.length === 0) {
    lines.push("No warn or fail findings.");
  } else {
    lines.push("| Check | Severity | Title |", "| --- | --- | --- |");
    for (const { finding, count } of issues) {
      const suffix = count > 1 ? ` (${count})` : "";
      lines.push(`| ${cell(finding.id)} | ${finding.severity} | ${cell(finding.title)}${suffix} |`);
    }
  }
  return `${lines.join("\n")}\n`;
}
