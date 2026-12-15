import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { describe, expect, it } from "vitest";
import { handleMcpToolCall, listMcpTools } from "../src/mcp/server.js";
import { AuditReportSchema } from "../src/report/schema.js";

describe("mcp server tools", () => {
  it("lists audit_artifact and get_findings tools", () => {
    expect(listMcpTools().map((tool) => tool.name)).toEqual(["audit_artifact", "get_findings"]);
  });

  it("audits artifacts and returns category findings", async () => {
    const auditResult = await handleMcpToolCall("audit_artifact", { path: "fixtures/sample.apk" });
    const report = AuditReportSchema.parse(auditResult);
    expect(report.artifact.type).toBe("apk");

    const findings = await handleMcpToolCall("get_findings", { category: "build-config" });
    expect(findings).toMatchObject({ category: "build-config", findings: expect.any(Array) });
  });

  it("serves both tools over stdio", async () => {
    const transport = new StdioClientTransport({
      command: "npx",
      args: ["tsx", "src/cli/index.ts", "mcp"],
      cwd: process.cwd()
    });
    const client = new Client({ name: "app-audit-test", version: "0.0.0" });
    try {
      await client.connect(transport);
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name)).toEqual(["audit_artifact", "get_findings"]);
      const result = await client.callTool({ name: "audit_artifact", arguments: { path: "fixtures/sample.apk" } });
      const content = result.content;
      expect(Array.isArray(content)).toBe(true);
      const first: unknown = Array.isArray(content) ? content[0] : undefined;
      const text =
        typeof first === "object" && first !== null && "text" in first && typeof first.text === "string"
          ? first.text
          : "";
      expect(AuditReportSchema.parse(JSON.parse(text)).artifact.type).toBe("apk");
    } finally {
      await client.close();
    }
  }, 60000);
});
