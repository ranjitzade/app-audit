/** Minimal protobuf encoder for aapt2 XmlNode fixtures. Mirrors the reader, so T13 also checks real aapt2 output. */
export function varint(value: number): Buffer {
  const bytes: number[] = [];
  let rest = BigInt(value);
  if (rest < 0n) rest = BigInt.asUintN(64, rest);
  while (rest >= 0x80n) {
    bytes.push(Number(rest & 0x7fn) | 0x80);
    rest >>= 7n;
  }
  bytes.push(Number(rest));
  return Buffer.from(bytes);
}

export function field(num: number, wireType: number, payload: Buffer): Buffer {
  return Buffer.concat([varint(num * 8 + wireType), payload]);
}

export function varintField(num: number, value: number): Buffer {
  return field(num, 0, varint(value));
}

export function bytesField(num: number, payload: Buffer | string): Buffer {
  const data = typeof payload === "string" ? Buffer.from(payload, "utf8") : payload;
  return field(num, 2, Buffer.concat([varint(data.length), data]));
}

export type AttrValue = string | { int: number } | { bool: boolean };

export interface FixtureAttr {
  name: string;
  value: AttrValue;
  /** When true, only the string value is written, with no compiled_item. */
  stringOnly?: boolean;
}

export function attribute(attr: FixtureAttr): Buffer {
  const raw = typeof attr.value === "string" ? attr.value : "int" in attr.value ? String(attr.value.int) : String(attr.value.bool);
  const parts = [bytesField(1, "http://schemas.android.com/apk/res/android"), bytesField(2, attr.name), bytesField(3, raw)];
  if (!attr.stringOnly && typeof attr.value !== "string") {
    const prim = "int" in attr.value ? varintField(6, attr.value.int) : varintField(8, attr.value.bool ? 1 : 0);
    parts.push(bytesField(6, bytesField(7, prim)));
  }
  return Buffer.concat(parts);
}

export function element(name: string, attrs: Array<FixtureAttr | Buffer> = [], children: Buffer[] = []): Buffer {
  const parts = [bytesField(3, name)];
  for (const attr of attrs) parts.push(bytesField(4, Buffer.isBuffer(attr) ? attr : attribute(attr)));
  for (const child of children) parts.push(bytesField(5, node(child)));
  return Buffer.concat(parts);
}

export function node(el: Buffer): Buffer {
  return bytesField(1, el);
}

export interface ProtoManifestFixture {
  packageName: string;
  minSdk: number;
  targetSdk: number;
  debuggable: boolean;
  permissions: string[];
  /** Write debuggable as the string "true" only. */
  debuggableStringOnly?: boolean;
}

export function buildProtoManifest(options: ProtoManifestFixture): Buffer {
  const pkg = Buffer.concat([bytesField(2, "package"), bytesField(3, options.packageName)]);
  const sdk = element("uses-sdk", [
    { name: "minSdkVersion", value: { int: options.minSdk } },
    { name: "targetSdkVersion", value: { int: options.targetSdk } }
  ]);
  const perms = options.permissions.map((name) => element("uses-permission", [{ name: "name", value: name }]));
  const app = element(
    "application",
    options.debuggable
      ? [{ name: "debuggable", value: options.debuggableStringOnly ? "true" : { bool: true }, stringOnly: options.debuggableStringOnly }]
      : []
  );
  return node(element("manifest", [pkg], [sdk, ...perms, app]));
}
