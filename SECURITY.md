# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| 1.0.x | ✅ |
| < 1.0 | ❌ |

Only the latest release receives security fixes.

## Reporting a vulnerability

Please **do not** open a public GitHub issue for a security vulnerability.

Use one of these private channels:
1. **GitHub Security Advisories** (preferred): open this repo → **Security** tab → **Report a vulnerability**.
2. Private email to the maintainer via their GitHub profile.

Include:
- Affected version / commit
- Steps to reproduce
- Potential impact (e.g. cookie exposure, arbitrary file deletion, IPC abuse, path traversal)
- Any suggested fix

**Response timeline:** acknowledgement within 72 hours, status update within 7 days, coordinated disclosure after a fix is released.

## Scope

In scope:
- IPC / preload bridge misuse, contextIsolation or sandbox escapes
- Session cookie import/cleanup (`src/main/browser-login.js`)
- Download history, offline file resolution and deletion (`src/main/downloads.js`)
- Path traversal or unsafe `file://` handling
- Network interception/ad-blocking listener bugs
- Dependency and CI supply-chain issues

Out of scope:
- YouTube/Google account security, DRM/Widevine, or upstream YouTube changes
- Social engineering or attacks requiring physical access to an unlocked PC
- Reports that only rely on the app being unsigned (see below)

## Build integrity

Release EXEs are built by GitHub Actions from tagged commits and are **unsigned** (no code-signing certificate configured). Windows SmartScreen warnings are expected. SHA-256 digests of each release asset are published in the release notes — verify your download against them.

The release workflow pins `yt-dlp` and `FFmpeg` versions and verifies their SHA-256 hashes before packaging.

## Privacy note

HexTube has no backend account or telemetry. Google sign-in uses a temporary Edge/Chrome profile and imports only the resulting YouTube cookies into the local Electron session; passwords are never seen or stored by the app.
