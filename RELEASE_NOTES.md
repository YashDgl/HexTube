# HexTube v1.0.0

An unofficial, ad-free Windows desktop client for YouTube with SponsorBlock, DeArrow, Return YouTube Dislike, dual-mode downloads and an offline video library.

> Unofficial project — not affiliated with, endorsed by, or sponsored by YouTube or Google LLC.

## Install
- **HexTube-Setup-1.0.0.exe** — per-user installer with Desktop & Start Menu shortcuts.
- **HexTube-Portable-1.0.0.exe** — single-file portable build, no installation.

Upgrading from **YouTube Desktop**? Your sign-in, settings, and offline downloads are migrated automatically from `%APPDATA%\YouTube Desktop` to `%APPDATA%\HexTube` on first launch.

**Unsigned build:** Windows SmartScreen may warn. Verify the SHA-256 checksum below, then choose *More info → Run anyway* if you trust the release.

## SHA-256 checksums (v1.0.0)
| File | SHA-256 |
| --- | --- |
| `HexTube-Setup-1.0.0.exe` | `a63e86c021c7faf4399b2e5cd3d5c14aeb0af967546b4c298646febb5fd29bc4` |
| `HexTube-Portable-1.0.0.exe` | `88944f5b22b886101f8f95c4daf8baa3b21bfa663d949bcb383ef764d6c4cc44` |

## Highlights
- Ad-free viewing (network ad/tracking block + player metadata stripping + fallback skipper).
- SponsorBlock (auto-skip + seekbar markers + Undo), DeArrow, Return YouTube Dislike.
- **Ctrl+D** or the **Download** button: choose every quality (Best/4K/1440p/1080p/720p/480p/Audio) and either save to your device or keep in the **private offline library** playable inside HexTube without internet.
- **Downloads** shortcut in the sidebar under Watch Later; YouTube-style offline player with delete, speed, loop, PiP and auto-hiding controls.
- Google sign-in through a temporary Edge/Chrome profile (cookies imported locally, temp profile deleted).
- Settings panel with JSON Import/Export, AMOLED/custom colors, filters, mini player, tray, media keys.

## Build integrity
- VirusTotal scan of `HexTube-Setup-1.0.0.exe`: https://www.virustotal.com/gui/file/a63e86c021c7faf4399b2e5cd3d5c14aeb0af967546b4c298646febb5fd29bc4/detection

## Known limitations
- Not a YouTube Premium subscription; DRM/Widevine streams are unavailable in standard Electron.
- Ad blocking is best effort — YouTube changes frequently.
- Only download content you have the rights to keep.

## FAQ — Windows SmartScreen warning

**Why does Windows say "protected your PC"?** HexTube is unsigned. Trusted code-signing certificates cost money, and our SignPath Foundation free OSS signing application was declined. The warning is about the missing signature, **not** a malware detection.

**Safety checks:** public MIT source built by GitHub Actions from the tagged commit, published SHA-256 checksums above, a clean VirusTotal report, and no telemetry or servers (`PRIVACY.md`).

**Install safely:** download only from GitHub Releases, optionally verify with `Get-FileHash .\HexTube-Setup-1.0.0.exe -Algorithm SHA256`, then click **More info → Run anyway**.

## Security
Report vulnerabilities privately via GitHub Security Advisories — see `SECURITY.md`.

## Code signing policy
HexTube is currently unsigned (SignPath Foundation free OSS program declined our application). Releases are built from tagged source in GitHub Actions with pinned, hash-verified tools and published with SHA-256 checksums.

