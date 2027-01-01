# HexTube

[![CI](https://github.com/YashDgl/HexTube/actions/workflows/ci.yml/badge.svg)](https://github.com/YashDgl/HexTube/actions/workflows/ci.yml)
[![YouTube UI Watch](https://github.com/YashDgl/HexTube/actions/workflows/ui-watch.yml/badge.svg)](https://github.com/YashDgl/HexTube/actions/workflows/ui-watch.yml)
[![Latest release](https://img.shields.io/github/v/release/YashDgl/HexTube?color=ff0033)](https://github.com/YashDgl/HexTube/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A polished, unofficial Windows desktop client for YouTube, built with Electron. It wraps the real YouTube experience in a native window and adds the quality-of-life features people expect from a desktop app — a responsive toolbar, SponsorBlock skipping, Return YouTube Dislike counts, one-click yt-dlp downloads, a mini player, tray support, and system-wide media keys.

> This project is not affiliated with, endorsed by, or sponsored by YouTube or Google. It is not an Android APK port. The original Android package is ARM-based and cannot run natively on Windows, so this app provides the closest practical desktop equivalent using YouTube's web app.

<p align="center"><img src="docs/logo.png" width="96" alt="HexTube logo"></p>
<a href="https://yashdgl.github.io/HexTube/#tour"><img src="docs/screenshots/01-home.png" alt="HexTube home"></a>
[Watch the full feature tour →](https://yashdgl.github.io/HexTube/#tour) · [Screenshot gallery →](https://yashdgl.github.io/HexTube/#gallery)

## Highlights

- **Native-feeling window chrome** — custom 48px toolbar with page navigation, downloads, mini player, pinning, settings, and YouTube's own search bar, with a responsive layout that adapts from 1600px desktops down to a 420px phone-sized window.
- **Ad-free experience (best effort)** — hides feed/display ads and automatically skips or fast-forwards video ads when possible. YouTube changes frequently; this is not a subscription replacement.
- **SponsorBlock** — automatically skips sponsor reads, self-promotions, interaction reminders, intros, outros, previews, filler, and non-music sections. Categories are configurable.
- **Return YouTube Dislike** — shows an approximate dislike count on the watch page with an unobtrusive pill next to the like/dislike buttons.
- **Downloads** — YouTube's native Download button is left untouched. Press **Ctrl+D** or use the toolbar Download button to open our two-mode chooser with every quality (Best/4K/1440p/1080p/720p/480p/Audio).
- **Two download modes** — choose **Save to this device** (yt-dlp files saved to your Videos folder) or **Save inside the app** (same quality choices in a private offline library that plays only in HexTube, even without internet, and never appears in your Downloads folder). A **Downloads** shortcut in the sidebar under Watch Later opens your offline library directly.
- **DeArrow** — community titles/thumbnails with per-setting title and thumbnail modes and optional title cleanup. Defaults keep originals, so nothing changes until you opt in.
- **Feed filters & declutter** — keyword, duration and view-count filters, hide Shorts/community/live/mix/shelves/prompts, and a custom CSS selector box.
- **Player controls** — SponsorBlock seekbar markers, loop with optional count, fine speed steps (`[` / `]`), exit fullscreen on end, sanitized copy-link button, redirect bypass, and toggles to hide player/watch-page clutter.
- **Mini player** — a small always-on-top player that starts at the current playback position, with buttons to return to the main window or close.
- **Background playback** — audio continues when the window is minimized or hidden in the tray.
- **System integration** — tray icon, close-to-tray option, start with Windows, always-on-top, native notifications, optional global media keys, and an automatic in-app updater that checks GitHub Releases and verifies the installer's SHA-256 digest before updating.
- **Privacy & series tools** — Ghost mode blocks YouTube watch-time/QoE/analytics pings; the offline player supports Web Audio volume boost up to 300%; Series tracker remembers your last watched episode and timestamp in a playlist and offers a one-click Resume pill.
- **Settings** — a categorized panel (Enhancements, DeArrow, Feed, Appearance, Player, Downloads, Privacy, System, About) with every preference saved locally, plus JSON Import/Export to back up or restore everything. Changes save automatically.
- **Google account sign-in** — signs in through your installed Microsoft Edge or Google Chrome in a temporary profile, copies the resulting YouTube session into the app, then deletes the temporary profile.
- **HexTube identity & dark UI** — original gradient hexagon logo, YouTube's `#0f0f0f` palette, Roboto variable fonts, crisp SVG icons, and an animated splash screen.

## Requirements

- Windows 10 or 11 (64-bit)
- An internet connection
- ~250 MB free disk space (the bundled `ffmpeg.exe` is large)

## Install

Download from the latest GitHub Release:

- [HexTube-Setup-1.0.0.exe](https://github.com/YashDgl/HexTube/releases/download/v1.0.0/HexTube-Setup-1.0.0.exe) — standard per-user installer with Start Menu and desktop shortcuts.
- [HexTube-Portable-1.0.0.exe](https://github.com/YashDgl/HexTube/releases/download/v1.0.0/HexTube-Portable-1.0.0.exe) — single-file portable build; no installation required.

Upgrading from the earlier “YouTube Desktop” name? Your existing sign-in, settings, and offline downloads are migrated automatically from `%APPDATA%\YouTube Desktop` to `%APPDATA%\HexTube` on first launch.

The build is unsigned, so Windows SmartScreen may show a warning. Choose **More info → Run anyway** only if you trust the build. You can also build it yourself from source.

> **Launching from source:** use `npm start` or the installed shortcut. Do **not** open `node_modules\electron\dist\electron.exe` directly — that is the stock Electron demo window, not this app.

## Publishing & support

The repo includes `.github/workflows/release.yml`: push a new version tag (e.g. `v1.0.1`) and GitHub Actions builds the installer + portable EXE automatically, downloading `yt-dlp.exe` and `ffmpeg.exe` during the build since those binaries are gitignored. See `PRIVACY.md` and `TERMS.md`.

> **Monetization reality:** this is an unofficial client that removes ads, so YouTube Partner Program / AdSense revenue is not available and using Google/YouTube trademarks commercially is risky. Legitimate options are voluntary donations (GitHub Sponsors / Ko-fi) or selling an independent license key through Lemon Squeezy / Gumroad, with clear terms and no affiliation claims.

## Support

If HexTube is useful to you, you can support development through [GitHub Sponsors](https://github.com/sponsors/YashDgl) (enable Sponsors in your GitHub settings first) or a Ko-fi/Buy Me a Coffee link of your choice. Donations are voluntary; the app stays free and open source.

## Signing in to Google

Google blocks the embedded Chromium that Electron uses, so the app does not show Google's sign-in form itself. Instead:

1. Click **Sign in** on YouTube (or **Menu → Sign in to YouTube…**).
2. The app opens a normal **Microsoft Edge** or **Google Chrome** window with a fresh temporary profile.
3. Sign in with your Google account and let the window return to YouTube.
4. The app copies the YouTube session into its own profile, closes the helper browser, deletes the temporary profile, and reloads YouTube. Your account avatar should appear.

Use **Menu → Sign out of YouTube** to clear the copied session. The temporary browser profile is never kept after a successful or cancelled sign-in.

> **Why a separate browser?** Google rejects Electron's Chromium with “This browser or app may not be secure.” Transferring the session from a real browser is the reliable path. Google's Device Bound Session Credentials (DBSC) are disabled in the temporary profile so the copied cookies remain usable; this does not weaken the security of your normal Edge/Chrome profile.
>
> If Google still rejects the session (for example because a security challenge follows the login), sign in again from the helper browser or use the latest build. Standard Electron builds do not include Widevine, so DRM content is not covered by this workaround.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+K` / `Ctrl+L` | Focus search |
| `Ctrl+D` | Download the current video (quality picker) |
| `Ctrl+Shift+D` | Open Downloads |
| `Ctrl+Shift+P` | Mini player |
| `Ctrl+Shift+T` | Toggle always-on-top |
| `Ctrl+,` | Settings |
| `Ctrl+R` / `F5` | Reload |
| `Alt+Left` / `Alt+Right` | Back / forward |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Zoom in / out / reset |
| `F11` | Fullscreen |
| `Esc` | Close compact search or exit native fullscreen |

## Development

```powershell
npm install
npm start            # run the app
npm run dev          # run with DevTools shortcuts enabled
npm run smoke        # verify YouTube playback and enhancement bootstrapping
npm run ui-check     # live YouTube UI compatibility check (home, sidebar, search, Download button, playback)
npm run screenshot   # capture UI screenshots into screenshots/
npm run mini-test    # verify the mini player embed
npm run login-test   # verify the external-browser sign-in handoff (cancels at the Google page)
npm run pack         # unpacked app in dist/win-unpacked
npm run dist         # NSIS installer + portable EXE
```

The runtime binaries are expected at `bin/yt-dlp.exe` and `bin/ffmpeg.exe` in development, and are copied to `resources/bin` in packaged builds.

### Building the icon

The icon set (PNG, tray icons, multi-size ICO) is generated by `scripts/make_hexlogo.py`. To rebuild it (requires Python and Pillow):

```powershell
npm run build:icon
```

## Project layout

```text
src/
  main/
    main.js         app lifecycle, windows, IPC, menus, tray, testing helpers
    browser-login.js  external Edge/Chrome sign-in and cookie import
    config.js       persistent settings and window state
    downloads.js    yt-dlp queue, progress parsing, history
    extras.js       SponsorBlock, Return YouTube Dislike and DeArrow APIs
    mini-server.js  loopback HTTP origin for the mini player (fixes embed error 153)
  preload/          sandboxed bridges for YouTube, shell, downloads, settings, mini, library, offline
  renderer/
    shell/          custom toolbar, splash, compact search
    downloads/      download manager UI
    library/        offline downloads library (play/delete)
    offline/        built-in YouTube-style offline video player
    settings/       preferences UI
    mini/           mini player UI
    error.html      offline/error page
build/              installer icon
bin/                bundled yt-dlp.exe + ffmpeg.exe
assets/             app, tray, notification icons and fonts
screenshots/        generated UI reference captures
```

## Notes and limitations

- **Not premium content.** YouTube's paid/DRM streams (movies, some Premium-only content) require Widevine, which standard Electron builds do not ship. Regular videos, live streams, Shorts, and music play normally.
- **Ad skipping is best effort.** YouTube's player changes often; the injected enhancer is written defensively, but an update may temporarily reduce its effectiveness.
- **Some settings are stored but not yet wired.** Scoped search buttons and automatic clipboard rewriting are saved for future phases. Ghost-mode telemetry blocking, offline volume boost, and series tracking are enabled. Most hiding/filtering/theme/player toggles work immediately.
- **Sign-in uses your real browser.** Google blocks Electron's embedded Chromium, so sign-in opens Edge/Chrome in a temporary profile and imports the resulting YouTube cookies. Google may occasionally invalidate transferred sessions; if the account avatar disappears, sign in again. See [Signing in to Google](#signing-in-to-google).
- **Only download content you have the rights to keep.** Downloading may be subject to YouTube's Terms of Service in your region.
- **Unsigned build.** No code-signing certificate is configured. SmartScreen warnings are expected.
- **Trademarks.** YouTube and the YouTube logo are trademarks of Google LLC. This is an independent, unofficial project.

## More docs

- [SECURITY.md](SECURITY.md) — supported versions and private vulnerability reporting
- [CHANGELOG.md](CHANGELOG.md) — release history
- [CONTRIBUTING.md](CONTRIBUTING.md) — development and PR guidelines
- [PRIVACY.md](PRIVACY.md) · [TERMS.md](TERMS.md)
- [RELEASE_NOTES.md](RELEASE_NOTES.md) — v1.0.0 notes and SHA-256 checksums

## FAQ — “Windows protected your PC” (SmartScreen)

**Why does this warning appear?**
HexTube is currently **unsigned**. A trusted Windows code-signing certificate costs money, and free OSS signing programs have strict eligibility criteria — our [SignPath Foundation](https://signpath.org/) application was declined. SmartScreen warns about the missing publisher signature — it is **not** a virus detection.

**How can I be sure the file is safe?**
- The entire source is public under the MIT license and built automatically by GitHub Actions from the tagged commit.
- Every release publishes **SHA-256 checksums** (see [RELEASE_NOTES.md](RELEASE_NOTES.md)) and a **VirusTotal** report link.
- No telemetry, no accounts, no servers, and no passwords are collected — see [PRIVACY.md](PRIVACY.md).

**How do I install it?**
1. Download **only** from the [GitHub Releases](https://github.com/YashDgl/HexTube/releases) page — avoid third-party mirrors.
2. Optionally verify the checksum in PowerShell:
   ```powershell
   Get-FileHash .\HexTube-Setup-1.0.1.exe -Algorithm SHA256
   ```
   Compare it to the hash in `RELEASE_NOTES.md`.
3. When Windows shows the warning, click **More info → Run anyway**.

Signed builds are not currently available; see the [Code signing policy](#code-signing-policy) below.

## Self-healing & autonomous UI repair

HexTube monitors live YouTube on its own:
- **In-app defensive fallbacks** (`src/preload/youtube.js`): multiple text/`aria-label`/href/structural anchors, parent-checked `insertBefore`, catch-isolated injections, and mini-guide coverage so small YouTube tweaks survive without any patch.
- **Cloud + local watchdogs (every 6 hours):** `.github/workflows/ui-watch.yml` and the Windows Scheduled Task `HexTube UI Watchdog` run `npm run ui-check` + `npm run signed-in-check`; the local task also verifies SHA-256 and installs newer releases automatically.
- **Crash supervisor:** Windows Scheduled Task `HexTube Crash Supervisor` runs `scripts/supervisor.js` in the background, relaunching HexTube within ~3 seconds of an unexpected exit while respecting intentional closes (via `intentional-exit.flag`). Crashes are logged to `%APPDATA%\HexTube\hextube-crash.log`.
- **Optional autonomous AI repair (`.github/workflows/auto-repair.yml`):** when a break is detected, an AI agent can patch the selectors, verify with `ui-check` + `smoke`, bump the version, tag and publish a release that your watchdog installs — no human involvement. To enable, add repository secret **`ANTHROPIC_API_KEY`** in **Settings → Secrets and variables → Actions** (optional variable `ANTHROPIC_MODEL` overrides the default model). Without the key, the workflow skips cleanly.

## Code signing policy

HexTube was declined by the [SignPath Foundation](https://signpath.org/) free OSS signing program, so releases are distributed unsigned. To keep trust verifiable, every release is built from tagged source by GitHub Actions with pinned, hash-verified tools, publishes SHA-256 checksums, and links a VirusTotal scan. If a paid code-signing certificate is obtained in the future, signing will be added to [`.github/workflows/release.yml`](.github/workflows/release.yml).

## License

MIT. Bundled third-party components keep their own licenses:

- [yt-dlp](https://github.com/yt-dlp/yt-dlp) — Unlicense
- [FFmpeg](https://ffmpeg.org/) — LGPL/GPL (see `bin/ffmpeg-LICENSE.txt`)
- [SponsorBlock](https://sponsor.ajay.app/) data — CC BY-NC-SA 4.0
- [DeArrow](https://dearrow.ajay.app/) — community title/thumbnail data
- [Return YouTube Dislike](https://returnyoutubedislike.com/) data — see project site
