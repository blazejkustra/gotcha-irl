This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building

This project builds locally only. Never use EAS (`eas build`, `eas submit`, `eas update`).

```bash
npx expo prebuild --platform ios --clean
npx expo run:ios                              # Debug build + Metro
npx expo run:ios --configuration Release      # Release build
```

CocoaPods must be on `PATH` (`export PATH=/opt/homebrew/opt/cocoapods/bin:$PATH` on this machine). See README.md for the full flow and DECISIONS.md for why things are set up the way they are.

## Rendering

Splats render with TypeGPU Kit (`@typegpu/kit`) on react-native-webgpu in worklets Bundle Mode. Read the docs shipped in `node_modules/@typegpu/kit/docs` and the `.d.ts` files before using a Kit API; the splats module is unstable and versions are pinned on purpose. The Metro, metro-runtime and worklets patches in `patches/` are required.

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, rebuild with `npx expo run:ios`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
