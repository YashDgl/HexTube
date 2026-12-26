# Announcement drafts — HexTube

Ready-to-post text for Show HN, Reddit, and DEV.to. Nothing here is posted automatically — copy/paste from the section you want. Keep it honest: HexTube is an unofficial, MIT-licensed Windows Electron client, unsigned, and best-effort ad blocking.

Facts to keep straight in every post:
- Repo: https://github.com/YashDgl/HexTube
- Landing page: https://yashdgl.github.io/HexTube/
- Latest release: https://github.com/YashDgl/HexTube/releases/latest
- License: MIT · Platform: Windows 10/11 x64 · No telemetry, no accounts, no servers
- Unsigned: SignPath Foundation declined for low visibility; checksums + VirusTotal + public CI provided

---

## 1. Show HN

**Title**
```
Show HN: HexTube – open-source Windows YouTube desktop client with offline library
```

**Body**
```
I built HexTube, a free MIT-licensed Windows desktop client for YouTube built with Electron 45 (plain HTML/CSS/JS, no build step).

It wraps the real youtube.com web app in a native-feeling window and adds:

- Ad-free viewing (best effort): narrow webRequest host/path blocking, main-world player response metadata stripping, and a fallback skipper. Never a subscription replacement.
- SponsorBlock, Return YouTube Dislike, DeArrow, feed filters and UI declutter.
- Downloads at any quality via yt-dlp (pinned + SHA-256 verified in CI), either to disk or to a private offline library that plays inside the app without internet. A Downloads tab sits between Watch Later and Subscriptions; delete really deletes the file.
- YouTube-style offline player (auto-hiding controls, speed, loop, PiP, Web Audio volume boost), mini player, tray, media keys, sign-in via a temporary Edge/Chrome profile.
- An in-app updater that SHA-256 verifies installers, plus automated live UI checks (cloud GitHub Actions cron + a local Windows scheduled task) that detect YouTube DOM changes and file diagnostics.

Honest caveats:
- Unofficial and not affiliated with YouTube/Google; relies on YouTube's private DOM and internal APIs, so it needs ongoing maintenance.
- No DRM/Widevine, so paid movies/some Premium streams won't play.
- Unsigned EXE: we applied to SignPath Foundation's free OSS program and were declined purely for insufficient public visibility (0 stars at the time), so Windows SmartScreen warns. Public source, GitHub Actions builds, SHA-256 checksums, and VirusTotal scans are provided.

Repo: https://github.com/YashDgl/HexTube
Landing page: https://yashdgl.github.io/HexTube/
Release: https://github.com/YashDgl/HexTube/releases/latest

I'd appreciate feedback on the architecture, the ad-blocking approach, or any edge cases you spot.
```

---

## 2. Reddit

### r/electronjs or r/opensource

**Title**
```
HexTube – MIT-licensed Windows Electron YouTube client with offline library, SponsorBlock and an in-app updater
```

**Body**
```
Hey everyone, I've been building HexTube — an open-source (MIT) Windows desktop client for YouTube using Electron 45, plain CommonJS/HTML/CSS/JS, no bundler.

What it does:
- Wraps the real YouTube web app with a native-style toolbar, tray, mini player, media keys, and a sidebar Downloads tab.
- Three-layer best-effort ad blocking (narrow webRequest blocking, player-response metadata stripping, fallback skipper).
- SponsorBlock, Return YouTube Dislike, DeArrow, keyword/duration/view filters.
- yt-dlp downloads at any quality, either to disk or into a private offline library with a YouTube-style offline player (auto-hiding controls, PiP, speed, loop, volume boost, real delete).
- In-app updater with SHA-256 verification, and a live UI watchdog (GitHub Actions cron + Windows Task Scheduler) that checks home, signed-in sidebar, search, Download button, and playback every 6 hours.

Repo: https://github.com/YashDgl/HexTube
Landing: https://yashdgl.github.io/HexTube/
Releases: https://github.com/YashDgl/HexTube/releases/latest

Honest notes: unofficial, not affiliated with Google, no Widevine/DRM, depends on YouTube's private DOM so it needs maintenance, and the EXE is unsigned (SignPath Foundation declined our free OSS application for lack of public visibility). Checksums and VirusTotal links are in the release notes.

Feedback, bug reports, and contributors are very welcome — especially ideas for making the UI injections more resilient to YouTube updates.
```

### Shorter variant for r/youtube, r/privacy, or r/WindowsApps

```
I made an open-source Windows YouTube desktop app called HexTube (MIT): https://github.com/YashDgl/HexTube

It keeps the normal YouTube interface but adds SponsorBlock, DeArrow, best-effort ad blocking, feed filters, a mini player, and downloads at any quality into a private offline library that plays inside the app without internet.

It's unofficial and not affiliated with Google, has no DRM/Widevine, and is currently unsigned (SmartScreen will warn — checksums and VirusTotal scans are published). Windows 10/11 x64 only.

Happy to answer questions or take feature requests.
```

