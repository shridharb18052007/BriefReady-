# BriefReady Browser Extension (Owner: Shourya)

A lightweight Manifest V3 Chrome/Edge extension that captures **only** the text you highlight on a chat or email page and sends it to a BriefReady project (`POST /api/v1/projects/{project_id}/sources/` with `source_type: "extension"`).

## How to Load Locally

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this `extension/` folder.
4. Highlight any client message on a web page, right-click → **Send to BriefReady**, and click **Send to Project** in the popup.
