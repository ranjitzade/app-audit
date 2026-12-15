import type { AndroidManifest } from "./binaryXml.js";

export interface ProtoManifest extends AndroidManifest {
  permissions: string[];
}

const MAX_DEPTH = 64;
const FAIL = "Invalid protobuf manifest";

interface Range {
  pos: number;
  end: number;
}

interface Attr {
  name: string;
  value: string;
  int?: number;
  bool?: boolean;
}

/**
 * Decodes an aapt2 proto-format AndroidManifest.xml (XmlNode, Resources.proto).
 * Hand-written reader: no dependency. Throws Error("Invalid protobuf manifest ...") on bad input.
 */
export function decodeProtoManifest(buffer: Buffer): ProtoManifest {
  const manifest: ProtoManifest = { permissions: [] };
  const found = walkElement(buffer, { pos: 0, end: buffer.length }, manifest, 1);
  if (!found) throw new Error(`${FAIL}: no root element`);
  return manifest;
}

type FieldValue = number | bigint | Range;

function isBytes(value: FieldValue): value is Range {
  return typeof value === "object" && "pos" in value;
}

function readVarint(buf: Buffer, range: Range): bigint {
  let result = 0n;
  for (let shift = 0n, count = 0; count < 10; shift += 7n, count += 1) {
    if (range.pos >= range.end) throw new Error(`${FAIL}: truncated varint`);
    const byte = buf.readUInt8(range.pos);
    range.pos += 1;
    result |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return result;
  }
  throw new Error(`${FAIL}: varint longer than 10 bytes`);
}

/** Walks one message. Length-delimited fields arrive as sub-ranges; fixed-width fields are skipped. */
function readMessage(buf: Buffer, range: Range, onField: (num: number, value: FieldValue) => void): void {
  const cursor: Range = { pos: range.pos, end: range.end };
  while (cursor.pos < cursor.end) {
    const tag = readVarint(buf, cursor);
    const num = Number(tag >> 3n);
    const wire = Number(tag & 7n);
    if (num === 0) throw new Error(`${FAIL}: field number 0`);
    if (wire === 0) {
      onField(num, readVarint(buf, cursor));
    } else if (wire === 1 || wire === 5) {
      const size = wire === 1 ? 8 : 4;
      if (cursor.pos + size > cursor.end) throw new Error(`${FAIL}: truncated fixed field`);
      cursor.pos += size;
    } else if (wire === 2) {
      const length = readVarint(buf, cursor);
      if (length > BigInt(cursor.end - cursor.pos)) throw new Error(`${FAIL}: length runs past the buffer`);
      const size = Number(length);
      onField(num, { pos: cursor.pos, end: cursor.pos + size });
      cursor.pos += size;
    } else {
      throw new Error(`${FAIL}: unsupported wire type ${wire}`);
    }
  }
}

function text(buf: Buffer, range: Range): string {
  return buf.toString("utf8", range.pos, range.end);
}

/** XmlNode: element = 1. XmlElement: name = 3, attribute = 4, child (XmlNode) = 5. */
function walkElement(buf: Buffer, nodeRange: Range, manifest: ProtoManifest, depth: number): boolean {
  if (depth > MAX_DEPTH) throw new Error(`${FAIL}: nesting too deep`);
  let elementRange: Range | undefined;
  readMessage(buf, nodeRange, (num, value) => {
    if (num === 1 && isBytes(value)) elementRange = value;
  });
  if (!elementRange) return false;

  let name = "";
  const attrs: Attr[] = [];
  const children: Range[] = [];
  readMessage(buf, elementRange, (num, value) => {
    if (!isBytes(value)) return;
    if (num === 3) name = text(buf, value);
    else if (num === 4) attrs.push(readAttribute(buf, value));
    else if (num === 5) children.push(value);
  });

  applyElement(manifest, name, attrs);
  for (const child of children) walkElement(buf, child, manifest, depth + 1);
  return true;
}

/** XmlAttribute: name = 2, value = 3, compiled_item = 6 (Item.prim = 7; Primitive int = 6, bool = 8). */
function readAttribute(buf: Buffer, range: Range): Attr {
  const attr: Attr = { name: "", value: "" };
  readMessage(buf, range, (num, value) => {
    if (!isBytes(value)) return;
    if (num === 2) attr.name = text(buf, value);
    else if (num === 3) attr.value = text(buf, value);
    else if (num === 6) readItem(buf, value, attr);
  });
  return attr;
}

function readItem(buf: Buffer, item: Range, attr: Attr): void {
  readMessage(buf, item, (num, value) => {
    if (num !== 7 || !isBytes(value)) return;
    readMessage(buf, value, (primNum, primValue) => {
      if (isBytes(primValue)) return;
      if (primNum === 6) attr.int = Number(BigInt.asIntN(32, BigInt(primValue)));
      else if (primNum === 8) attr.bool = primValue !== 0n && primValue !== 0;
    });
  });
}

function intOf(attr: Attr): number | undefined {
  if (attr.int !== undefined) return attr.int;
  return /^\d+$/.test(attr.value) ? Number(attr.value) : undefined;
}

function boolOf(attr: Attr): boolean | undefined {
  if (attr.bool !== undefined) return attr.bool;
  if (attr.value === "true") return true;
  if (attr.value === "false") return false;
  return undefined;
}

function applyElement(manifest: ProtoManifest, name: string, attrs: Attr[]): void {
  for (const attr of attrs) {
    if (name === "manifest" && attr.name === "package") manifest.packageName = attr.value;
    else if (name === "manifest" && attr.name === "split") manifest.split = attr.value;
    else if (name === "uses-sdk" && attr.name === "minSdkVersion") manifest.minSdk = intOf(attr) ?? manifest.minSdk;
    else if (name === "uses-sdk" && attr.name === "targetSdkVersion") manifest.targetSdk = intOf(attr) ?? manifest.targetSdk;
    else if (name === "application" && attr.name === "debuggable") manifest.debuggable = boolOf(attr) ?? manifest.debuggable;
    else if (name === "uses-permission" && attr.name === "name" && attr.value) manifest.permissions.push(attr.value);
  }
}
