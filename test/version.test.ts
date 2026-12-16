import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { packageVersion } from "../src/version.js";

describe("packageVersion", () => {
  it("reads 0.2.0 and matches package.json", async () => {
    expect(packageVersion()).toBe("0.2.0");
    expect(packageVersion()).toBe(JSON.parse(await readFile("package.json", "utf8")).version);
  });
});
