# MailPulse Final (V4)

A minimal Chrome extension and Node.js HTTP backend for disclosed email image-load receipts with consenting recipients. No Gmail permissions, OAuth, email content or recipient addresses are collected. No promotional branding is inserted into messages, but a visible tracking disclosure is required. Labels and access tokens are stored locally in Chrome. The server stores random receipt IDs, private access tokens, timestamps and request counts for seven days; infrastructure providers may separately log requests.

## Run locally (Node.js 20+)

1. Stop the previous MailPulse server (Ctrl+C). Open this folder in VS Code.
2. In the terminal, `cd server` then `npm start`. There are no dependencies to install.
3. Open `chrome://extensions`, disable older MailPulse versions, enable Developer mode and Load unpacked using the new `extension` folder.
4. Open the extension, leave `http://127.0.0.1:5000` as the URL, and click Connect. Allow access to the backend only. The setup key is blank for default localhost use.
5. Use a consenting test recipient. Type a local label, check the agreement box, and click Create draft. Copy disclosed image and paste into a rich-text Gmail compose window, preserving the disclosure. Refresh: draft requests may increment, but the receipt will remain Draft.
6. After actually sending, reopen the extension and click Mark sent. It will show one tick until a subsequent image request reaches the backend. Click Refresh to update the status. Two ticks mean only a later image fetch, not a verified recipient open. Do not use this signal as evidence of someone reading or ignoring your mail.

Localhost cannot be accessed by remote email clients. Local image requests can demonstrate the state machine, not prove email compatibility. `npm test` in server runs the automated backend test, including draft requests, authorization, restart persistence and deletion.

## Optional public HTTPS deployment for consenting-account tests

Create a private GitHub repository and push this folder (check `.gitignore` and never commit receipt data or keys). On a Node web host such as Render create a web service with root directory `server`, build command `npm install` (no external dependencies), and start command `npm start`. Set HOST to `0.0.0.0`. Generate a random setup key on your own machine using `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and set MAILPULSE_KEY to the output in the host's secret environment settings. Do not share the key. The server refuses to start on a public bind without a key of at least 24 characters. The host supplies PORT; do not hardcode it. Use a persistent disk if records must survive restarts and set DATA_FILE to an events.json path on that disk; ephemeral hosts can lose records. Use the host's HTTPS URL in the extension, paste the setup key into the popup when creating a receipt (not saved by the extension), and click Connect. Create new drafts for the public server; old localhost receipts cannot be transferred to it.

The remote image must remain a remote URL in the sent message. Gmail may rewrite, embed, prefetch, block or cache it. After marking sent, sender views, automated scanners and proxies may still generate later requests. Conversely, real recipient opens may never generate a later request. A manual Mark sent action does not verify delivery and may miss requests occurring before that action. There is no reliable general fix without recipient cooperation. This is a small controlled-use prototype, not a production-grade monitoring service. Browser clipboard/Gmail behavior and public hosting have not been tested here. No automatic compose injection or background polling is included.
