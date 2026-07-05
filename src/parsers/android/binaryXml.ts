export interface AndroidManifest {
  packageName?: string;
  minSdk?: number;
  targetSdk?: number;
  debuggable?: boolean;
  split?: string;
}

interface DecodedAttribute {
  name: string;
  value: string | number | boolean;
}

export function decodeManifest(buffer: Buffer): AndroidManifest {
  const manifest: AndroidManifest = {};
  const strings = readStringPool(buffer);
  let offset = 8;

  while (offset + 8 <= buffer.length) {
    const type = buffer.readUInt16LE(offset);
    const headerSize = buffer.readUInt16LE(offset + 2);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    if (chunkSize <= 0) break;

    if (type === 0x0102) {
      const name = stringAt(strings, buffer.readUInt32LE(offset + 20));
      const attrStart = buffer.readUInt16LE(offset + 24);
      const attrSize = buffer.readUInt16LE(offset + 26);
      const attrCount = buffer.readUInt16LE(offset + 28);
      const attrs = readAttributes(buffer, strings, offset + headerSize + attrStart, attrSize, attrCount);
      applyElement(manifest, name, attrs);
    }
    offset += chunkSize;
  }

  return manifest;
}

function applyElement(manifest: AndroidManifest, name: string, attrs: DecodedAttribute[]): void {
  for (const attr of attrs) {
    if (name === "manifest" && attr.name === "package" && typeof attr.value === "string") {
      manifest.packageName = attr.value;
    }
    if (name === "manifest" && attr.name === "split" && typeof attr.value === "string") {
      manifest.split = attr.value;
    }
    if (name === "uses-sdk" && attr.name === "minSdkVersion" && typeof attr.value === "number") {
      manifest.minSdk = attr.value;
    }
    if (name === "uses-sdk" && attr.name === "targetSdkVersion" && typeof attr.value === "number") {
      manifest.targetSdk = attr.value;
    }
    if (name === "application" && attr.name === "debuggable" && typeof attr.value === "boolean") {
      manifest.debuggable = attr.value;
    }
  }
}

function readAttributes(
  buffer: Buffer,
  strings: string[],
  offset: number,
  attrSize: number,
  attrCount: number
): DecodedAttribute[] {
  const attrs: DecodedAttribute[] = [];
  for (let index = 0; index < attrCount; index += 1) {
    const base = offset + index * attrSize;
    const name = stringAt(strings, buffer.readUInt32LE(base + 4));
    const rawValueIndex = buffer.readUInt32LE(base + 8);
    const valueType = buffer.readUInt8(base + 15);
    const data = buffer.readUInt32LE(base + 16);
    attrs.push({
      name,
      value: typedValue(strings, rawValueIndex, valueType, data)
    });
  }
  return attrs;
}

function typedValue(strings: string[], rawValueIndex: number, valueType: number, data: number): string | number | boolean {
  if (valueType === 0x03) return stringAt(strings, rawValueIndex === 0xffffffff ? data : rawValueIndex);
  if (valueType === 0x10 || valueType === 0x11) return data;
  if (valueType === 0x12) return data !== 0;
  return rawValueIndex === 0xffffffff ? String(data) : stringAt(strings, rawValueIndex);
}

function readStringPool(buffer: Buffer): string[] {
  let offset = 8;
  while (offset + 8 <= buffer.length) {
    const type = buffer.readUInt16LE(offset);
    const headerSize = buffer.readUInt16LE(offset + 2);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    if (type === 0x0001) {
      const stringCount = buffer.readUInt32LE(offset + 8);
      const flags = buffer.readUInt32LE(offset + 16);
      const stringsStart = offset + buffer.readUInt32LE(offset + 20);
      const utf8 = (flags & 0x00000100) !== 0;
      const strings: string[] = [];
      for (let index = 0; index < stringCount; index += 1) {
        const stringOffset = buffer.readUInt32LE(offset + headerSize + index * 4);
        strings.push(utf8 ? readUtf8String(buffer, stringsStart + stringOffset) : readUtf16String(buffer, stringsStart + stringOffset));
      }
      return strings;
    }
    offset += chunkSize;
  }
  throw new Error("AXML string pool not found");
}

function readUtf8String(buffer: Buffer, offset: number): string {
  const lengthInfo = readLength8(buffer, offset);
  const byteLengthInfo = readLength8(buffer, lengthInfo.nextOffset);
  return buffer.toString("utf8", byteLengthInfo.nextOffset, byteLengthInfo.nextOffset + byteLengthInfo.length);
}

function readUtf16String(buffer: Buffer, offset: number): string {
  const lengthInfo = readLength16(buffer, offset);
  return buffer.toString("utf16le", lengthInfo.nextOffset, lengthInfo.nextOffset + lengthInfo.length * 2);
}

function readLength8(buffer: Buffer, offset: number): { length: number; nextOffset: number } {
  const first = buffer.readUInt8(offset);
  if ((first & 0x80) === 0) return { length: first, nextOffset: offset + 1 };
  return { length: ((first & 0x7f) << 8) | buffer.readUInt8(offset + 1), nextOffset: offset + 2 };
}

function readLength16(buffer: Buffer, offset: number): { length: number; nextOffset: number } {
  const first = buffer.readUInt16LE(offset);
  if ((first & 0x8000) === 0) return { length: first, nextOffset: offset + 2 };
  return { length: ((first & 0x7fff) << 16) | buffer.readUInt16LE(offset + 2), nextOffset: offset + 4 };
}

function stringAt(strings: string[], index: number): string {
  const value = strings[index];
  if (value == null) throw new Error(`Invalid string index ${index}`);
  return value;
}
