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
});
