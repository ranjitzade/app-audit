import { describe, expect, it } from "vitest";
import { decodeProtoManifest } from "../src/parsers/android/protoManifest.js";
import { buildProtoManifest, bytesField, element, field, node, varintField } from "./helpers/protoFixture.js";

const base = {
  packageName: "dev.appaudit.bundle",
  minSdk: 24,
  targetSdk: 35,
  debuggable: true,
  permissions: ["android.permission.INTERNET"]
};

describe("decodeProtoManifest", () => {
  it("decodes package, sdk versions, debuggable and permissions", () => {
    expect(decodeProtoManifest(buildProtoManifest(base))).toEqual(base);
  });

  it("reads debuggable from the string value when there is no compiled item", () => {
    const manifest = decodeProtoManifest(buildProtoManifest({ ...base, debuggableStringOnly: true }));
    expect(manifest.debuggable).toBe(true);
  });

  it("skips unknown fields of wire types 0, 1, 2 and 5", () => {
    const original = buildProtoManifest(base);
    const extras = Buffer.concat([
      varintField(15, 300),
      field(16, 1, Buffer.alloc(8, 1)),
      bytesField(17, "ignored"),
      field(18, 5, Buffer.alloc(4, 2))
    ]);
    const manifest = decodeProtoManifest(Buffer.concat([extras, original, extras]));
    expect(manifest).toEqual(base);
  });

  it("throws a clear error for a buffer cut mid-varint", () => {
    expect(() => decodeProtoManifest(Buffer.from([0x0a, 0x80]))).toThrow(/^Invalid protobuf manifest/);
  });

  it("throws for a length that runs past the buffer", () => {
    const full = buildProtoManifest(base);
    expect(() => decodeProtoManifest(full.subarray(0, full.length - 5))).toThrow(/^Invalid protobuf manifest/);
  });

  it("throws for an empty buffer and for a node with no element", () => {
    expect(() => decodeProtoManifest(Buffer.alloc(0))).toThrow(/^Invalid protobuf manifest/);
    expect(() => decodeProtoManifest(bytesField(2, "text"))).toThrow(/^Invalid protobuf manifest/);
  });

  it("throws for unsupported wire types and over-long varints", () => {
    expect(() => decodeProtoManifest(Buffer.from([0x0b]))).toThrow(/^Invalid protobuf manifest/);
    expect(() => decodeProtoManifest(Buffer.alloc(12, 0xff))).toThrow(/^Invalid protobuf manifest/);
  });

  it("throws on absurd nesting instead of overflowing the stack", () => {
    let el = element("a");
    for (let i = 0; i < 5000; i += 1) el = element("a", [], [el]);
    expect(() => decodeProtoManifest(node(el))).toThrow(/^Invalid protobuf manifest/);
  });

  it("never throws anything but the clear error on every truncation", () => {
    const full = buildProtoManifest(base);
    for (let len = 0; len < full.length; len += 1) {
      try {
        decodeProtoManifest(full.subarray(0, len));
      } catch (error) {
        expect((error as Error).message).toMatch(/^Invalid protobuf manifest/);
      }
    }
  });
});
