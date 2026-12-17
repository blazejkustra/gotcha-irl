# Gotcha IRL

Walk a slow circle around a real object, and Gotcha IRL turns it into a 3D Gaussian-splat collectible. An AI then rates it like a trading card: name, rarity tier from Common to Mythic, stats and flavor text.

- iOS app: Expo SDK 59, React Native 0.89, Expo Router. Splats render with TypeGPU Kit on react-native-webgpu.
- `worker/`: a Cloudflare Worker that holds the API keys. It rates key frames with Claude and proxies the KIRI Engine video-to-splat API.
- `shared/`: request and response schemas used by both.
- Everything is stored on the phone (SQLite plus splat files). There are no accounts.

Design choices and their reasons are in [DECISIONS.md](DECISIONS.md). The milestone plan is in [PLAN.md](PLAN.md).

## Requirements

- A Mac with Xcode 27.1 and at least one iOS simulator runtime (iOS 26.4 or newer).
- Node.js 24 and npm 11.
- CocoaPods. If Homebrew installed it without linking, put it on `PATH` first:
  `export PATH=/opt/homebrew/opt/cocoapods/bin:$PATH`

All builds are local. The project does not use EAS.

Clone the project to a path without symlinks (not under `/tmp`, which macOS links to `/private/tmp`). Expo 59's module scanner leaves native modules out of the build when the project path goes through a symlink, and the app then stops with "Cannot find native module 'ExpoNetwork'".

## Run it in the simulator (demo mode)

```sh
npm install
npx expo prebuild --platform ios --clean
npx expo run:ios --device "iPhone 17 Pro Max"
```

`npm install` also applies the patches in `patches/` (the Metro, metro-runtime and worklets Bundle Mode patches that TypeGPU Kit needs). If your npm skipped the `postinstall` script, run `npx patch-package` once.

`expo run:ios` builds the Debug app, installs it, starts Metro and opens the app. Use any simulator name from `xcrun simctl list devices available`.

In the app, swipe through the three intro pages and tap **Explore the demo**. The 5 demo collectibles load from the app bundle and need no network. Open one to spin it: drag to orbit, pinch to zoom, drag with two fingers to pan, double tap to reset. In the simulator, hold Option to pinch and Option+Shift to pan with two fingers.

## Make a collectible in the simulator

The simulator has no camera, so import a video instead.

1. Start the rating Worker locally (it needs an Anthropic API key):

   ```sh
   cd worker
   npm install
   printf 'ANTHROPIC_API_KEY=%s\n' "your-key" > .dev.vars
   npm run dev
   ```

   It listens on `http://localhost:8788`, which is the app's default server in Debug builds. `.dev.vars` is gitignored.

2. Add the bundled test orbit video to the simulator's photo library:

   ```sh
   xcrun simctl addmedia booted dev/test-orbit.mp4
   ```

3. In the app tap **Scan an object**, allow the camera (the simulator then reports that it has no camera), tap **Import an orbit video** and pick the video.

Debug builds use a mock splat service, so no KIRI key is needed. It simulates the upload and a 3-minute build, then returns one of the bundled sample splats. Settings > Developer > **Fast mock processing** shortens the build to about 25 seconds. You can close or kill the app at any point; the scan resumes on the next launch.

When the splat is ready, the app asks for consent before anything is sent for rating. After you agree, it sends 4 key frames to the local Worker, which asks Claude for the rating, and then the pack-opening reveal plays.

To use the real KIRI Engine service in a Debug build, add `KIRI_API_KEY=...` to `worker/.dev.vars` and start Metro with `EXPO_PUBLIC_SPLAT_PROVIDER=kiri npx expo start`.

## Tests and checks

```sh
npm test               # app unit tests (rating parsing, storage, upload and resume logic, scan coverage)
npm run typecheck
npm run lint
cd worker && npm test  # Worker tests
```

## Release build

```sh
npx expo run:ios --configuration Release --device "iPhone 17 Pro Max"
```

Release builds bundle the JavaScript, drop `console` calls, leave out the mock splat service and the developer settings, and always use the real KIRI Engine provider. Set `EXPO_PUBLIC_API_URL` to your deployed Worker before building a release (see below); otherwise the app points at `http://localhost:8788`.

