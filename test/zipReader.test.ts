import { describe, expect, it } from "vitest";
import { indexArtifact, streamArtifact } from "../src/parsers/android/zipReader.js";

describe("indexArtifact", () => {
  it("returns central directory metadata and entry bytes for apk files", async () => {
    const index = await indexArtifact("fixtures/sample.apk");

    expect(index.path).toBe("fixtures/sample.apk");
    expect(index.type).toBe("apk");
    expect(index.entries.map((entry) => entry.name)).toContain("AndroidManifest.xml");
    expect(index.entries.find((entry) => entry.name.endsWith("classes.dex"))).toMatchObject({
      compressedSize: expect.any(Number),
      uncompressedSize: expect.any(Number)
    });
    expect(await index.readEntry("AndroidManifest.xml")).toBeInstanceOf(Buffer);
  });

  it("reads multiple entries in one call", async () => {
    const index = await indexArtifact("fixtures/sample.apk");

    const entries = await index.readEntries(["AndroidManifest.xml", "classes.dex"]);

    expect(entries.get("AndroidManifest.xml")).toBeInstanceOf(Buffer);
    expect(entries.get("classes.dex")?.length).toBeGreaterThan(0);
  });

  it("rejects when a requested batch entry is missing", async () => {
    const index = await indexArtifact("fixtures/sample.apk");

    await expect(index.readEntries(["AndroidManifest.xml", "missing.txt"])).rejects.toThrow("Entries not found: missing.txt");
  });

  it("rejects missing entries and exposes a readable artifact stream", async () => {
    const index = await indexArtifact("fixtures/sample.apk");

    await expect(index.readEntry("missing.txt")).rejects.toThrow("Entry not found: missing.txt");

    const stream = streamArtifact("fixtures/sample.apk");
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks).length).toBe(index.sizeBytes);
  });
});
