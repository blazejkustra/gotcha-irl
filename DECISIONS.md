# Decisions

Choices made while building, with the reason for each.

## Platform and tooling
- **Expo SDK 59.0.3** (npm tag `next`), React Native 0.89.1, React 19.3. RN 0.89.1 satisfies TypeGPU Kit's `react-native >=0.88.1` peer.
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
- **React Native 0.89.1.** The SDK 59 template installed 0.89.0, but expo 59.0.3 is built against 0.89.1 (`bundledNativeModules.json`). With 0.89.0, every network response in a Debug build crashed with `+[RCTInspectorNetworkReporter maybeStoreResponseBody:body:]: unrecognized selector`, because the precompiled ExpoModulesCore calls an inspector method that first shipped in 0.89.1. `npx expo install --check` now reports no mismatches.
- **`@react-native/jest-preset` 0.89.1** is installed explicitly: jest-expo 59 moved the React Native preset to this peer package.
- **Project-local Metro cache.** Worklets Bundle Mode writes generated worklet files into `node_modules/react-native-worklets/.worklets` as a side effect of transforming, but Metro's default cache sits in the shared system temp directory. A second checkout on the same Mac got cache hits, never wrote those files, and the app failed to load with ENOENT. `metro.config.js` keeps the cache in `node_modules/.cache/metro` (Metro's `FileStore`, with `metro-cache` 0.88.2 pinned to the Metro version), so the cache and the generated files are always created and deleted together.
- **No symlinked project paths.** Expo 59's Swift module scanner compares realpath-resolved package roots with unresolved file paths, so a checkout under `/tmp` (a symlink to `/private/tmp`) silently loses every scanned native module. Found during the fresh-clone test and noted in the README.

## Splat service
- **KIRI Engine 3DGS API, proxied by our Worker.** KIRI accepts a single walk-around video (`isMesh=0` for Gaussian splats, `isMask=1` to isolate the object) and returns a zip with a `.ply` splat, which is exactly the capture flow of the app. It has a documented REST API with API keys, so the key can live on the Worker and the app never sees it. It was the first candidate named in the brief, and its API matched the flow without workarounds, so no other service was integrated.
- **`SplatProvider` interface** (`src/splat/provider.ts`): `submit`, `status`, `download`, `pollIntervalMs`. `kiri.ts` talks to the Worker; `mock.ts` is the dev-only stand-in.
- **MockSplatProvider** simulates an upload with progress, a queued phase and a multi-minute build (3 minutes, or 25 seconds with Settings > Developer > Fast mock processing), then copies a bundled CC0 sample splat as the result. Its job timestamps live in SQLite so it survives a relaunch like the real service. It is `require`d only behind `__DEV__`, so Metro drops it from release bundles; `EXPO_PUBLIC_SPLAT_PROVIDER=kiri` forces the real provider in a Debug build.
- **Downloads keep the largest `.ply`/`.spz` from KIRI's zip** (fflate `unzipSync`), stored under `Documents/splats/`.

## AI rating
- **Model `claude-sonnet-5-5`** through the Messages API with the official TypeScript SDK, adaptive thinking at `effort: "low"`, structured outputs, cached system prompt. Sonnet is the best price to vision-quality fit for a one-shot rating; the model takes no `temperature`, so consistency comes from the rubric, score bands and anchored examples.
- **Rarity comes from the score.** The model returns `rarityScore` 0 to 100 and the tier is derived from bands (Common 0-49, Uncommon 50-74, Rare 75-87, Epic 88-95, Legendary 96-98, Mythic 99-100). The bands match the target distribution of about 50/25/13/8/3/1 percent when the rubric's scores are spread as instructed, and the same score always means the same tier on server and client.
- **Validation twice.** The Worker validates with zod, retries once with a corrective message, then returns `Common · Unidentified`. The app validates the response again with the same shared schema before saving.
- **People:** the model classifies the subject first. A person returns `{ status: "person" }`; the app deletes the scan's files and shows "Objects only". Nothing is saved.
- **Key frames:** 4 JPEG frames at 12, 37, 62 and 87 percent of the video, at most 768 px on the long edge, quality 0.72, via expo-video `generateThumbnailsAsync` and expo-image-manipulator. The first frame doubles as the collection thumbnail.
- **Consent gate in the pipeline.** After the splat downloads, a job moves to `rating` only when consent is `granted`; otherwise it parks in `awaiting_consent` and the processing screen shows the consent sheet. Declining saves the find unrated, and it can be rated later from its detail screen.

