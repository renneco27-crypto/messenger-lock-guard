# Messenger Lock & Intruder Guard

A Chrome Manifest V3 extension that locks Facebook Messenger behind your lockscreen password and lets you see who opens your Messenger website with timestamped access logs and optional webcam snapshots.

## Features

- **Zero-Flash Messenger Lockscreen**: Runs at `document_start` on `messenger.com`, `www.messenger.com`, `www.facebook.com/messages/*`, and `m.facebook.com/messages/*` — hides chats before they render and blocks SPA navigation into `/messages`.
- **Anti-Tamper Shadow DOM Overlay**: Re-injects the lockscreen immediately if someone tries to remove it via DevTools while locked.
- **PBKDF2-SHA256 Password Protection**: Your lockscreen password is salted and hashed locally (100,000 iterations) using the Web Crypto API — never stored in plaintext. Includes a 30-second cooldown after 5 wrong attempts.
- **See Who Opens Messenger (Access Log + Optional Webcam Snapshots)**:
  - Logs every Messenger open, failed password attempt, unlock, and lock event with exact timestamps and URLs.
  - Optional silent single-frame webcam snapshot captured locally via an MV3 offscreen document when Messenger is opened while locked or when a wrong password is entered.
  - Desktop notification alerts and toolbar badge counter for unread access/intruder events.
- **Auto-Lock & Quick Shortcut**: Configurable auto-lock timer (1–30 minutes, every tab/reload, or session-only) plus `Ctrl+Shift+L` (`Cmd+Shift+L` on macOS) to lock all open Messenger tabs instantly.

> **Note on Windows/macOS Lockscreen Passwords**: For operating-system security, browser extensions run in a sandbox and cannot directly read or verify your Windows/macOS OS login password. During setup, enter the lockscreen password you want to use for Messenger — it is hashed locally with PBKDF2-SHA256 and never leaves your browser.

## Installation (Chrome / Edge / Brave)

1. Clone or download this repository.
2. Open `chrome://extensions/` in your browser.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `messenger-lock-guard` folder.
5. The Settings page opens automatically:
   - Set your **Lockscreen Password**.
   - *(Optional)* Click **Grant Camera Permission & Test Snapshot** to enable intruder/access webcam photos.
   - Choose your preferred **Auto-Lock** timer.

## Privacy

- 100% local — no external servers, no analytics, no telemetry.
- Password hashes and access logs (including optional snapshots) are stored solely in `chrome.storage.local` on your device.
