# Scripted AAB fixture

`fixtures/sample.aab` is a tiny real bundle built by `build.sh` with bundletool. It has no source app: the manifest, the placeholder dex text and the two native files are written by the script.

Contents: `base/manifest/AndroidManifest.xml` (package `dev.appaudit.bundle`, debuggable, INTERNET, minSdk 24, targetSdk 35), `base/resources.pb`, `base/dex/classes.dex`, `base/lib/arm64-v8a/libfixture.so`, `base/lib/x86_64/libfixture.so`, a debug symbol file and a baseline profile under `BUNDLE-METADATA/`.

## Tool versions

| Tool | Version |
|---|---|
| JDK | OpenJDK 17.0.18 |
| aapt2 | 2.20-14042983 (build-tools 36.1.0) |
| android.jar | platform 35 |
| bundletool | 1.18.3 |
| bundletool jar SHA-256 | `a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29` |

## Environment variables

| Variable | Meaning |
|---|---|
| `AAPT2` | the aapt2 binary of build-tools 36.1.0 |
| `ANDROID_JAR` | android.jar of platform 35 |
| `BUNDLETOOL_JAR` | `bundletool-all-1.18.3.jar` from the official google/bundletool release; the script checks its SHA-256 and version |
| `DEX_FILE` | optional real dex to use instead of the placeholder |

## Command

```bash
AAPT2=... ANDROID_JAR=... BUNDLETOOL_JAR=... bash fixtures/aab/build.sh
```

## Placeholder dex: outcome A

bundletool 1.18.3 accepts the placeholder text file as `base/dex/classes.dex`. It does not parse dex files, so the weak R8 signal stays (the dex holds no obfuscated names). T13 can assert `r8-missing-or-weak`. If a later bundletool rejects the placeholder, build a dex with `javac --release 17` and `d8`, pass it as `DEX_FILE`, and note outcome B here.

## Baseline profile

bundletool accepts `--metadata-file=com.android.tools.build.profiles/baseline.prof:<file>`, so the bundle holds `BUNDLE-METADATA/com.android.tools.build.profiles/baseline.prof`. The content is placeholder text, not a real profile.

## Notes

- The script needs `zip`, `unzip`, `shasum` and `java` on PATH.
- The manifest declares `android:versionCode="1"`: bundletool refuses a bundle without one.
- Zip entry times are fixed, so rebuilding gives the same bytes with this toolchain.
