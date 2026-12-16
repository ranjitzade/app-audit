import type { AuditReport, Finding } from "./schema.js";

export function renderHtmlReport(report: AuditReport): string {
  const findings = report.categories.flatMap((category) => category.findings.map((finding) => ({ categoryId: category.id, finding })));
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>app-audit report</title>
  <style>
    :root { color-scheme: light; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    body { margin: 0; background: #f7f7f4; color: #1f2933; }
    main { max-width: 1120px; margin: 0 auto; padding: 32px 20px 48px; }
    header { display: flex; justify-content: space-between; gap: 24px; align-items: flex-start; border-bottom: 1px solid #d9ddd5; padding-bottom: 20px; }
    h1 { font-size: 28px; margin: 0 0 8px; }
    h2 { font-size: 18px; margin: 28px 0 14px; }
    .meta { margin: 0; color: #52606d; font-size: 14px; line-height: 1.6; }
    .score-dial { width: 108px; height: 108px; border-radius: 50%; display: grid; place-items: center; background: conic-gradient(#0f766e calc(var(--score) * 1%), #d9ddd5 0); flex: 0 0 auto; }
    .score-dial span { width: 78px; height: 78px; border-radius: 50%; display: grid; place-items: center; background: #fff; font-size: 24px; font-weight: 700; }
    .categories { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
    .category { background: #fff; border: 1px solid #d9ddd5; border-radius: 8px; padding: 16px; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .category .score-dial { width: 72px; height: 72px; }
    .category .score-dial span { width: 52px; height: 52px; font-size: 17px; }
    .category-name { font-weight: 700; }
    table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #d9ddd5; border-radius: 8px; overflow: hidden; }
    th, td { text-align: left; border-bottom: 1px solid #e5e7e1; padding: 10px 12px; vertical-align: top; font-size: 14px; }
    th { background: #eef0eb; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: #52606d; }
    tr:last-child td { border-bottom: 0; }
    .severity { font-weight: 700; text-transform: uppercase; font-size: 12px; }
    .severity.fail { color: #b42318; }
    .severity.warn { color: #a16207; }
    .severity.info { color: #0f766e; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; }
  </style>
</head>
<body>
  <main>
    <header>
      <div>
        <h1>app-audit</h1>
        <p class="meta"><strong>${escapeHtml(report.artifact.path)}</strong><br>Type: ${escapeHtml(report.artifact.type)} · Framework: ${escapeHtml(report.artifact.framework)} · Size: ${formatBytes(report.artifact.sizeBytes)}</p>
      </div>
      ${scoreDial(report.overallScore)}
    </header>
    <h2>Categories</h2>
    <section class="categories">
      ${report.categories
        .map(
          (category) => `<article class="category"><div><div class="category-name">${escapeHtml(category.id)}</div><div class="meta">${category.findings.length} findings</div></div>${scoreDial(category.score)}</article>`
        )
        .join("\n      ")}
    </section>
    ${report.artifact.type === "aab" ? "<p class=\"meta\">Sizes are the bundle size as uploaded, not the per-device download size.</p>" : ""}
    <h2>Findings</h2>
    ${findings.length === 0 ? "<p class=\"meta\">No findings.</p>" : findingsTable(findings)}
    ${notApplicableSection(report.notApplicable)}
  </main>
</body>
</html>
`;
}

function notApplicableSection(items: AuditReport["notApplicable"]): string {
  if (items.length === 0) return "";
  return `<h2>Not applicable</h2>
    <table>
      <thead><tr><th>Check</th><th>Reason</th></tr></thead>
      <tbody>
        ${items.map((item) => `<tr><td><code>${escapeHtml(item.id)}</code></td><td>${escapeHtml(item.reason)}</td></tr>`).join("\n        ")}
      </tbody>
    </table>`;
}

function findingsTable(findings: Array<{ categoryId: string; finding: Finding }>): string {
  return `<table>
      <thead><tr><th>Category</th><th>Severity</th><th>Finding</th><th>Detail</th><th>Size impact</th></tr></thead>
      <tbody>
        ${findings
          .map(({ categoryId, finding }) => {
            return `<tr><td><code>${escapeHtml(categoryId)}</code></td><td class="severity ${finding.severity}">${finding.severity}</td><td>${escapeHtml(finding.title)}<br><code>${escapeHtml(finding.id)}</code></td><td>${escapeHtml(finding.detail)}</td><td>${finding.sizeImpactBytes == null ? "" : formatBytes(finding.sizeImpactBytes)}</td></tr>`;
          })
          .join("\n        ")}
      </tbody>
    </table>`;
}

function scoreDial(score: number): string {
  return `<div class="score-dial" style="--score:${score}"><span>${score}</span></div>`;
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
