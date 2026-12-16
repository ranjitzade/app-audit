import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname } from "node:path";
import yauzl from "yauzl";

export interface ArtifactEntry {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
  compressionMethod: number;
  bytes?: Buffer;
}

export interface ArtifactIndex {
  path: string;
  type: "apk" | "aab" | "ipa" | "unknown";
  sizeBytes: number;
  entries: ArtifactEntry[];
  readEntry(name: string): Promise<Buffer>;
  readEntries(names: string[]): Promise<Map<string, Buffer>>;
  /** One pass over the archive. Each visit finishes before the next entry is read, so only one entry is held at a time. */
  visitEntries(names: string[], visit: (name: string, bytes: Buffer) => void | Promise<void>): Promise<void>;
}

export async function indexArtifact(path: string): Promise<ArtifactIndex> {
  const entries: ArtifactEntry[] = [];
  const sizeBytes = (await stat(path)).size;

  await withZip(path, async (zip) => {
    await new Promise<void>((resolve, reject) => {
      zip.readEntry();
      zip.on("entry", (entry: yauzl.Entry) => {
        entries.push({
          name: entry.fileName,
          compressedSize: entry.compressedSize,
          uncompressedSize: entry.uncompressedSize,
          compressionMethod: entry.compressionMethod
        });
        zip.readEntry();
      });
      zip.on("end", resolve);
      zip.on("error", reject);
    });
  });

  return {
    path,
    type: artifactType(path),
    sizeBytes,
    entries,
    readEntry: (name) => readZipEntry(path, name),
    readEntries: (names) => readZipEntries(path, names),
    visitEntries: (names, visit) => visitZipEntries(path, names, visit)
  };
}

async function visitZipEntries(path: string, names: string[], visit: (name: string, bytes: Buffer) => void | Promise<void>): Promise<void> {
  const wanted = new Set(names);
  if (wanted.size === 0) return;
  const visited = new Set<string>();

  await withZip(path, async (zip) => {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        zip.close();
        reject(error instanceof Error ? error : new Error(String(error)));
      };
      const finish = () => {
        if (settled) return;
        settled = true;
        zip.close();
        resolve();
      };
      zip.readEntry();
      zip.on("entry", (entry: yauzl.Entry) => {
        if (!wanted.has(entry.fileName) || visited.has(entry.fileName)) {
          zip.readEntry();
          return;
        }
        zip.openReadStream(entry, (error, stream) => {
          if (error || !stream) {
            fail(error ?? new Error(`Unable to read ${entry.fileName}`));
            return;
          }
          const chunks: Buffer[] = [];
          stream.on("data", (chunk: Buffer) => chunks.push(chunk));
          stream.on("error", fail);
          stream.on("end", () => {
            visited.add(entry.fileName);
            Promise.resolve(visit(entry.fileName, Buffer.concat(chunks))).then(() => {
              if (visited.size === wanted.size) finish();
              else zip.readEntry();
            }, fail);
          });
        });
      });
      zip.on("end", () => {
        const missing = [...wanted].filter((name) => !visited.has(name));
        if (missing.length > 0) fail(new Error(`Entries not found: ${missing.join(", ")}`));
        else finish();
      });
      zip.on("error", fail);
    });
  });
}

async function readZipEntry(path: string, name: string): Promise<Buffer> {
  return withZip(path, async (zip) => {
    return new Promise<Buffer>((resolve, reject) => {
      zip.readEntry();
      zip.on("entry", (entry: yauzl.Entry) => {
        if (entry.fileName !== name) {
          zip.readEntry();
          return;
        }
        zip.openReadStream(entry, (error, stream) => {
          if (error) {
            reject(error);
            return;
          }
          if (!stream) {
            reject(new Error(`Unable to read ${name}`));
            return;
          }
          const chunks: Buffer[] = [];
          stream.on("data", (chunk: Buffer) => chunks.push(chunk));
          stream.on("error", reject);
          stream.on("end", () => resolve(Buffer.concat(chunks)));
        });
      });
      zip.on("end", () => reject(new Error(`Entry not found: ${name}`)));
      zip.on("error", reject);
    });
  });
}

async function readZipEntries(path: string, names: string[]): Promise<Map<string, Buffer>> {
  const wanted = new Set(names);
  const results = new Map<string, Buffer>();
  if (wanted.size === 0) return results;

  return withZip(path, async (zip) => {
    return new Promise<Map<string, Buffer>>((resolve, reject) => {
      let settled = false;
      const fail = (error: Error) => {
        if (settled) return;
        settled = true;
        zip.close();
        reject(error);
      };
      const succeed = () => {
        if (settled) return;
        settled = true;
        zip.close();
        resolve(results);
      };
      zip.readEntry();
      zip.on("entry", (entry: yauzl.Entry) => {
        if (!wanted.has(entry.fileName)) {
          zip.readEntry();
          return;
        }
        zip.openReadStream(entry, (error, stream) => {
          if (error) {
            fail(error);
            return;
          }
          if (!stream) {
            fail(new Error(`Unable to read ${entry.fileName}`));
            return;
          }
          const chunks: Buffer[] = [];
          stream.on("data", (chunk: Buffer) => chunks.push(chunk));
          stream.on("error", fail);
          stream.on("end", () => {
            results.set(entry.fileName, Buffer.concat(chunks));
            if (results.size === wanted.size) {
              succeed();
              return;
            }
            zip.readEntry();
          });
        });
      });
      zip.on("end", () => {
        const missing = [...wanted].filter((name) => !results.has(name));
        if (missing.length > 0) fail(new Error(`Entries not found: ${missing.join(", ")}`));
        else succeed();
      });
      zip.on("error", fail);
    });
  });
}

async function withZip<T>(path: string, callback: (zip: yauzl.ZipFile) => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    yauzl.open(path, { lazyEntries: true, autoClose: true }, async (error, zip) => {
      if (error) {
        reject(error);
        return;
      }
      if (!zip) {
        reject(new Error(`Unable to open ${path}`));
        return;
      }
      try {
        resolve(await callback(zip));
      } catch (callbackError) {
        reject(callbackError);
      }
    });
  });
}

function artifactType(path: string): ArtifactIndex["type"] {
  const extension = extname(path).toLowerCase();
  if (extension === ".apk") return "apk";
  if (extension === ".aab") return "aab";
  if (extension === ".ipa") return "ipa";
  return "unknown";
}

export function streamArtifact(path: string) {
  return createReadStream(path);
}
