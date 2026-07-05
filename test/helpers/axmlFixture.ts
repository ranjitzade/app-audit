export interface ManifestFixtureOptions {
  packageName: string;
  minSdk: number;
  targetSdk: number;
  debuggable: boolean;
  split?: string;
}

export function buildManifestFixture(_options: ManifestFixtureOptions): Buffer {
  const options = _options;
  const strings = unique([
    "manifest",
    "uses-sdk",
    "application",
    "package",
    "split",
    "minSdkVersion",
    "targetSdkVersion",
    "debuggable",
    options.packageName,
    options.split ?? "",
    String(options.minSdk),
    String(options.targetSdk),
    "true",
    "false"
  ]);
  const stringIndex = new Map(strings.map((value, index) => [value, index]));
  const resourceIds = [
    0,
    0,
    0,
    0x01010000,
    0,
    0x0101020c,
    0x01010270,
    0x0101000f
  ];
  const chunks = [
    stringPoolChunk(strings),
    resourceMapChunk(resourceIds),
    startElement("manifest", [
      stringAttr("package", options.packageName),
      ...(options.split ? [stringAttr("split", options.split)] : [])
    ]),
    startElement("uses-sdk", [
      intAttr("minSdkVersion", options.minSdk),
      intAttr("targetSdkVersion", options.targetSdk)
    ]),
    endElement("uses-sdk"),
    startElement("application", [boolAttr("debuggable", options.debuggable)]),
    endElement("application"),
    endElement("manifest")
  ];

  const size = 8 + chunks.reduce((total, chunk) => total + chunk.length, 0);
  return Buffer.concat([header(0x0003, 8, size), ...chunks]);

  function startElement(name: string, attrs: Attribute[]): Buffer {
    const attrBuffers = attrs.map((attr) => attrBuffer(attr));
    const size = 36 + attrBuffers.reduce((total, attr) => total + attr.length, 0);
    const chunk = Buffer.alloc(36);
    header(0x0102, 16, size).copy(chunk, 0);
    chunk.writeUInt32LE(0, 8);
    chunk.writeUInt32LE(0xffffffff, 12);
    chunk.writeUInt32LE(0xffffffff, 16);
    chunk.writeUInt32LE(requiredIndex(name), 20);
    chunk.writeUInt16LE(20, 24);
    chunk.writeUInt16LE(20, 26);
    chunk.writeUInt16LE(attrs.length, 28);
    chunk.writeUInt16LE(0, 30);
    chunk.writeUInt16LE(0, 32);
    chunk.writeUInt16LE(0, 34);
    return Buffer.concat([chunk, ...attrBuffers]);
  }

  function endElement(name: string): Buffer {
    const chunk = Buffer.alloc(24);
    header(0x0103, 16, 24).copy(chunk, 0);
    chunk.writeUInt32LE(0, 8);
    chunk.writeUInt32LE(0xffffffff, 12);
    chunk.writeUInt32LE(0xffffffff, 16);
    chunk.writeUInt32LE(requiredIndex(name), 20);
    return chunk;
  }

  function attrBuffer(attr: Attribute): Buffer {
    const chunk = Buffer.alloc(20);
    chunk.writeUInt32LE(0xffffffff, 0);
    chunk.writeUInt32LE(requiredIndex(attr.name), 4);
    chunk.writeUInt32LE(attr.rawValue == null ? 0xffffffff : requiredIndex(attr.rawValue), 8);
    chunk.writeUInt16LE(8, 12);
    chunk.writeUInt8(0, 14);
    chunk.writeUInt8(attr.type, 15);
    chunk.writeUInt32LE(attr.data, 16);
    return chunk;
  }

  function requiredIndex(value: string): number {
    const index = stringIndex.get(value);
    if (index == null) throw new Error(`missing string ${value}`);
    return index;
  }
}

interface Attribute {
  name: string;
  rawValue?: string;
  type: number;
  data: number;
}

function stringAttr(name: string, value: string): Attribute {
  return { name, rawValue: value, type: 0x03, data: 0 };
}

function intAttr(name: string, value: number): Attribute {
  return { name, type: 0x10, data: value };
}

function boolAttr(name: string, value: boolean): Attribute {
  return { name, rawValue: value ? "true" : "false", type: 0x12, data: value ? 0xffffffff : 0 };
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function header(type: number, headerSize: number, chunkSize: number): Buffer {
  const buffer = Buffer.alloc(8);
  buffer.writeUInt16LE(type, 0);
  buffer.writeUInt16LE(headerSize, 2);
  buffer.writeUInt32LE(chunkSize, 4);
  return buffer;
}

function stringPoolChunk(strings: string[]): Buffer {
  const encoded = strings.map((value) => encodeString(value));
  const offsets = Buffer.alloc(strings.length * 4);
  let cursor = 0;
  encoded.forEach((value, index) => {
    offsets.writeUInt32LE(cursor, index * 4);
    cursor += value.length;
  });
  const stringsStart = 28 + offsets.length;
  const data = Buffer.concat(encoded);
  const size = stringsStart + data.length;
  const chunk = Buffer.alloc(28);
  header(0x0001, 28, size).copy(chunk, 0);
  chunk.writeUInt32LE(strings.length, 8);
  chunk.writeUInt32LE(0, 12);
  chunk.writeUInt32LE(0x00000100, 16);
  chunk.writeUInt32LE(stringsStart, 20);
  chunk.writeUInt32LE(0, 24);
  return Buffer.concat([chunk, offsets, data]);
}

function encodeString(value: string): Buffer {
  const text = Buffer.from(value, "utf8");
  if (text.length > 127) throw new Error("fixture strings must be short");
  return Buffer.concat([Buffer.from([value.length, text.length]), text, Buffer.from([0])]);
}

function resourceMapChunk(ids: number[]): Buffer {
  const body = Buffer.alloc(ids.length * 4);
  ids.forEach((id, index) => body.writeUInt32LE(id, index * 4));
  return Buffer.concat([header(0x0180, 8, 8 + body.length), body]);
}
