# Contributing to HexTube

Thanks for helping improve HexTube. Please read `TERMS.md`, `PRIVACY.md`, and `SECURITY.md` first.

## Development setup

Requirements: Node.js 20+, npm, Windows 10/11 x64, Python + Pillow (only for regenerating icons).

```powershell
npm install
# Place yt-dlp.exe and ffmpeg.exe in bin/ (gitignored); CI verifies their SHA-256 hashes.
npm start
```

Useful commands:
```powershell
npm run dev        # DevTools-enabled dev mode
npm run smoke      # playback + preload bootstrap check
npm run mini-test  # mini player embed check
npm run login-test # external-browser sign-in handoff check
npm run dist       # build NSIS + portable EXE into dist/
npm run build:icon # regenerate HexTube PNG/ICO assets
```

## Guidelines
- Keep `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true` on webContents.
- Never introduce telemetry, account servers, or cookie collection.
- Keep upstream tool downloads pinned and hash-verified in `.github/workflows/release.yml`.
- Run `npm run ui-check` whenever YouTube ships a UI change; it verifies the sidebar Downloads tab, search results, compact Download button, and playback against live YouTube.
- Add defensive selectors for injected CSS/DOM features; YouTube's UI changes often.
- Run `node --check` on JS files and `npm run smoke` before opening a PR.

## Pull requests
1. Fork the repo and create a feature branch.
2. Make focused changes with a clear description.
3. Ensure no personal paths, tokens, cookies, or config files are committed.
4. Open a PR against `main`; PR CI checks syntax automatically.

## Security issues
Report privately via GitHub Security Advisories — see `SECURITY.md`. Do not file public issues for vulnerabilities.
