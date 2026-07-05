# Flutter checks

`app-audit` detects Flutter Android artifacts when the APK/AAB contains `libflutter.so` or `flutter_assets/`.

Checks in the Flutter pack:

- `flutter-assets-large`: warns when `flutter_assets/` entries exceed the default size threshold.
- `flutter-material-icons-not-shaken`: warns when `MaterialIcons` font size suggests icon tree-shaking did not run.
- `flutter-jit-artifact`: fails when JIT/debug artifacts such as `kernel_blob.bin` are packaged.

The checks are static and only inspect the built artifact.