## Configuration

Copy `.env.example` to `.env` (gitignored):

| Variable | Used for |
| --- | --- |
| `APPLE_TEAM_ID` | Code signing for device and App Store builds. Not needed for the simulator. |
| `EXPO_PUBLIC_API_URL` | The Worker URL baked into the app. Defaults to `http://localhost:8788`. |
| `EXPO_PUBLIC_SPLAT_PROVIDER` | Set to `kiri` to use the real splat service in a Debug build. |

Expo reads `.env` when it evaluates `app.config.ts`. Run `npx expo prebuild --platform ios --clean` again after changing `APPLE_TEAM_ID`.

## Manual steps before shipping

These need your accounts, so they are not automated.

1. **Deploy the Worker to Cloudflare.**
   ```sh
   cd worker
   npx wrangler login
   npx wrangler deploy
   npx wrangler secret put ANTHROPIC_API_KEY
   npx wrangler secret put KIRI_API_KEY
   ```
   `wrangler deploy` prints the `*.workers.dev` URL. The rate limit bindings and the `SplatQuota` Durable Object in `wrangler.jsonc` are created on the first deploy.
2. **Get a KIRI Engine API key.** Create an account at https://www.kiriengine.app, open the developer API page, buy API credits and create a key. Store it only with `wrangler secret put KIRI_API_KEY`.
3. **Point the app at the Worker.** Set `EXPO_PUBLIC_API_URL=https://<your-worker>.workers.dev` in `.env`, then prebuild again.
4. **Signing.** Set `APPLE_TEAM_ID` in `.env`, run `npx expo prebuild --platform ios --clean`, open `ios/GotchaIRL.xcworkspace` in Xcode, select the GotchaIRL target and check that Signing uses automatic signing with your team. Register the bundle id `app.gotchairl.ios` if Xcode does not do it for you.
5. **App Store Connect record.** Create a new iOS app with the name "Gotcha IRL", bundle id `app.gotchairl.ios` and SKU of your choice. Copy the name, subtitle, description, keywords and promo text from `store/listing.md`, and the review notes from `store/review-notes.md`.
6. **Privacy and support URLs.** Publish `legal/privacy.md` and `legal/terms.md` on a public web page and enter the privacy policy URL and a support URL in App Store Connect. Fill in the App Privacy questionnaire to match the privacy policy and `PrivacyInfo.xcprivacy`: photos or videos and a device ID (the random install ID used for rate limiting), both collected for app functionality, not linked to the user, no tracking.
7. **Screenshots.** Capture the 6.9" set described in `store/screenshots.md` on an iPhone 17 Pro Max simulator from a Release build with the demo collection loaded.
8. **Age rating and export compliance.** Answer the age rating questionnaire. The app declares `ITSAppUsesNonExemptEncryption = false` (it uses only standard HTTPS).
9. **Archive and upload** from Xcode (Product > Archive, then Distribute App) when you decide to ship. Submitting for review is a separate decision.

## Project layout

| Path | What it holds |
| --- | --- |
| `src/app/` | Screens (Expo Router): onboarding, collection, item, scan, processing, reveal, settings, legal |
| `src/render/` | TypeGPU Kit splat scene, CRT post-process, gesture hosts |
| `src/pipeline/` | The scan job runner: key frames, upload, polling, download, rating, backoff and resume |
| `src/splat/` | `SplatProvider` interface, KIRI provider and the dev-only mock |
| `src/lib/` | SQLite storage, settings, files, API client, demo catalog |
| `src/ui/`, `src/theme/` | Retro UI components and the design tokens |
| `shared/` | Zod schemas shared with the Worker |
| `worker/` | Cloudflare Worker (see `worker/README.md`) |
| `plugins/` | Config plugin that turns off Metal API validation in the Xcode scheme |
| `patches/` | patch-package patches |
| `assets/` | Fonts, sounds, icon, splash, demo splats and thumbnails (see `assets/ASSETS.md`) |
| `legal/` | Privacy policy, terms and credits, also shown inside the app |
| `store/` | App Store listing text, review notes and the screenshot shot list |
| `scripts/` | Generators for the icon, sounds, textures, thumbnails, test video and demo splats |
