# Gotcha IRL

Walk a slow circle around a real object, and Gotcha IRL turns it into a 3D Gaussian-splat collectible. An AI then rates it like a trading card: name, rarity tier from Common to Mythic, stats and flavor text.

- iOS app: Expo SDK 59, React Native 0.89, Expo Router. Splats render with TypeGPU Kit on react-native-webgpu.
- `modules/capture/`: a local Expo module. ARKit world tracking (no LiDAR, no depth sensor) picks sharp, well-spread photos with their camera poses, and Vision masks out everything except the object.
- `server/`: a small reconstruction server you run on your own Mac. It trains the 3D splats on the Mac GPU with [Brush](https://github.com/ArthurBrussee/brush) and sends the model back over your Wi-Fi.
- `worker/`: a Cloudflare Worker that holds the Anthropic key and rates 4 key frames with Claude, only after the user agrees.
- `shared/`: request and response schemas used by the app and the Worker.

Scan photos and 3D models stay on the iPhone and your Mac. Only the 4 key frames for the AI rating leave your network. There are no accounts.

Design choices and their reasons are in [DECISIONS.md](DECISIONS.md). The milestone plan is in [PLAN.md](PLAN.md).

## Which iPhones

Any iPhone that runs iOS 17 or newer: iPhone XS, XR and every later model, Pro or not. Scanning needs only the normal camera and ARKit world tracking. iOS 17 is the floor because the app uses Vision's foreground instance masks (`VNGenerateForegroundInstanceMaskRequest`) to cut the object out of each photo, and that API arrived in iOS 17.

## Requirements

- A Mac with Apple silicon, Xcode 27.1 and at least one iOS simulator runtime.
- Node.js 24 and npm 11.
- ffmpeg (`brew install ffmpeg`), used by the reconstruction server.
- CocoaPods. If Homebrew installed it without linking, put it on `PATH` first:
  `export PATH=/opt/homebrew/opt/cocoapods/bin:$PATH`

All builds are local. The project does not use EAS.

Clone the project to a path without symlinks (not under `/tmp`, which macOS links to `/private/tmp`). Expo 59's module scanner leaves native modules out of the build when the project path goes through a symlink, and the app then stops with "Cannot find native module 'ExpoNetwork'".

## Start the reconstruction server on your Mac

```sh
npm install
npm run server
```

The first start downloads Brush v0.3.0 (Apache-2.0, checksum pinned in `server/install-brush.sh`) into `server/.tools/`. The server listens on port 8790, prints its addresses and announces itself on the local network as `_gotchairl._tcp`, so the app finds it without typing anything. Keep the window open while you scan. Scans it receives live in `server/data/` and are deleted once the phone has downloaded the model.

A scan of 100 to 150 photos trains in about two minutes on an M-series Mac.

## Run on your iPhone

1. Put your Apple team ID in `.env` (gitignored): `APPLE_TEAM_ID=XXXXXXXXXX`.
2. Connect the iPhone with a cable, unlock it and turn on Developer Mode (Settings > Privacy & Security > Developer Mode).
3. Build and install:

   ```sh
   npx expo prebuild --platform ios --clean
   npx expo run:ios --device
   ```

   Pick your iPhone from the list. The first time, open Settings > General > VPN & Device Management on the phone and trust your developer certificate.
4. Start the server on the Mac (`npm run server`) and keep the iPhone on the same Wi-Fi. Allow "Local Network" when the app asks.
5. In the app tap **Scan an object**, tap **Start scan** and walk one slow circle around the object, keeping it in the middle of the screen. The ring fills from the real camera positions. Tap **Done** after a full circle (at least 40 photos).

The processing screen then shows each step: finding the object (on the phone), picking key frames, sending the photos to your Mac, training, and the AI rating. You can close the app at any point and it picks up where it left off. If the Mac isn't found, Settings > 3D builds has **Find my Mac** and a field for its address (`192.168.1.20:8790`).

No Mac at hand? Settings > 3D builds > **Experimental: train on this iPhone** trains the model on the phone's GPU instead. It takes a few minutes with the app open (leaving the app pauses it and it continues later), the models are softer than the Mac's, and it has only been run on the simulator so far. See "On-device training" in DECISIONS.md.

For the AI rating, run the Worker too (next section) or point the app at a deployed Worker with `EXPO_PUBLIC_API_URL`.

## Run it in the simulator

```sh
npm install
npx expo prebuild --platform ios --clean
npx expo run:ios --device "iPhone 17 Pro Max"
```

`npm install` also applies the patches in `patches/` (the Metro, metro-runtime and worklets Bundle Mode patches that TypeGPU Kit needs). If your npm skipped the `postinstall` script, run `npx patch-package` once.

In the app, swipe through the three intro pages and tap **Explore the demo**. The 5 demo collectibles load from the app bundle and need no network. Open one to spin it: drag to orbit, pinch to zoom, drag with two fingers to pan, double tap to reset.

### A real scan in the simulator

The simulator has no ARKit camera, so Debug builds can replay recorded scans instead. The recordings are two Objectron clips (Google, C-UDA 1.0): iPhone video with the ARKit poses of every frame. They are downloaded for development only and never ship in the app.

1. Start the rating Worker locally (it needs an Anthropic API key):

   ```sh
   cd worker
   npm install
   printf 'ANTHROPIC_API_KEY=%s\n' "your-key" > .dev.vars
   npm run dev
   ```

   It listens on `http://localhost:8788`, the app's default server in Debug builds. `.dev.vars` is gitignored.
2. Start the reconstruction server: `npm run server`.
3. Download the recordings and push them into the simulator's copy of the app:

   ```sh
   scripts/datasets/fetch-sample-scans.sh
   scripts/push-sample-scans.sh booted .verification/datasets/bundles/shoe .verification/datasets/bundles/cup
   ```
4. In the app tap **Scan an object**. Under "Development: recorded scans", tap **shoe** or **cup**.

The scan runs through the same pipeline as a phone scan: Vision isolation, key frames, upload to the Mac, training, consent, the Claude rating and the reveal.

## Tests and checks

```sh
npm test               # app unit tests (resume state machine, uploads, coverage, storage, rating parsing)
npm run typecheck
npm run lint
cd worker && npm test  # Worker tests
```

`scripts/isolate-bundle.sh <bundle>` runs the same Swift isolation code as the phone on a recorded scan on the Mac, and `node server/send-bundle.mjs <bundle>` sends a bundle to a running server and saves the trained model next to it.

## Release build

```sh
npx expo run:ios --configuration Release --device "iPhone 17 Pro Max"
```

Release builds bundle the JavaScript, drop `console` calls and leave out the recorded-scan loader. Set `EXPO_PUBLIC_API_URL` to your deployed Worker before building a release (see below); otherwise the app points at `http://localhost:8788`.

## Configuration

Copy `.env.example` to `.env` (gitignored):

| Variable | Used for |
| --- | --- |
| `APPLE_TEAM_ID` | Code signing for device and App Store builds. Not needed for the simulator. |
| `EXPO_PUBLIC_API_URL` | The rating Worker URL baked into the app. Defaults to `http://localhost:8788`. |

Expo reads `.env` when it evaluates `app.config.ts`. Run `npx expo prebuild --platform ios --clean` again after changing `APPLE_TEAM_ID`.

The server reads `GOTCHA_SERVER_PORT` (default 8790), `GOTCHA_SERVER_DATA` (default `server/data`) and `GOTCHA_TRAIN_STEPS` (default 5000).

## Manual steps before shipping

These need your accounts, so they are not automated.

1. **Deploy the Worker to Cloudflare.**
   ```sh
   cd worker
   npx wrangler login
   npx wrangler deploy
   npx wrangler secret put ANTHROPIC_API_KEY
   ```
   `wrangler deploy` prints the `*.workers.dev` URL. The rate limit bindings in `wrangler.jsonc` are created on the first deploy.
2. **Point the app at the Worker.** Set `EXPO_PUBLIC_API_URL=https://<your-worker>.workers.dev` in `.env`, then prebuild again.
3. **Signing.** Set `APPLE_TEAM_ID` in `.env`, run `npx expo prebuild --platform ios --clean`, open `ios/GotchaIRL.xcworkspace` in Xcode, select the GotchaIRL target and check that Signing uses automatic signing with your team. Register the bundle id `app.gotchairl.ios` if Xcode does not do it for you.
4. **App Store Connect record.** Create a new iOS app with the name "Gotcha IRL", bundle id `app.gotchairl.ios` and SKU of your choice. Copy the name, subtitle, description, keywords and promo text from `store/listing.md`, and the review notes from `store/review-notes.md`.
5. **Privacy and support URLs.** Publish `legal/privacy.md` and `legal/terms.md` on a public web page and enter the privacy policy URL and a support URL in App Store Connect. Fill in the App Privacy questionnaire to match the privacy policy and `PrivacyInfo.xcprivacy`: photos (the 4 key frames) and a device ID (the random install ID used for rate limiting), both collected for app functionality, not linked to the user, no tracking.
6. **Screenshots.** Capture the 6.9" set described in `store/screenshots.md` on an iPhone 17 Pro Max simulator from a Release build with the demo collection loaded.
7. **Age rating and export compliance.** Answer the age rating questionnaire. The app declares `ITSAppUsesNonExemptEncryption = false` (it uses only standard HTTPS).
8. **Archive and upload** from Xcode (Product > Archive, then Distribute App) when you decide to ship. Submitting for review is a separate decision.

## Project layout

| Path | What it holds |
| --- | --- |
| `src/app/` | Screens (Expo Router): onboarding, collection, item, scan, processing, reveal, settings, legal |
| `src/render/` | TypeGPU Kit splat scene, CRT post-process, gesture hosts |
| `src/pipeline/` | The scan job runner: isolation, key frames, upload, training, rating, backoff and resume |
| `src/scan/` | Scan ring coverage and tips from ARKit poses |
| `src/train/` | The experimental on-device trainer: WGSL kernels, training loop, SPZ writer |
| `src/lib/` | SQLite storage, settings, files, rating API client, Mac server client, demo catalog |
| `src/ui/`, `src/theme/` | Retro UI components and the design tokens |
| `modules/capture/` | Local Expo module: ARKit capture, keyframe selection, Vision isolation, training image packing, Bonjour discovery |
| `server/` | The Mac reconstruction server (Node, no dependencies) and its Brush installer |
| `shared/` | Zod schemas shared with the Worker |
| `worker/` | Cloudflare Worker (see `worker/README.md`) |
| `plugins/` | Config plugin that turns off Metal API validation in the Xcode scheme |
| `patches/` | patch-package patches |
| `assets/` | Fonts, sounds, icon, splash, demo splats and thumbnails (see `assets/ASSETS.md`) |
| `legal/` | Privacy policy, terms and credits, also shown inside the app |
| `store/` | App Store listing text, review notes and the screenshot shot list |
| `scripts/` | Generators for the icon, sounds, textures, thumbnails and demo splats; dev-only dataset tools |
| `dev/` | Dev-only tools: the Mac isolation CLI and the old test orbit video |
