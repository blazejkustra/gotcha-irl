# Screenshot shot list: 6.9-inch iPhone

App Store Connect needs 6.9-inch iPhone screenshots: **1320 x 2868 px, portrait** (iPhone 16 Pro Max and iPhone 17 Pro Max class). Smaller iPhone sizes are scaled from these. Upload them in the order below.

Every screenshot must come from the real app. Capture them from a release build on the simulator with `xcrun simctl io <udid> screenshot`, never from mockups or HTML recreations. If you add captions as a band above the screen, the final image must still be exactly 1320 x 2868 px.

## Simulator setup

Use a fresh iPhone 17 Pro Max simulator on iOS 27.0 (the installed iOS 27.1 runtime only runs the "iPhone Duo" device type, see `DECISIONS.md`).

```sh
UDID=$(xcrun simctl create "Shots 6.9" "iPhone 17 Pro Max" com.apple.CoreSimulator.SimRuntime.iOS-27-0)
xcrun simctl boot "$UDID"
open -a Simulator
xcrun simctl status_bar "$UDID" override --time 9:41 --dataNetwork wifi --wifiBars 3 --cellularBars 4 --batteryState charged --batteryLevel 100
xcrun simctl install "$UDID" path/to/Release-iphonesimulator/GotchaIRL.app
xcrun simctl launch "$UDID" app.gotchairl.ios
```

Capture and check the size:

```sh
xcrun simctl io "$UDID" screenshot --type=png shots/01-collection.png
sips -g pixelWidth -g pixelHeight shots/01-collection.png   # expect 1320 x 2868
```

To get back to a first-launch state (onboarding, no consent given yet), uninstall and reinstall the app, or run `xcrun simctl erase "$UDID"` while it is shut down.

Shots 4 and 5 need a video in the simulator's photo library and a release build pointed at the deployed server (Worker with the Anthropic and KIRI Engine keys set). Add any 20 to 40 second orbit video, for example one filmed on an iPhone:

```sh
xcrun simctl addmedia "$UDID" path/to/orbit-video.mp4
```

## 1. The collection

- **Screen:** collection grid.
- **State:** demo collection loaded, all 5 sample collectibles visible, sorted by rarity so the highest tier sits first.
- **Caption:** Turn real objects into collectibles
- **Reproduce:** fresh install, tap "Explore the demo" in onboarding, open the collection and sort by rarity.

## 2. A Legendary find in 3D

- **Screen:** detail view of the demo collectible rated Legendary.
- **State:** 3D model turned to a three-quarter view so its depth shows, rarity tier and name visible.
- **Caption:** Spin and zoom every find in 3D
- **Reproduce:** with the demo collection loaded, tap the Legendary card, then drag the model about 45 degrees before capturing.

## 3. The rarity reveal

- **Screen:** reveal animation.
- **State:** card caught mid-flip, with the rarity color and foil visible on the edge.
- **Caption:** Six tiers from Common to Mythic
- **Reproduce:** import a video (shot 4 setup) and let it finish, then capture during the flip. If the timing is hard to hit, record the screen with `xcrun simctl io "$UDID" recordVideo --codec=h264 reveal.mp4` and export the best frame at full resolution with `ffmpeg -ss <seconds> -i reveal.mp4 -frames:v 1 shots/03-reveal.png`.

## 4. Your say before anything is rated

- **Screen:** AI consent sheet.
- **State:** sheet fully open over the app, both the agree and decline buttons visible.
- **Caption:** AI rating only with your OK
- **Reproduce:** fresh install, tap "Start scanning" on the last onboarding page, tap "Import an orbit video" and pick the video added with `simctl addmedia`. The sheet appears before the first rating.

## 5. Building the 3D model

- **Screen:** processing screen.
- **State:** job in progress with the progress indicator partly filled.
- **Caption:** Your 3D model builds in the cloud
- **Reproduce:** after agreeing in shot 4 (or declining), the processing screen stays up for several minutes while KIRI Engine works, which leaves plenty of time to capture.

## 6. Scanning around an object

- **Screen:** scan screen while recording.
- **State:** live camera on a real object, orbit ring about half filled, a scanning tip on screen.
- **Caption:** Walk around it to scan
- **Reproduce:** the simulator has no camera feed or motion sensors, so this shot needs a physical iPhone 16 Pro Max or 17 Pro Max (both capture at 1320 x 2868). Start a scan, walk half way around a well-lit object and press the side button and volume up together. Drop this shot if no 6.9-inch device is available.

## 7. Stats on the card

- **Screen:** detail view, scrolled to the card details.
- **State:** a demo collectible with its flavor text and the four stats (age, craft, condition, uniqueness) in view. Pick a different tier than shot 2, for example Epic or Rare.
- **Caption:** Age, craft, condition, uniqueness
- **Reproduce:** with the demo collection loaded, open the card and scroll down to the stats.

## 8. Try it with no camera

- **Screen:** onboarding.
- **State:** the onboarding screen that shows the "Explore the demo" button.
- **Caption:** Five sample finds, ready to explore
- **Reproduce:** fresh install, launch the app and step through onboarding to the screen with "Explore the demo".

## Before uploading

- Check every file is 1320 x 2868 px with `sips`.
- Status bar shows 9:41, full battery and full signal.
- No debug overlays, development menus or mock-provider labels in any shot.
- Captions use plain sentence case and stay short.
