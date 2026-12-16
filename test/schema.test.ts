import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { AuditReportSchema, FindingSchema, NotApplicableSchema } from "../src/report/schema.js";

describe("report schema notApplicable", () => {
  it("defaults notApplicable to an empty list for an existing golden report", async () => {
    const golden = JSON.parse(await readFile("fixtures/debuggable.golden.json", "utf8"));
    const report = AuditReportSchema.parse(golden);

    expect(report.notApplicable).toEqual([]);
  });

  it("rejects a finding with severity not-applicable", () => {
    expect(() =>
      FindingSchema.parse({ id: "multiple-abis", severity: "not-applicable", title: "Multiple ABIs", detail: "n/a" })
    ).toThrow(ZodError);
  });

  it("requires a reason on each notApplicable entry", () => {
    expect(() => NotApplicableSchema.parse({ id: "multiple-abis" })).toThrow(ZodError);
  });
});
