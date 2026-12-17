# Decisions

Choices made while building, with the reason for each.

## Platform and tooling
- **Expo SDK 59.0.3** (npm tag `next`), React Native 0.89.0, React 19.3. RN 0.89.0 satisfies TypeGPU Kit's `react-native >=0.88.1` peer.
- **react-native-webgpu 0.28.0**, **react-native-worklets 0.14.1** (the version Expo 59 pins), **typegpu 0.12.12**, **@typegpu/kit 0.2.0**, `@typegpu/noise` 0.12.1, `@typegpu/color` 0.12.2. All pinned exactly because the splats module is marked unstable.
- **Bundle Mode Metro patches.** Kit's docs ship patches for Metro 0.87.1, but Expo 59 uses Metro 0.88.2. Following the docs' npm instructions, the patches come from worklets' own Bundle Mode patch set (`worklets-0.14-stable` branch), whose table maps Metro 0.88.2 to the `metro` 0.87.1 patch and the `metro-runtime` 0.88.2 patch. They are applied with patch-package on `postinstall`. The `metro` patch needed its line offsets refreshed for 0.88.2 (same change).
- **`legacy-peer-deps=true` in `.npmrc`.** expo-router 59 pulls a web-only Radix dependency whose `react-dom` peer wants React 19.3.1 while Expo 59 pins React 19.3.0. The app never uses react-dom on iOS.
- **expo-video instead of expo-video-thumbnails** for key-frame extraction: `expo-video-thumbnails` has no SDK 59 release.
- **Local builds only.** `expo prebuild` + `xcodebuild` / `expo run:ios`. No EAS anywhere.
- **Bundle id `app.gotchairl.ios`**, version 1.0.0, build 1. The Apple Team ID is read from `APPLE_TEAM_ID` in a gitignored `.env`.
- **Simulator targets.** The installed iOS 27.1 runtime (24A94425) only supports the "iPhone Duo" device type, so an iPhone 17 Pro Max cannot run iOS 27.1 here (`simctl create` fails with "Incompatible device"). Primary 6.9" target: a fresh iPhone 17 Pro Max on iOS 27.0. iOS 27.1 is covered on a fresh iPhone Duo, and iOS 26.4 on a fresh iPhone 17 Pro Max.
- **CocoaPods** is installed by Homebrew but not linked on this machine; builds put `/opt/homebrew/opt/cocoapods/bin` on `PATH`.
- **No expo-dev-client.** Its SDK 59 pods failed to resolve (`expo-dev-menu/Main` missing from expo-dev-menu 59.0.1). Debug builds use plain `expo run:ios` with Metro, and release builds bundle JS.
- **Worklets import-forwarding patch.** Babel 7.29.20 reports ES import bindings as `constant: false`, so worklets 0.14.1's Bundle Mode never forwarded `typegpu` imports into scene worklets, and the hosted scene failed with "Tried to synchronously call a Remote Function ... initFromDevice". `patches/react-native-worklets+0.14.1.patch` changes its `isImport` check to "no constant violations", which is what the check means. Applied by patch-package with the Metro patches.
- **Local Worker port 8788.** Another local process on this machine already listens on 8787, so `npm run dev` in `worker/` serves on 8788 and the app's default `EXPO_PUBLIC_API_URL` is `http://localhost:8788` (the simulator reaches the Mac's localhost).
