# Privacy Policy

**Effective date:** 2026-12-17

This policy explains what Gotcha IRL does with your data. Gotcha IRL is made by the developer of Gotcha IRL ("we", "us").

The short version:

- You don't need an account. We never ask for your name, email address or phone number.
- There are no ads, no analytics and no tracking.
- Your collection is stored on your iPhone and works offline.
- Your scan photos and 3D models stay on your iPhone and your own Mac. They never go to us or to any 3D service.
- Only if you agree, 4 still frames of each new collectible go to an AI service for the rarity rating.

## What the app stores on your device

Everything below stays on your iPhone. We have no copy of it.

- **3D files:** each collectible's 3D model (a Gaussian splat file), saved in the app's documents folder.
- **Collectible details:** name, rarity tier, flavor text, stats and the date you added it, saved in a local database inside the app.
- **Work in progress:** while a new collectible is being made, the app keeps the scan on your iPhone (the photos, the camera positions ARKit measured for each photo, the masks that cut out the object, and the still frames picked from the photos), so it can pick up where it left off if you close the app. The scan photos are deleted once the 3D model is ready.
- **Settings:** your choices, such as sound, haptics, whether you agreed to AI rating, and the address of your Mac.
- **Install ID:** a random identifier created the first time you open the app. It says nothing about who you are. See below for how it is used.
- **Demo collection:** the 5 sample collectibles that come with the app.

## What leaves your device, when and to whom

Nothing is sent when you browse your collection, look at the demo items or change settings.

### Building the 3D model (your own Mac)

**When:** each time you finish a scan, unless you turned on "Experimental: train on this iPhone" in Settings. With that on, the model is built on the iPhone and the scan goes nowhere.

**What and to whom:** the app sends the scan (the photos, their camera positions, the masks and a rough point cloud) over your local Wi-Fi to the Gotcha IRL server you run on your own Mac. Your Mac builds the 3D model and the app downloads it back. The Mac deletes the scan once the iPhone has the model. This traffic stays on your local network and never reaches us or anyone else. The app finds your Mac with Bonjour, which is why it asks for Local Network access.

### The AI rarity rating (Anthropic)

**When:** only after you agree in the app (see "AI consent" below). Nothing is sent for rating before you agree.

**What and to whom:** the app sends 4 still frames picked from your scan photos (JPEG images, at most 768 pixels on the long edge) to our server, which runs on Cloudflare Workers and sends them to Anthropic (the Claude API) to write the rating. Our server keeps no copy of the frames and does not log them. Anthropic processes the images under its own commercial terms and privacy policy:

- https://www.anthropic.com
- https://www.anthropic.com/legal/privacy
- https://www.anthropic.com/legal/commercial-terms

### Install ID and IP address (our server and Cloudflare)

Each rating request to our server includes your install ID. We use it only for rate limiting and abuse prevention, to cap how many ratings one install can request per minute. Our server stores nothing next to it, and we never link the install ID to your identity.

Cloudflare hosts our server, so like any website it receives your device's IP address as part of each web request. Our server uses the IP address only for rate limiting. Our server's logs hold only status codes, request IDs and AI token counts. They never contain your photos, your frames or your ratings. Cloudflare's privacy policy:

- https://www.cloudflare.com/privacypolicy/

## AI consent and how to revoke it

Before your first rating, the app shows a consent sheet that explains which still frames are sent, to whom and why.

- **If you agree,** the app sends the still frames of each new collectible for rating, as described above.
- **If you decline,** nothing is sent for rating. Your collectible is still saved with its 3D model, just without a rating.
- **To change your mind,** open Settings in the app and turn AI rating off. From that moment the app stops sending rating requests. You can turn it back on the same way.

**Objects only:** if the main subject of the frames is a person, the app does not rate or save it.

## Permissions

The app asks for these iPhone permissions only when it needs them:

- **Camera:** to take the scan photos and track the iPhone's position with ARKit while you walk around an object.
- **Local Network:** to find your Mac and send it the scan.

The app does not use the microphone, the photo library or your location. You can change these permissions any time in the iPhone Settings app.

## Children

Gotcha IRL is meant for a general audience and does not target children under 13. We do not knowingly collect personal information from children.

## Your choices and deletion

- **Delete a collectible:** deleting it in the app removes its 3D file and details from your iPhone.
- **Delete everything:** deleting the app removes everything it stored on your iPhone, including your collection, settings and install ID.
- **Stop AI rating:** turn AI rating off in Settings. Future rating requests stop.
- **Use it offline:** your collection and the demo collection work without a network connection. Making a new collectible needs your Mac on the same Wi-Fi (or the experimental on-iPhone training), and the AI rating needs the internet.
- **Delete scans on your Mac:** the server deletes each scan after the iPhone downloads its model. Deleting the server's `data` folder removes anything left over.

Copies held by Anthropic are handled under its own policies, linked above.

## Changes to this policy

If we change this policy, we will update it in the app and change the effective date at the top.

## Contact

Contact us through the support link on the app's App Store page.
