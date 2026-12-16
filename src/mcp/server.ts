import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { auditArtifact } from "../audit.js";
import type { AuditReport, Finding } from "../report/schema.js";
import { packageVersion } from "../version.js";

let lastReport: AuditReport | undefined;

export function listMcpTools(): Array<{ name: string; description: string }> {
  return [
    { name: "audit_artifact", description: "Audit a mobile artifact and return the report JSON." },
    { name: "get_findings", description: "Return findings for a category from the last audit." }
  ];
}

export async function handleMcpToolCall(name: string, args: unknown): Promise<AuditReport | { category: string; findings: Finding[] }> {
  if (name === "audit_artifact") {
    const parsed = z.object({ path: z.string() }).parse(args);
    lastReport = await auditArtifact(parsed.path);
    return lastReport;
  }
  if (name === "get_findings") {
    const parsed = z.object({ category: z.string() }).parse(args);
    const report = lastReport;
    if (!report) throw new Error("No audit has run yet. Call audit_artifact first, then get_findings.");
    const category = report.categories.find((candidate) => candidate.id === parsed.category);
    return { category: parsed.category, findings: category?.findings ?? [] };
  }
  throw new Error(`Unknown MCP tool: ${name}`);
}

export async function runMcpServer(): Promise<void> {
  const server = new McpServer({ name: "app-audit", version: packageVersion() });
  server.registerTool(
    "audit_artifact",
    {
      description: "Audit a mobile artifact and return report JSON.",
      inputSchema: { path: z.string() }
    },
    async (args) => {
      const report = await handleMcpToolCall("audit_artifact", args);
      return { content: [{ type: "text", text: JSON.stringify(report, null, 2) }] };
    }
  );
  server.registerTool(
    "get_findings",
    {
      description: "Return findings for a category from the last audit.",
      inputSchema: { category: z.string() }
    },
    async (args) => {
      const findings = await handleMcpToolCall("get_findings", args);
      return { content: [{ type: "text", text: JSON.stringify(findings, null, 2) }] };
    }
  );
  await server.connect(new StdioServerTransport());
}