## Abuse protection
- Install ID (random UUID created on first launch, sent as `X-Install-Id`) plus client IP rate limits on the Worker, a 3 MB body limit and a per-frame size limit for rating, a 150 MB video limit, and a 3 jobs per hour per install quota on the splat proxy (Durable Object). Details in `worker/README.md`.

## Offline and resume
- Collection, demo mode and the 3D viewer need no network. Every job step is persisted in SQLite (`jobs` table) with attempts and the next retry time. Retryable errors (offline, timeout, 429, 5xx) back off from 4 s doubling to 5 minutes and honor `Retry-After`; non-retryable ones (400, 413, missing server config) fail with a Retry button. Jobs resume on launch, when the app returns to the foreground and when the network comes back. Work pauses while the app is in the background; iOS gives no reliable background time for multi-minute polling.

## Scanning
- **Ring coverage** integrates the gyroscope's rotation rate around the gravity vector (DeviceMotion), so it works however the phone is held. 36 segments of 10 degrees; turning faster than 40 deg/s shows "Slow down", wobble above 120 deg/s shows "Hold the phone steadier".
- **Light check:** before recording, a silent low-quality still every 3 s reads the EXIF `BrightnessValue`; below -1 shows "More light, please". If the camera refuses stills in video mode the check turns itself off. This cannot be exercised in the simulator (no camera).
- Recording: 15 s minimum before Done, 40 s maximum, muted, 1080p. Imports accept 8 to 90 s videos and are exported at 1080p.

## Visual design
- **Palette (8 colors):** ink `#16131F`, night `#2A2440`, slate `#575079`, bone `#F1E9D2`, mint `#5FD6A4`, sky `#58A6E8`, orchid `#B67CF0`, amber `#F5C04A`. A dark handheld-console menu look built from cool purples with mint as the action color. No orange accent.
- **Rarity colors:** Common bone, Uncommon mint, Rare sky, Epic orchid, Legendary amber, Mythic a four-color prismatic frame (mint, sky, orchid, amber). Rare and above get a moving foil band.
- **Fonts:** Pixelify Sans (headings, buttons) and IBM Plex Mono (body), both SIL OFL 1.1, bundled as static TTFs through the expo-font config plugin. Licenses in `assets/fonts/licenses/`. Pixelify's `liga` and `dlig` features are stripped when the static instances are made (`scripts/fetch-fonts.sh`) because its "fi" ligature renders as a broken glyph; the font has no Reserved Font Name, so the modified files keep their name.
- **Retro details:** 2 px borders with bevel highlights, 4 px drop-shadow buttons that sink when pressed, Bayer-dithered gradient bands (generated tiles, `scripts/make-dither-tiles.py`), segmented stat bars and progress blocks, a 3x3 pixel spinner.
- **CRT post-process** on the splat viewer runs in TypeGPU after Kit's bloom: scanlines, an RGB mask, edge darkening and ordered-dither posterization, then Kit's `finish` pass with vignette and glow. Toggle in Settings; off when Reduce Motion is on, which also stops the foil shimmer, the spinner and the card flip.
- **Sounds:** 16 WAV files synthesized by `scripts/make-sounds.py` (square and triangle waves with simple envelopes), one reveal jingle per rarity. Haptics scale with rarity.
- **Thumbnails** for the demo collection are crops of the app's own splat renders, so the grid shows real product pixels.

## Demo collection
- 5 Gaussian splats from the DX.GL Multi-View Datasets (CC0 1.0), each trained by DX.GL on renders of a CC0 Poly Haven model: cash register, armchair, fire extinguisher, cordless drill, potted succulent. They are scans of 3D models rather than photographed real objects; that is the best CC0 splat source found with object-level captures. Cleaned, centered, scaled and converted to SPZ by `scripts/splats/convert.mjs`. Ratings are hand-written to the same schema and span Common to Legendary. Credits in `legal/credits.md` and `assets/splats/CREDITS.md`.
