# Changelog

All notable changes to HexTube are documented here.

## [1.0.0] - 2026-12-24

### Added
- Unofficial Windows Electron desktop client with HexTube branding and original gradient hexagon logo.
- Native-style 48px toolbar (navigation, downloads, mini player, always-on-top, settings, app menu) and animated splash.
- Ad-free viewing: network-level ad/tracking request blocking, player-response ad metadata stripping, and fallback ad skipper.
- SponsorBlock auto-skip with seekbar markers, Undo, and all 8 categories.
- Return YouTube Dislike pill and DeArrow titles/thumbnails.
- Categorized Settings panel with JSON Import/Export, AMOLED/custom colors, frosted menus, feed filters, custom CSS element filter, and player/page cleanup toggles.
- Two download modes via Ctrl+D / Download button / feed ⋮ menu: **Save inside the app** (private offline library, every quality) and **Save to this device** (yt-dlp, every quality).
- In-app **Downloads** sidebar shortcut under Watch Later, offline library with Delete, and a YouTube-style built-in offline player (progress hover preview, speed, loop, PiP, fullscreen, keyboard shortcuts, auto-hiding controls and window buttons).
- Google sign-in via temporary Edge/Chrome profile with CDP cookie import and cleanup; sign-out clears imported cookies.
- Mini player (loopback origin to avoid error 153), tray integration, system media keys, background playback, notifications.
- GitHub Actions release workflow with pinned, SHA-256-verified `yt-dlp`/`FFmpeg` binaries.

### Notes
- Unsigned build; SmartScreen warnings are expected.
- DRM/Widevine content is not supported by standard Electron builds.
