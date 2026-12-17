# Notes for App Review

Paste the text below into the "Notes" field under App Review Information in App Store Connect.

```
Thank you for reviewing Gotcha IRL.

What the app does:
You walk around a real object with your iPhone and film a 20 to 40 second orbit video, or import one from the photo library. A cloud service turns the video into a 3D Gaussian-splat model that is saved on the device. With the user's consent, an AI then rates how rare the object is, like a trading card: a name, a rarity tier (Common, Uncommon, Rare, Epic, Legendary, Mythic), flavor text and stats. The rating is for entertainment only.

No login:
There are no accounts and no sign-in. There are no in-app purchases, ads, analytics or tracking.

Demo mode (no camera or network needed):
- On first launch, the onboarding has an "Explore the demo" button. It loads 5 sample collectibles with 3D models and ratings.
- The same demo collection can be loaded later from Settings > "Demo collection".
- The demo collection works fully offline: browse the cards, open a detail view and spin or zoom the 3D model.

Testing the scan flow without walking around an object:
- Tap "Scan an object", then "Import an orbit video" (it works with or without camera access).
- Pick any 20 to 40 second video from the photo library. A slow, steady walk around one object gives the best 3D result.
- The video is uploaded to our server, which forwards it to KIRI Engine to build the 3D model. Processing can take a few minutes. You can leave the app; it picks up the job when you return.
- To keep the service fair, each install can start 3 new 3D models per hour. After that, our server turns new 3D requests away until the hour has passed.

AI rating consent:
- Before the first rating, the app shows a consent sheet. Nothing is sent for rating before the user agrees.
- What is sent: 3 to 4 still frames from the video (JPEG, at most 768 px on the long edge).
- To whom: our server (a Cloudflare Worker) passes them to Anthropic's Claude API, which writes the rating. Our server keeps no copy of the frames and does not log them.
- If the user declines, the collectible is still saved with its 3D model, without a rating.
- Consent can be revoked at any time in Settings. After that, no more rating requests are sent.

People are never rated:
The app rates objects only. If the main subject of the frames is a person, the app does not rate or save it.

Privacy:
- Each request to our server carries a random install ID, used only for rate limiting and abuse prevention. It has no link to the user's identity.
- The privacy manifest declares no tracking and no tracking domains. Collected data: Photos or Videos and Device ID (the random install ID), both not linked to the user, not used for tracking, purpose App Functionality. Required-reason APIs: UserDefaults (CA92.1), file timestamps (C617.1, 0A2A.1, 3B52.1), system boot time (35F9.1), disk space (E174.1, 85F4.1).
- The app does not use the microphone (videos are recorded muted) or location.
- The privacy policy, terms of use and credits are also available inside the app.

Permission strings:
- Camera: "Gotcha IRL uses the camera to film a short video while you walk around an object, so it can be turned into a 3D collectible."
- Photo library: "Gotcha IRL opens your photo library only when you choose an orbit video to import as a new collectible."
- Motion: "Gotcha IRL reads your phone’s motion while scanning to show how far around the object you have walked."

Contact:
Please use the contact details in the App Review Information section of this submission.
```

## Manual steps for the developer

- Fill in the App Review contact (name, phone, email) in App Store Connect. Keep it out of this repo.
- Leave "Sign-in required" unchecked: the app has no accounts.
- Before submitting, make sure the release build points at the deployed production server with both the Anthropic and KIRI Engine keys set, so the reviewer can complete a real import and rating.
