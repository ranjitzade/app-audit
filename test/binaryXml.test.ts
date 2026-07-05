import { describe, expect, it } from "vitest";
import { decodeManifest } from "../src/parsers/android/binaryXml.js";
import { buildManifestFixture } from "./helpers/axmlFixture.js";

describe("decodeManifest", () => {
  it("decodes package, sdk versions, debuggable flag, and split metadata", () => {
    const manifest = decodeManifest(
      buildManifestFixture({
        packageName: "dev.appaudit.sample",
        minSdk: 23,
        targetSdk: 35,
        debuggable: true,
        split: "arm64_v8a"
      })
    );

    expect(manifest).toEqual({
      packageName: "dev.appaudit.sample",
      minSdk: 23,
      targetSdk: 35,
      debuggable: true,
      split: "arm64_v8a"
    });
  });
});
