# Killer Escape

Killer Escape is a 4–8 player horror survival card game built with React, TypeScript, Vite, Tailwind CSS, and Firebase Realtime Database.

## Features

- 74-card base deck with `N - 1` Killer cards, dealt without Killers in the starting hands.
- Key-pair and Skeleton Key escapes, group objectives, traps, healing, and the V5.7 utility cards.
- Bot opponents for local play.
- Optional Firebase Realtime Database rooms. Multiplayer requires Firebase Anonymous Authentication and the database rules in this repository; game secrets are stored separately from public room state.
- Responsive table with vector/icon card rendering and an in-app feedback form.

## Setup

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local` and fill in the Firebase web app settings. Leave the values blank to play locally against bots.
4. Enable **Anonymous** sign-in in Firebase Authentication.
5. Deploy the database rules with `npx firebase-tools deploy --only database`.
6. Run `npm run dev`. Run `npm test` and `npm run build` to validate changes.

Do not replace the database rules with public read/write rules. The host's complete game state, including hidden cards, must remain readable only by the authenticated host.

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

1. In the repository's **Settings → Pages**, set the source to **GitHub Actions**.
2. Add repository Actions secrets for `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_DATABASE_URL`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, and `VITE_FIREBASE_APP_ID`. Add `VITE_FEEDBACK_WEBHOOK_URL` only if a feedback endpoint has been deployed.
3. Add `grayrosecreations.github.io` to the authorized domains in Firebase Authentication.
4. Push to `main` or run the **Deploy Killer Escape to GitHub Pages** workflow manually from the Actions tab.

Firebase web app settings and the feedback endpoint are included in the public client bundle at build time; protect the app with Firebase Authentication and database rules, not by treating these values as private credentials.
