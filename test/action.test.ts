import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const actionYml = readFileSync("action.yml", "utf8");
const pkg: { version: string } = JSON.parse(readFileSync("package.json", "utf8"));

describe("composite action", () => {
  it("defaults package-spec to the package.json version", () => {
    const match = /package-spec:[\s\S]*?default:\s*"?app-audit@(\d+\.\d+\.\d+)"?/.exec(actionYml);
    expect(match?.[1]).toBe(pkg.version);
  });

  it("comments only on same-repo pull requests", () => {
    expect(actionYml).toContain("github.event_name == 'pull_request'");
    expect(actionYml).toContain("github.event.pull_request.head.repo.full_name == github.repository");
  });

  it("ends option parsing before the artifact path", () => {
    expect(actionYml).toContain('app-audit "${args[@]}"');
    expect(actionYml).toContain('args+=(-- "$ARTIFACT")');
  });

  it("sets up Node 24", () => {
    expect(actionYml).toMatch(/node-version:\s*24\b/);
  });

  it("finds the existing comment without piping through head", () => {
    expect(actionYml).not.toMatch(/\|\s*head\b/);
    expect(actionYml).toContain("first(");
  });
});
