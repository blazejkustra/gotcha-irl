# Notes for App Review

Paste the text below into the "Notes" field under App Review Information in App Store Connect.

```
Thank you for reviewing Gotcha IRL.

What the app does:
You walk one slow circle around a real object with your iPhone. The app takes photos with ARKit world tracking (any iPhone with iOS 17, no LiDAR needed) and cuts the object out of each photo on the device with Vision. The photos then go over the local Wi-Fi to the user's own Mac, which runs our free, open-source Gotcha IRL server and turns them into a 3D Gaussian-splat model. The model comes back to the iPhone and is saved there. With the user's consent, an AI then rates how rare the object is, like a trading card: a name, a rarity tier (Common, Uncommon, Rare, Epic, Legendary, Mythic), flavor text and stats. The rating is for entertainment only.

No login:
There are no accounts and no sign-in. There are no in-app purchases, ads, analytics or tracking.

Demo mode (no camera, Mac or network needed):
- On first launch, the onboarding has an "Explore the demo" button. It loads 5 sample collectibles with 3D models and ratings.
- The same demo collection can be loaded later from Settings > "Demo collection".
- The demo collection works fully offline: browse the cards, open a detail view and spin or zoom the 3D model.

Testing the scan flow:
- Tap "Scan an object", allow the camera, tap "Start scan" and walk one slow circle around an object. The ring fills from the phone's real position. Tap "Done" after at least 40 photos.
- The processing screen first finds the object on the phone. It then looks for the Gotcha IRL server on the local network (the app asks for Local Network access for this). Without a Mac running the server, the scan waits on "Looking for your Mac" and retries; the scan stays saved and the rest of the app keeps working.
- With the server running on a Mac on the same Wi-Fi, training takes about two minutes, then the consent sheet and the rating follow.

AI rating consent:
- Before the first rating, the app shows a consent sheet. Nothing is sent for rating before the user agrees.
- What is sent: 4 still frames of the scan (JPEG, at most 768 px on the long edge).
- To whom: our server (a Cloudflare Worker) passes them to Anthropic's Claude API, which writes the rating. Our server keeps no copy of the frames and does not log them.
- If the user declines, the collectible is still saved with its 3D model, without a rating.
- Consent can be revoked at any time in Settings. After that, no more rating requests are sent.

People are never rated:
The app rates objects only. If the main subject of the frames is a person, the app does not rate or save it.

Privacy:
- Scan photos and 3D models never leave the user's iPhone and Mac. Only the 4 rating frames reach our server, and only after consent.
- Each rating request carries a random install ID, used only for rate limiting and abuse prevention. It has no link to the user's identity.
- The privacy manifest declares no tracking and no tracking domains. Collected data: Photos or Videos (the 4 rating frames) and Device ID (the random install ID), both not linked to the user, not used for tracking, purpose App Functionality. Required-reason APIs: UserDefaults (CA92.1), file timestamps (C617.1, 0A2A.1, 3B52.1), system boot time (35F9.1), disk space (E174.1, 85F4.1).
- The app does not use the microphone, the photo library or location.
- The privacy policy, terms of use and credits are also available inside the app.

Permission strings:
- Camera: "Gotcha IRL uses the camera while you walk around an object, so it can turn the object into a 3D collectible."
- Local Network: "Gotcha IRL looks for your Mac on this Wi-Fi so it can build your 3D collectibles there instead of in the cloud."

Contact:
Please use the contact details in the App Review Information section of this submission.
```

## Manual steps for the developer

- Fill in the App Review contact (name, phone, email) in App Store Connect. Keep it out of this repo.
- Leave "Sign-in required" unchecked: the app has no accounts.
- Before submitting, make sure the release build points at the deployed rating Worker with the Anthropic key set.
- Reviewers cannot build a 3D model without a Mac running the server. Expect questions under guideline 2.1 (app completeness); a screen recording of a full scan on a real iPhone and Mac, attached to the review notes, helps.
