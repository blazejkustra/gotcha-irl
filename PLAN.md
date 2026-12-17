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

### c) ARKit capture and isolation
- Onboarding (3 screens), camera permission asked in context.
- Local Expo module (`modules/capture`): ARKit world tracking on any iPhone with iOS 17, no LiDAR. Keyframes with intrinsics and poses, raw feature points, orbit ring and tips driven by real poses.
- On-device isolation: orbit centre from the poses, point cloud crop, Vision foreground masks.

### d) 3D reconstruction on the user's Mac
- `server/`: Node server on the LAN, found with Bonjour, trains splats with Brush on the Mac GPU and returns an SPZ.
- Job state persisted in SQLite; uploads skip files the Mac already has; training resumes from the last checkpoint after a restart of either side.
- Dev-only recorded scans (Objectron) to run the full pipeline in the simulator.
- Experimental on-device trainer behind a Settings toggle: WebGPU 3DGS with L1 + SSIM, densify and prune, checkpoints, SPZ out (see DECISIONS.md).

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
