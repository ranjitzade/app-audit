import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const FORBIDDEN_MODULES = [
  "http",
  "https",
  "http2",
  "net",
  "tls",
  "dns",
  "dgram",
  "child_process",
  "axios",
  "got",
  "node-fetch",
  "undici",
  "execa",
  "cross-spawn",
  "shelljs"
];

const MODULE_PATTERN = new RegExp(
  `\\b(?:from|import|require)\\b\\s*\\(?\\s*["'](?:node:)?(?:${FORBIDDEN_MODULES.join("|")})["']`
);
const FETCH_PATTERN = /(?<![\w$])fetch\s*\(/;
const NETWORK_GLOBALS = /\b(?:XMLHttpRequest|WebSocket)\b/;

/** Returns the trimmed lines that import a forbidden module or call fetch. */
function findForbidden(source: string): string[] {
  const hits: string[] = [];
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("//") || line.startsWith("/*") || line.startsWith("*")) continue;
    if (MODULE_PATTERN.test(line) || FETCH_PATTERN.test(line) || NETWORK_GLOBALS.test(line)) {
      hits.push(line);
    }
  }
  return hits;
}

describe("findForbidden", () => {
  it("flags forbidden imports and fetch calls", () => {
    expect(findForbidden('import http from "node:http"')).toHaveLength(1);
    expect(findForbidden('import https from "https"')).toHaveLength(1);
    expect(findForbidden('import { createServer } from "node:net"')).toHaveLength(1);
    expect(findForbidden('import { exec } from "node:child_process"')).toHaveLength(1);
    expect(findForbidden("await fetch(url)")).toHaveLength(1);
  });

  it("does not flag names that only contain fetch, or a comment", () => {
    expect(findForbidden("const n = prefetchCount(items)")).toEqual([]);
    expect(findForbidden("// fetch later")).toEqual([]);
  });
});

describe("no network or shell use in src", () => {
  it("every src/**/*.ts is clean", async () => {
    const srcDir = fileURLToPath(new URL("../src/", import.meta.url));
    const files = (await readdir(srcDir, { recursive: true })).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const hits = findForbidden(await readFile(join(srcDir, file), "utf8"));
      for (const hit of hits) violations.push(`src/${file}: ${hit}`);
    }
    expect(violations).toEqual([]);
  });
});
