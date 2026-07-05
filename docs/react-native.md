# React Native checks

`app-audit` detects React Native Android artifacts when the APK/AAB contains `assets/index.android.bundle` or `libhermes.so`.

Checks in the React Native pack:

- `rn-hermes-missing`: warns when `libhermes.so` is absent.
- `rn-js-bundle-large`: warns when `assets/index.android.bundle` is large and includes an approximate plain-bundle module count.
- `rn-source-map-shipped`: fails when `.map` files are packaged in the artifact.

The checks are static and only inspect the built artifact.
