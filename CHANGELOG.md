# Changelog

All notable changes to **AnimeCinema Desktop** are documented in this file.
When `hutch run release` runs, the matching version section below is automatically embedded into `stable-win-x64-update.json` (and `stable-linux-x64-update.json`) so users see the changelog directly inside the in-app **OTA Update Dock** before downloading or installing.

---

## [1.0.3] - 2026-11-28

### Fixed & Improved
- feat: add profile and settings view with theme and playback preferences
---

## [1.0.3] - 2026-11-29

### Added & Improved
- **New Default Stream Server — AniEmbed (`aniembed.se`)**:
  - Added **AniEmbed** (`https://aniembed.se/e/{ANILIST_ID}/{EPISODE}`) as the primary default streaming server alongside **MegaBuzz**, **AnimeEmbed**, **TryEmbed**, and **Vidnest**.
  - Integrated AniEmbed's `postMessage` v1 protocol (`source: "aniembed"`) for live watch progress sync (`progress`, `pause`, `seeked`, `ended`), timestamp resume (`t`), and native in-player `next` / `previous` episode navigation controls (`hasPrev=1&hasNext=1`).
- **Default Audio Track (`DUB`)**:
  - Standardized default audio preference to **`DUB`** across all 5 streaming servers (`lang=dub` on AniEmbed, `track=dub` on AnimeEmbed, and `/dub` path routing on MegaBuzz, TryEmbed, and Vidnest).

---

## [1.0.2] - 2026-11-28

### Added & Improved
- **MegaPlay (`megaplay.buzz`) Auto-Next**:
  - Added `megacloud` channel and `watching-log` event handling with `"complete"` to `"ended"` normalization and near-end fallback so MegaPlay auto-advances to the next episode seamlessly alongside AnimeEmbed, TryEmbed, and Vidnest.
- **Video Playback Keyboard Shortcuts & Watch Hint Bar**:
  - Added non-conflicting shortcuts working both inside the video player and outer window: `Space` / `K` (Play/Pause), `J` / `L` (Seek -10s / +10s), `[` / `]` (Previous / Next Episode), `F` / `Esc` (Fullscreen / Exit Fullscreen), `T` (Theater Mode), and `R` (Reload Stream).
  - Added an interactive keyboard shortcut hint strip directly below the Watch transport controls.
- **Minimizable Floating OTA Update Dock**:
  - Enabled minimizing/closing the floating bottom-right OTA update notification popup at any time—including while an update is actively downloading in the background—and added topbar pill click-to-toggle support.

---

## [1.0.1] - 2026-11-28

### Fixed & Improved
- **OTA Release Feed Reconciliation**:
  - Gracefully reconciles non-OTA GitHub Releases (when `stable-win-x64-update.json` is omitted and returns `HTTP 404`) by querying the GitHub Releases API so users on the latest version see *"You are running the latest version"* instead of a `404` feed error.
  - Prevents redundant same-version update prompts when comparing local vs. remote build hashes; OTA update notifications now trigger strictly on newer semantic versions.
- **CI/CD & Release Pipeline**:
  - Wired official Blackboard Hutch CLI installers (`hutch.blackboard.sh`) for Windows and Linux GitHub Actions runners.
  - Added distinct `"build"`, `"release"` (normal installer-only GitHub Release), and `"release-ota"` (full installer + in-app OTA feed) action modes in `release-control.json`.

---

## [1.0.0] - 2026-11-27

### Added
- **Desktop Anime Discovery & Library**:
  - Spotlight Hero banner, quick genre discovery strip, local **Continue Watching** rail, and **Trending / Most Popular / Upcoming** carousels powered by **AniList GraphQL** with Stale-While-Revalidate (SWR) SQLite caching.
  - Debounced **Search & Discover** view with 15 genres, 4 formats (`TV`, `MOVIE`, `OVA`, `ONA`), and 4 sort modes.
  - **Anime Details** page with next-airing episode countdown, studio/season/duration specs, related seasons rail, and **AniZip** (`api.ani.zip`) episode metadata grouped into 50-episode range chips with instant search filtering.
- **Sandboxed Cinema Player & 5-Layer Ad-Shield**:
  - Out-of-process `<electrobun-webview sandbox>` player with 4 streaming servers (**MegaBuzz**, **AnimeEmbed**, **TryEmbed**, **Vidnest**), `DUB`/`SUB` audio toggle, monotonic watch progress sync, and auto-next episode advancement.
  - All-frame WebView2 preload ad-blocker locking `window.open` & `iframe.contentWindow.open`, neutralizing programmatic `.click()` popups, intercepting capture-phase click-hijack overlays, stripping ad slots, and bridging HTML5 `requestFullscreen` to true full-viewport window fullscreen.
- **14 Studio-Grade Themes & Custom Window Chrome**:
  - Frameless themed titlebar (`titleBarStyle: "hiddenInset"`) with native drag regions and custom Minimize/Maximize/Close window controls.
  - 14 curated anime palettes (*Crimson Noir*, *Eva Unit-01*, *Gojo Infinity*, *Miku Cyber*, *Super Saiyan*, *Sakura Bloom*, *Emerald Forest*, *Shonen Flame*, *Synthwave 84*, *Neo-Tokyo 88*, *Edgerunner*, *Bebop Brass*, *Ghibli Meadow*, *Obsidian Studio*), plus *Dynamic RGB*, *Live RGB Cycle*, and Dark/Light schemes.
- **Interactive OTA Updates, All-in-One Installer & Portable Mode**:
  - Non-blocking background OTA updater with topbar status pill, floating progress dock, automatic changelog notes display, and user choice to **Apply & Restart Now** or **Apply on App Close**.
  - Single-file Windows All-in-One GUI Setup (`AnimeCinema-Setup-win-x64.exe`) with custom directory picker and Standalone Portable Edition (`AnimeCinema-Portable-win-x64.zip`).

