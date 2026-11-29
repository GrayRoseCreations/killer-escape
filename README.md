# Killer Escape

Killer Escape is a React, TypeScript, Vite, Tailwind CSS, and Firebase Realtime Database web application.

## Game features

Killer Escape includes the approved 71-card safe roster, three Trap hazards, and one Killer per starting player. That is 74 + N cards total for N players (4-8), with 3 safe cards dealt to each player before all hazards are added to the draw deck. Hands never begin with a Killer or Trap. The game also includes the V5.7 engine and bot AI, offline bot matches, and Firebase Realtime Database rooms.

The table renders a player-count polygon with objective trackers, public pile counts, private hand views, and card inspection. Multiplayer keeps the full game state host-only and sends each player only their own hand and private inspection data.

## Setup

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local` and add the Firebase web app settings. Keep `.env.local` out of version control.
4. Enable Anonymous sign-in in Firebase Authentication.
5. Deploy the database rules with `npx firebase-tools deploy --only database`.
6. Run `npm run dev`. Run `npm test` and `npm run build` to validate changes.

Do not replace the database rules with public read/write rules. Host state is readable only by the authenticated host.

## Feedback webhook

Set `VITE_FEEDBACK_WEBHOOK_URL` to a deployed Google Apps Script web app URL. For a Google Sheet-backed endpoint, use this script and deploy it to accept requests from anyone:

```javascript
function doPost(e) {
  const data = JSON.parse(e.postData.contents);
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  sheet.appendRow([
    data.timestamp,
    data.type,
    data.pageView,
    data.roomCode,
    data.playerName,
    data.summary,
    data.details,
    data.appVersion
  ]);
  return ContentService.createTextOutput(JSON.stringify({ status: 'success' }))
    .setMimeType(ContentService.MimeType.JSON);
}
```

Apps Script's no-CORS response is opaque to browsers; the form reports that the request was sent but cannot confirm the row was recorded.

## GitHub Pages deployment

The GitHub Actions workflow deploys the site to `https://grayrosecreations.github.io/killer-escape/` on pushes to `main`.

1. In the repository's Settings > Pages, set the source to GitHub Actions.
2. Add repository Actions secrets for `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_DATABASE_URL`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, and `VITE_FIREBASE_APP_ID`. Add `VITE_FEEDBACK_WEBHOOK_URL` only if a feedback endpoint has been deployed.
3. Add `grayrosecreations.github.io` to the authorized domains in Firebase Authentication.
4. Push to `main` or run the Deploy Killer Escape to GitHub Pages workflow manually from the Actions tab.

Firebase web app settings and the feedback endpoint are included in the public client bundle at build time; protect the app with Firebase Authentication and database rules, not by treating these values as private credentials.
