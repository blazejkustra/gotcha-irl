# Gotcha IRL: build plan

Walk around a real object, turn it into a 3D Gaussian-splat collectible, and get an AI rarity rating like a trading card.

## Milestones

### a) Scaffold and splat rendering
- Expo SDK 59 (RN 0.89), Expo Router, TypeScript, ESLint, Jest.
- TypeGPU Kit splats on react-native-webgpu, hosted with `useScene` (worklets Bundle Mode, Metro patches via patch-package).
- Config plugin that turns off Metal API validation in the generated scheme.
- Evidence: a bundled splat rendering on a fresh iPhone 17 Pro Max simulator (iOS 27.1).

### b) Collection, storage, demo mode
- SQLite (expo-sqlite) for items, jobs and settings; splat files in the documents directory.
- Five bundled demo splats with pre-written ratings, seeded on first launch or from Settings.
- Card grid with sort and filter (rarity, date), detail view with orbit, zoom and pan, rename, delete, share as image.

### c) Camera capture
- Onboarding (3 screens), camera permission asked in context.
- Scan screen: live camera, orbit ring driven by device heading, live tips, 20 to 40 s recording.
- Import an orbit video from the photo library.

### d) Splat service
- `SplatProvider` interface; KIRI Engine 3DGS provider proxied through our Worker (key stays server-side).
- Dev-only `MockSplatProvider` (in-process, multi-minute simulated processing, excluded from release).
- Job state persisted in SQLite; polling resumes after relaunch and on foreground.

### e) Rating backend and consent
- Cloudflare Worker calling Claude vision with a rubric, zod validation on both sides, retry once then fallback.
- Abuse protection: payload limits, per-install id, rate limits.
- Consent sheet before the first rating, revocable in Settings.

### f) Visual polish, sound, haptics
- Theme tokens, pixel and mono fonts, dithered gradients, bevelled buttons, chunky borders.
- CRT scanlines and bloom on the splat viewer (TypeGPU post pass), foil shimmer per rarity.
- Synthesized 8-bit sounds and haptics; Dynamic Type, VoiceOver labels, Reduce Motion.

### g) App Store assets, legal, README
- Icon, splash, PrivacyInfo.xcprivacy, usage strings, legal pages, store copy, review notes, screenshot shot list.
- README with exact manual steps; fresh-clone test.

## Verification per milestone
`npm run typecheck`, `npm run lint`, `npm test`, iOS build, launch on simulator, screenshot in `.verification/`.
