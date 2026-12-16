import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Returns the version from the nearest app-audit package.json. */
export function packageVersion(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (;;) {
    const candidate = join(dir, "package.json");
    if (existsSync(candidate)) {
      const pkg: unknown = JSON.parse(readFileSync(candidate, "utf8"));
      if (isAppAuditPackage(pkg)) return pkg.version;
    }
    const parent = dirname(dir);
    if (parent === dir) throw new Error("app-audit package.json not found");
    dir = parent;
  }
}

function isAppAuditPackage(value: unknown): value is { name: "app-audit"; version: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    value.name === "app-audit" &&
    "version" in value &&
    typeof value.version === "string"
  );
}
