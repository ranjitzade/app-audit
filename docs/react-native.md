# React Native checks

`app-audit` detects React Native Android artifacts when the APK or AAB contains `assets/index.android.bundle` or `libhermes.so`. In a bundle the assets path is looked up under each module (`base/assets/...`).

Checks in the React Native pack:

- `rn-hermes-missing`: warns when `libhermes.so` is absent.
- `rn-js-bundle-large`: warns when `assets/index.android.bundle` is large and includes an approximate plain-bundle module count.
- `rn-source-map-shipped`: fails when `.map` files are packaged in the artifact.

In a bundle, `BUNDLE-METADATA/` is build metadata that never reaches a device, so a source map or R8 mapping file there is not reported as `rn-source-map-shipped`.

The checks are static and only inspect the built artifact. They are heuristics, not proof. See the README section "What this does not do".
