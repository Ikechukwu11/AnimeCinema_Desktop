# AnimeCinema Desktop

Windows desktop client for anime discovery, tracking, and streaming, built with **Electrobun v2** (TypeScript on Bun + WebView2) and **Vanilla HTML, CSS, and JavaScript**.

## Features

- **Browse & Spotlight**: Spotlight hero banner, quick genre discovery strip, local **Continue Watching** rail, and Trending / Most Popular / Upcoming carousels backed by AniList GraphQL + stale-while-revalidate SQLite caching.
- **Search & Discover**: Debounced search with 15 genres, 4 formats (`TV`, `MOVIE`, `OVA`, `ONA`), and 4 sort modes.
- **Anime Details & Episodes**: Full AniList metadata (next-airing countdown, studio, season, duration, synopsis, relations) and **AniZip** (`api.ani.zip`) episode lists with thumbnails, titles, air dates, and runtimes.
- **Ad-Blocked Cinema Player**: Out-of-process `<electrobun-webview sandbox>` player with native `setNavigationRules` host allowlisting, popup blocking (`new-window-open` + `window.open` trap), ad-domain request/script filtering, and 4 streaming providers (**MegaBuzz**, **AnimeEmbed**, **TryEmbed**, **Vidnest**) with `DUB`/`SUB` toggle and playback progress sync.
- **Local Library & Themes**: Local SQLite (`bun:sqlite`) storage for Watchlist (5 statuses), Watch History, Preferences, and API cache, plus 14 studio-grade anime themes, Dynamic RGB, Live RGB Cycle, and Dark/Light mode.
- **Custom Theme-Synced Titlebar**: Frameless window (`titleBarStyle: "hiddenInset"`) with native drag regions and custom Minimize/Maximize/Close controls styled dynamically by the active theme.

## Commands

```powershell
# Install dependencies
hutch install

# Run in development mode (with file watching)
hutch run dev

# Run unit tests
hutch test

# Build development / canary / stable release
hutch run build:dev
hutch run build:canary
hutch run release
```

See [docs/BUILD_AND_RELEASE.md](docs/BUILD_AND_RELEASE.md) for the complete step-by-step Windows & Linux build, packaging, and GitHub Releases guide.

## Keyboard Shortcuts

- `Ctrl+K` — Focus top quick search
- `Alt+Left` / `Alt+Right` — Navigate back / forward
- `Esc` — Close active modal
- `[` / `]` — Previous / next episode (Watch view)
- `T` — Toggle Theater Mode (Watch view)
- `R` — Reload stream (Watch view)
