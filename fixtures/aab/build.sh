#!/usr/bin/env bash
# Builds fixtures/sample.aab with bundletool. Inputs come from the environment only:
#   AAPT2, ANDROID_JAR, BUNDLETOOL_JAR (see README.md). Optional: DEX_FILE.
set -euo pipefail

BUNDLETOOL_VERSION=1.18.3
BUNDLETOOL_SHA256=a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29

: "${AAPT2:?set AAPT2 to the aapt2 binary}"
: "${ANDROID_JAR:?set ANDROID_JAR to android.jar of platform 35}"
: "${BUNDLETOOL_JAR:?set BUNDLETOOL_JAR to bundletool-all-${BUNDLETOOL_VERSION}.jar}"

echo "${BUNDLETOOL_SHA256}  ${BUNDLETOOL_JAR}" | shasum -a 256 -c - >/dev/null \
  || { echo "bundletool jar SHA-256 mismatch" >&2; exit 1; }
[ "$(java -jar "$BUNDLETOOL_JAR" version)" = "$BUNDLETOOL_VERSION" ] \
  || { echo "expected bundletool $BUNDLETOOL_VERSION" >&2; exit 1; }

HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../sample.aab"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cd "$WORK"

cat > AndroidManifest.xml <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="dev.appaudit.bundle"
    android:versionCode="1">
    <uses-permission android:name="android.permission.INTERNET" />
    <application android:debuggable="true" />
</manifest>
XML

"$AAPT2" link --proto-format --min-sdk-version 24 --target-sdk-version 35 \
  -I "$ANDROID_JAR" --manifest AndroidManifest.xml -o base.apk

mkdir -p mod/manifest mod/dex mod/lib/arm64-v8a mod/lib/x86_64 unpacked
unzip -q base.apk -d unpacked
cp unpacked/AndroidManifest.xml mod/manifest/AndroidManifest.xml
cp unpacked/resources.pb mod/resources.pb

if [ -n "${DEX_FILE:-}" ]; then
  cp "$DEX_FILE" mod/dex/classes.dex
else
  printf 'Lcom/example/MainActivity; Lcom/example/FeatureManager;' > mod/dex/classes.dex
fi
printf 'ELF fixture' > mod/lib/arm64-v8a/libfixture.so
printf 'ELF fixture' > mod/lib/x86_64/libfixture.so
printf 'fixture symbols' > symbols.sym
printf 'fixture profile' > baseline.prof

# Fixed timestamps keep the zip bytes stable between runs.
find mod -exec touch -t 202001010000 {} +
(cd mod && zip -q -X -r ../base.zip manifest resources.pb dex lib)

java -jar "$BUNDLETOOL_JAR" build-bundle \
  --modules=base.zip \
  --metadata-file=com.android.tools.build.debugsymbols/arm64-v8a/libfixture.so.sym:symbols.sym \
  --metadata-file=com.android.tools.build.profiles/baseline.prof:baseline.prof \
  --output="$OUT" --overwrite
echo "wrote fixtures/sample.aab"
