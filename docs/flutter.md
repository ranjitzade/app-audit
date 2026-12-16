# Flutter checks

`app-audit` detects Flutter Android artifacts when the APK or AAB contains `libflutter.so` or `flutter_assets/`. In a bundle, `flutter_assets/` is looked up under each module's `assets/` folder.

Checks in the Flutter pack:

- `flutter-assets-large`: warns when `flutter_assets/` entries exceed the default size threshold.
- `flutter-material-icons-not-shaken`: warns when `MaterialIcons` font size suggests icon tree-shaking did not run.
- `flutter-jit-artifact`: fails when JIT/debug artifacts such as `kernel_blob.bin` are packaged.

For a bundle the sizes are as uploaded, not per-device download sizes.

The checks are static and only inspect the built artifact. They are heuristics, not proof. See the README section "What this does not do".
