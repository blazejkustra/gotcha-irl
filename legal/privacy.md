# Privacy Policy

**Effective date:** 2026-12-17

This policy explains what Gotcha IRL does with your data. Gotcha IRL is made by the developer of Gotcha IRL ("we", "us").

The short version:

- You don't need an account. We never ask for your name, email address or phone number.
- There are no ads, no analytics and no tracking.
- Your collection is stored on your iPhone and works offline.
- Data leaves your iPhone only when you make a new collectible: the video goes to a 3D service, and, only if you agree, a few still frames go to an AI service for the rarity rating.

## What the app stores on your device

Everything below stays on your iPhone. We have no copy of it.

- **3D files:** each collectible's 3D model (a Gaussian splat file), saved in the app's documents folder.
- **Collectible details:** name, rarity tier, flavor text, stats and the date you added it, saved in a local database inside the app.
- **Work in progress:** while a new collectible is being made, the app keeps details of that job on your iPhone, including the video and the still frames taken from it, so it can pick up where it left off if you close the app.
- **Settings:** your choices, such as sound, haptics and whether you agreed to AI rating.
- **Install ID:** a random identifier created the first time you open the app. It says nothing about who you are. See below for how it is used.
- **Demo collection:** the 5 sample collectibles that come with the app.

## What leaves your device, when and to whom

Gotcha IRL talks to one server that we operate. It runs on Cloudflare Workers and passes your requests on to two services. Nothing is sent when you browse your collection, look at the demo items or change settings.

### Creating the 3D model (KIRI Engine)

**When:** only when you film a scan or import a video to make a new collectible.

**What and to whom:** the app uploads the orbit video to our server, which forwards it to KIRI Engine (KIRI Innovations) to build the 3D Gaussian splat. When it is ready, the app downloads the finished 3D file from a download link provided by KIRI Engine and keeps it on your iPhone.

Our server passes the video straight through and does not store it. KIRI Engine processes and stores the video and the 3D model under its own terms and privacy policy:

- https://www.kiriengine.app
- https://www.kiriengine.app/privacy-policy

### The AI rarity rating (Anthropic)

**When:** only after you agree in the app (see "AI consent" below). Nothing is sent for rating before you agree.

**What and to whom:** the app sends 3 to 4 still frames taken from your video (JPEG images, at most 768 pixels on the long edge) to our server, which sends them to Anthropic (the Claude API) to write the rating. Our server keeps no copy of the frames and does not log them. Anthropic processes the images under its own commercial terms and privacy policy:

- https://www.anthropic.com
- https://www.anthropic.com/legal/privacy
- https://www.anthropic.com/legal/commercial-terms

### Install ID and IP address (our server and Cloudflare)

Each request to our server includes your install ID. We use it only for rate limiting and abuse prevention, for example to cap how many 3D models one install can request per hour. For that hourly cap, our server keeps the times of your recent 3D requests next to your install ID. We never link the install ID to your identity.

Cloudflare hosts our server, so like any website it receives your device's IP address as part of each web request. Our server uses the IP address only for rate limiting. Our server's logs hold only status codes, request IDs and AI token counts. They never contain your video, your frames or your ratings. Cloudflare's privacy policy:

- https://www.cloudflare.com/privacypolicy/

## AI consent and how to revoke it

Before your first rating, the app shows a consent sheet that explains which still frames are sent, to whom and why.

- **If you agree,** the app sends the still frames of each new collectible for rating, as described above.
- **If you decline,** nothing is sent for rating. Your collectible is still saved with its 3D model, just without a rating.
- **To change your mind,** open Settings in the app and turn AI rating off. From that moment the app stops sending rating requests. You can turn it back on the same way.

**Objects only:** if the main subject of the frames is a person, the app does not rate or save it.

## Permissions

The app asks for these iPhone permissions only when it needs them:

- **Camera:** to film the orbit video while you walk around an object.
- **Photo library:** only when you choose a video to import. The app reads only the video you pick.
- **Motion:** to show how far around the object you have walked while scanning.

The app does not use the microphone (videos are recorded without sound) and does not use your location. You can change these permissions any time in the iPhone Settings app.

## Children

Gotcha IRL is meant for a general audience and does not target children under 13. We do not knowingly collect personal information from children.

## Your choices and deletion

- **Delete a collectible:** deleting it in the app removes its 3D file and details from your iPhone.
- **Delete everything:** deleting the app removes everything it stored on your iPhone, including your collection, settings and install ID.
- **Stop AI rating:** turn AI rating off in Settings. Future rating requests stop.
- **Use it offline:** your collection and the demo collection work without a network connection. Only making a new collectible needs one.

Copies held by KIRI Engine or Anthropic are handled under their own policies, linked above.

## Changes to this policy

If we change this policy, we will update it in the app and change the effective date at the top.

## Contact

Contact us through the support link on the app's App Store page.