---

## 3. DEV.to article

**Title**
```
HexTube: Building an Open-Source YouTube Desktop Client That Survives YouTube Updates
```
**Tags:** `electron`, `opensource`, `javascript`, `youtube`

**Body**
```markdown
![HexTube logo](https://yashdgl.github.io/HexTube/logo.png)

## Why another YouTube desktop app?

I wanted YouTube's real interface and my signed-in account, plus the things the web app doesn't give you: no ads, SponsorBlock, a mini player, and offline downloads that stay private inside the app. So I built **HexTube** — a free, MIT-licensed Windows Electron client (no build step, plain CommonJS + HTML/CSS/JS).

Repo: https://github.com/YashDgl/HexTube · Landing page: https://yashdgl.github.io/HexTube/

## What's inside

- **Three-layer ad blocking:** narrow `webRequest.onBeforeRequest` host/path filters, main-world stripping of player-response ad metadata, and a fallback skipper. Deliberately narrow so player manifests and media URLs are never touched.
- **Community extras:** SponsorBlock (skip + seekbar markers + Undo), Return YouTube Dislike, DeArrow, keyword/duration/view filters.
- **Two download modes:** yt-dlp at every quality (Best/4K/1440p/1080p/720p/480p/Audio), pinned and SHA-256 verified in CI. Save to disk, or save into a private offline library under `%APPDATA%\HexTube\offline` that plays in a YouTube-style offline player without internet. A **Downloads** shortcut sits between Watch Later and Subscriptions; Delete removes the actual file and history.
- **Desktop integration:** native-style 48px toolbar, mini player, tray, system media keys, Google sign-in via a temporary Edge/Chrome profile with local cookie import (temp profile deleted afterwards).
- **Privacy & series tools:** Ghost mode telemetry blocking, link sanitizing, Web Audio volume boost up to 300% in the offline player, and a series/playlist resume tracker.

## The hard part: YouTube changes constantly

Wrapping a live third-party UI means selectors rot. Things that broke during development alone:

- A broad `:has(ytd-ad-slot-renderer)` rule hid entire search result sections.
- The Download SVG expanded to 1178px in YouTube's new `#actions-inner` row.
- Google sign-in required a temporary browser + CDP cookie import because Electron is blocked.
- YouTube's signed-in sidebar added a native Downloads entry; inserting our shortcut relative to the wrong parent threw `NotFoundError` every second.
- Trusted Types blocked `innerHTML`; full-width `？` in titles broke `fs.existsSync` lookup.

So I built monitoring into the project instead of fixing things once:

1. `npm run ui-check` — launches the real preload against live YouTube and verifies home, sidebar Downloads placement, search visibility, compact Download button, playback, and zero DOM errors.
2. `npm run signed-in-check` — copies the signed-in profile to a temp folder and verifies the signed-in sidebar specifically.
3. A **GitHub Actions cron** every 6 hours runs the UI check in the cloud and opens a `youtube-breakage` issue on failure.
4. A **Windows Scheduled Task** runs both checks locally, downloads newer releases after SHA-256 verification, installs silently, and relaunches the app.
5. An **in-app updater** verifies installer checksums against GitHub's release asset digest.

Defensive rules learned the hard way: never use broad `:has()` rules that hide result sections, never use `innerHTML`, and always verify the reference node passed to `insertBefore` is a child of the target container.

## Honest limitations

- Unofficial, not affiliated with YouTube or Google; relies on private DOM/internal APIs and needs ongoing maintenance.
- No DRM/Widevine, so paid movies and some Premium streams won't play.
- Ad blocking is best effort — it is not a YouTube Premium replacement.
- The EXE is **unsigned**. We applied to SignPath Foundation's free OSS signing program and were declined purely for insufficient public visibility (no malware/policy issue); they invited reapplication once the project has traction. Every release is built by GitHub Actions from tagged source with pinned, hash-verified tools, plus SHA-256 checksums and a VirusTotal link.

## Try it / contribute

- Download: https://github.com/YashDgl/HexTube/releases/latest
- Source & issues: https://github.com/YashDgl/HexTube
- MIT license — bug reports, selector fixes, and PRs are welcome. If you use it, a star helps the project reach the visibility threshold for free code signing.
```

---

## Posting tips (not automated)
- **Show HN:** post in the morning US time, keep the title literal (`Show HN: ...`), stay in the comments for the first hour, don't ask for upvotes.
- **Reddit:** check each sub's self-promotion rules; `r/electronjs` and `r/opensource` are usually receptive to technical posts, `r/youtube` can be strict about ad-blocking tools — use the shorter variant there.
- **DEV.to:** can cross-post the article using their "Import from Markdown" or by pasting the body above; add the `electron` and `opensource` tags.
