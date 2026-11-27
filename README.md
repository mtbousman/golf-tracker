# Golf Tracker

A phone app for one golfer: take a photo of your scorecard after the round and get your scores, stats and handicap.

**Open it:** https://mtbousman.github.io/golf-tracker/ (after step 1 below)

## What it does

- **Add a round from a scorecard photo.** Claude reads scores, putts, fairway and green misses (arrows), first-putt distances, up and downs and penalties. You check everything on a review screen before it's saved. You can also enter a round by hand or keep score hole by hole.
- **Add a course from a scorecard photo**, with par, stroke index, yardages, course rating and slope for every tee.
- **Stats:** scoring, fairways and miss direction, greens and miss pattern, up and down, sand saves, scrambling, putting by first-putt distance, strokes gained, score trend.
- **Handicap:** an unofficial Handicap Index worked out the World Handicap System way, its history, course handicap at any rated course, and the official GHIN index typed in for comparison.
- **Works without signal** and installs on the home screen like an app.
- **Sample data** button to look around before your first round.

## Setup

### 1. Turn on the website (one time, about 1 minute)

1. In this repository, open **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **Deploy from a branch**.
3. Pick branch **main** and folder **/ (root)**, then **Save**.
4. After a minute or two the app is live at https://mtbousman.github.io/golf-tracker/

### 2. Put it on the phone

- **iPhone:** open the link in **Safari**, tap **Share**, then **Add to Home Screen**.
- **Android:** open the link in **Chrome**, tap **⋮**, then **Install app** (or **Add to Home screen**).

Open it from the home-screen icon from then on. Enter your name in **Settings** so the app can find your row on a scorecard.

### 3. Turn on photo reading (one time, about 15 minutes)

Photos are read by Claude through a small free server that you own. It keeps your API key private: the key is never in the app or in this repository.

**a. Get a Claude API key**

1. Go to https://platform.claude.com and sign up or sign in. This is separate from a claude.ai subscription.
2. Under **Billing**, add a payment method and a small amount of credit (a season of photos costs a dollar or two).
3. Set a **monthly spend limit** for peace of mind.
4. Under **API keys**, create a key and copy it. Keep it somewhere safe; you'll paste it in step b.

**b. Create the server on Cloudflare (free)**

1. Sign up at https://dash.cloudflare.com (the free plan is enough).
2. Go to **Workers & Pages → Create → Create Worker**. Name it `golf-reader` and click **Deploy**.
3. Click **Edit code**, delete what's there, paste the whole of [`worker/worker.js`](worker/worker.js) from this repository, and click **Deploy**.
4. Go to the worker's **Settings → Variables and Secrets** and add:

   | Name | Type | Value |
   |---|---|---|
   | `ANTHROPIC_API_KEY` | Secret | the key from step a |
   | `APP_KEY` | Secret | a long password you make up, e.g. three random words and a number |
   | `ALLOWED_ORIGIN` | Text | `https://mtbousman.github.io` |
   | `MODEL` | Text | optional: `claude-haiku-5-5` to make photos even cheaper |

5. Copy the worker's address, which looks like `https://golf-reader.<your-name>.workers.dev`.

**c. Connect the app**

1. In the app, open **Settings → Photo reading**.
2. Paste the worker address and type the `APP_KEY` password.
3. Tap **Test connection**. It should say "Connected. Photo reading is ready."

## Backups

Rounds are stored **on the phone only**. In **Settings → Backup**, tap **Download backup** every few weeks and keep the file in Files, iCloud Drive or Google Drive. On a new phone, install the app and use **Restore from a backup**.

## Costs

- Website (GitHub Pages) and server (Cloudflare Workers free plan): free.
- Photo reading: billed by the Claude API per photo, roughly 3¢ a photo on the default model (`claude-sonnet-5-5`) or a fraction of a cent on `claude-haiku-5-5`. See https://platform.claude.com/docs/en/about-claude/pricing for current prices.

## Privacy

- Scores and stats never leave the phone except in backups you download.
- Scorecard photos go to your Cloudflare server and on to the Claude API to be read. They aren't stored by the app.
- The server only accepts requests from this app's address and with your access code.

## Files

| File | What it is |
|---|---|
| `index.html` | the app |
| `platform.js` | storage on the phone, and the connection to the photo-reading server |
| `sw.js`, `manifest.webmanifest`, icons | offline support and home-screen install |
| `worker/worker.js` | the photo-reading server for Cloudflare |
