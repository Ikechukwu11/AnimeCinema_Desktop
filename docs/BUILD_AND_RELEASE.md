# Building & Releasing AnimeCinema Desktop (Windows & Linux)

This guide covers how to build, package, and publish releases of **AnimeCinema Desktop** for **Windows** and **Linux** using **Hutch** and **Electrobun v2**.

---

## 1. Understanding Electrobun Build Environments

Electrobun supports three build environments via the `--env` flag:

| Environment | Command | Output Folder | Purpose |
| :--- | :--- | :--- | :--- |
| **Development (`dev`)** | `hutch run build:dev` | `build/dev-<os>-<arch>/` | Fast local testing with source maps, console logs, and unpacked app folder. |
| **Canary (`canary`)** | `hutch run build:canary` | `build/canary-<os>-<arch>/` + `artifacts/` | Pre-release / beta builds for testing installer and update archives. |
| **Stable (`stable`)** | `hutch run release` (or `hutch run build`) | `build/stable-<os>-<arch>/` + `artifacts/` | Production release: minified bundles, self-extracting installer/archive, and update metadata. |

---

## 2. Pre-Release Checklist

Before running your first release build:

1. **Close any running dev instance** of `AnimeCinema` (`launcher.exe` / `bun.exe`) so no file locks are held on `build/`.
2. **Set your version & metadata** in [electrobun.config.ts](../electrobun.config.ts):
   ```ts
   app: {
       name: "AnimeCinema",
       identifier: "com.animecinema.desktop",
       version: "1.0.0",
       description: "Desktop anime discovery, tracking, and streaming client",
   }
   ```
3. *(Optional)* **Add Custom App Icons**:
   - **Windows**: Place a multi-resolution `.ico` (or `256x256` `.png`) at `assets/icon.ico` (or `assets/icon.png`) and set `build.win.icon: "assets/icon.ico"` in [electrobun.config.ts](../electrobun.config.ts).
   - **Linux**: Place a `256x256` (or `512x512`) `.png` at `assets/icon.png` and set `build.linux.icon: "assets/icon.png"` in [electrobun.config.ts](../electrobun.config.ts).
4. **Run the test suite**:
   ```powershell
   hutch test
   ```

---

## 3. Building a Windows Release (`win-x64`)

### Prerequisites (Windows 10 / 11)
- **Hutch CLI** (`0.30.0+`)
- **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 11 and modern Windows 10 systems).

### Step-by-Step Windows Release
Run the following from the project root (`d:\htdocs\electrobun\AnimeCinema`):

```powershell
# 1. Run unit & integration tests
hutch test

# 2. Build the stable production release
hutch run release
```

> **Note on PowerShell 7 (`pwsh`) vs Windows PowerShell 5.1 (`powershell.exe`)**:
> On Windows, Hutch spawns `powershell.exe -Command Compress-Archive` at the end of a `stable` or `canary` build to package `win-x64-AnimeCinema-Setup.zip`. When invoked from a PowerShell 7 (`pwsh`) shell, `powershell.exe` inherits PowerShell 7's `PSModulePath` and fails to autoload `Microsoft.PowerShell.Archive` (`error: ReleaseCommandFailed`).
> Our `hutch run release` (`scripts/release.ts`) automatically strips `PSModulePath` from the child build environment so `powershell.exe` loads its native 5.1 archive module cleanly every time.

### Windows Output Artifacts
After `hutch run release` completes, you will find **three distribution formats** ready in `artifacts/`:

1. **All-in-One Single-File Windows Installer (`artifacts/AnimeCinema-Setup-win-x64.exe`)**:
   - A single standalone `.exe` (~55.9 MB) with no extra `.installer` companion folder required.
   - **Interactive GUI Mode**: Lets the user choose between:
     - **Standard Desktop Install** vs. **Portable Unpack**
     - **Custom Installation Directory** (defaults to `%LOCALAPPDATA%\Programs\AnimeCinema`, with a **Browse...** folder picker to install anywhere such as `D:\Apps\AnimeCinema` or `C:\Games\AnimeCinema`)
     - **Create Desktop Shortcut** & **Create Start Menu Shortcut** checkboxes
     - Registers a dedicated **Windows Settings → Installed Apps** uninstaller (`Uninstall-AnimeCinema.exe`).
   - **Silent / CLI Flags** (for automated deployments or scripts):
     ```powershell
     # Silent install to default directory (%LOCALAPPDATA%\Programs\AnimeCinema)
     .\artifacts\AnimeCinema-Setup-win-x64.exe /S

     # Silent install to a custom directory without Desktop shortcut
     .\artifacts\AnimeCinema-Setup-win-x64.exe /S --dir="D:\Apps\AnimeCinema" --no-desktop

     # Silent portable extraction to a USB drive or custom folder
     .\artifacts\AnimeCinema-Setup-win-x64.exe /S --portable --dir="E:\PortableApps\AnimeCinema"
     ```

2. **Standalone Portable Edition (`artifacts/AnimeCinema-Portable-win-x64.zip` & `artifacts/AnimeCinema-Portable-win-x64/`)**:
   - Ready-to-run unpacked folder and `.zip` archive (~55.9 MB).
   - Includes a `portable.txt` marker file and `Launch AnimeCinema.cmd`.
   - When `portable.txt` (or `.portable`) is present in the app root (or `ANIMECINEMA_PORTABLE_DIR` is set), AnimeCinema automatically stores its SQLite database (`animecinema.db` containing Watchlist, Watch History, Preferences, and API Cache) inside `./data/animecinema.db` next to the app instead of `%LOCALAPPDATA%`.

3. **Electrobun Native Updater Artifacts**:
   - `artifacts/win-x64-AnimeCinema-Setup.zip` (~47.8 MB) — Electrobun's default self-extractor archive (`AnimeCinema-Setup.exe` + `.installer/`).
   - `artifacts/stable-win-x64-AnimeCinema.tar.zst` (~47.0 MB) — Zstandard update payload.
   - `artifacts/stable-win-x64-update.json` & `artifacts/stable-win-x64-checksum.json` — Auto-updater metadata.

---

## 4. Deep Dive: Customizing Install Location, All-in-One Installer & Portable Mode

This section explains how the installer and portable systems are architected in this repository so you can customize or reuse them in future projects.

### 4.1 How the All-in-One Installer Is Built ([scripts/release.ts](../scripts/release.ts) & [scripts/installer/InstallerStub.cs](../scripts/installer/InstallerStub.cs))
By default, Electrobun's Windows build outputs a two-part self-extractor (`AnimeCinema-Setup.exe` + a sibling `.installer/<hash>.tar.zst` folder inside `win-x64-AnimeCinema-Setup.zip`) that always installs to `%LOCALAPPDATA%\com.animecinema.desktop\stable\`.

To provide a **true single-file `.exe` installer** with a custom directory picker and installation options—without requiring external third-party tools like Inno Setup or NSIS—[scripts/release.ts](../scripts/release.ts) performs the following pipeline after `hutch electrobun build --env=stable`:

1. **Extracts the runnable app bundle** from `artifacts/stable-win-x64-AnimeCinema.tar.zst` into a temporary staging folder and creates `bin/AnimeCinema.exe` + `Launch AnimeCinema.cmd`.
2. **Compresses the app payload** into a standard ZIP stream (`payload.zip`).
3. **Compiles the C# WinForms Setup Wizard** ([scripts/installer/InstallerStub.cs](../scripts/installer/InstallerStub.cs)) into a native Windows GUI executable (`stub.exe`) using the built-in Windows .NET Framework compiler (`C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`).
4. **Appends the payload + 16-byte trailer** directly onto `stub.exe` to produce `artifacts/AnimeCinema-Setup-win-x64.exe`:
   ```
   [ Compiled WinForms Setup Stub (.exe) ]
   [ Embedded App Payload (.zip)         ]
   [ 8-byte Int64LE ZipByteLength        ]
   [ 8-byte ASCII Magic ("ACSETUP1")     ]
   ```
5. When a user runs `AnimeCinema-Setup-win-x64.exe`, it reads the last 16 bytes of its own executable file, locates the embedded ZIP stream at `FileLength - 16 - ZipByteLength`, and extracts the app directly into the user's chosen destination directory.

### 4.2 How to Customize the Default Install Location or Branding
Open [scripts/installer/InstallerStub.cs](../scripts/installer/InstallerStub.cs) to customize any installer behavior:

- **Change App Name, Version, or App ID** (lines 22–24):
  ```csharp
  public const string AppName = "AnimeCinema";
  public const string AppVersion = "1.0.0";
  public const string AppId = "com.animecinema.desktop";
  ```
- **Change the Default Install Directory** (lines 75–79):
  By default, it points to `%LOCALAPPDATA%\Programs\AnimeCinema` (standard per-user install location that does not require UAC Administrator elevation):
  ```csharp
  string defaultDir = Path.Combine(
      Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
      "Programs",
      AppName
  );
  ```
  - To default to `C:\AnimeCinema` or `D:\Apps\AnimeCinema`, change `defaultDir`:
    ```csharp
    string defaultDir = @"D:\Apps\AnimeCinema";
    ```
  - To default to `C:\Program Files\AnimeCinema` (machine-wide), use `Environment.SpecialFolder.ProgramFiles`.
- **Re-package Quickly Without Recompiling Electrobun**:
  If you edit `scripts/installer/InstallerStub.cs` and only want to regenerate the `.exe` installer and portable `.zip` from your existing `stable` build, run:
  ```powershell
  bun scripts/release.ts stable --package-only
  ```

### 4.3 Automatic PE Metadata Rebranding (`bun.exe` → `"AnimeCinema"` in Task Manager)
Because Electrobun on Windows runs `launcher.exe` which spawns `bin\bun.exe` to execute `Resources\main.js`, Windows Task Manager and File Explorer normally inspect `bun.exe`'s PE `VS_VERSIONINFO` resource and display **"Bun"** instead of **"AnimeCinema"**.

To solve this automatically without requiring external `rcedit` binaries or npm packages:
- [scripts/patch-windows-exe.ts](../scripts/patch-windows-exe.ts) compiles a small native Win32 resource updater (`BeginUpdateResourceW` / `UpdateResourceW` / `EndUpdateResourceW`) using Windows' built-in `.NET` compiler (`csc.exe`).
- It is wired into `scripts.postBuild` and `scripts.postWrap` in [electrobun.config.ts](../electrobun.config.ts) as well as [scripts/release.ts](../scripts/release.ts), patching `FileDescription`, `ProductName`, `CompanyName`, and `InternalName` on `bin\bun.exe`, `bin\launcher.exe`, and `bin\AnimeCinema.exe` to **`AnimeCinema`**.

### 4.4 How Portable Mode Works & How to Toggle It ([src/bun/index.ts](../src/bun/index.ts))
In [src/bun/index.ts](../src/bun/index.ts) (`resolvePortableDataDir()`), the Bun main process checks where to store the SQLite database (`animecinema.db`) at startup using this priority order:

1. **Environment Variable Override (`ANIMECINEMA_PORTABLE_DIR`)**:
   If `ANIMECINEMA_PORTABLE_DIR` is set in the environment, AnimeCinema stores `animecinema.db` in that exact folder:
   ```powershell
   $env:ANIMECINEMA_PORTABLE_DIR = "E:\MyAnimeData"
   .\artifacts\AnimeCinema-Portable-win-x64\bin\AnimeCinema.exe
   ```
2. **Portable Marker File (`portable.txt` or `.portable`)**:
   AnimeCinema checks both the executable folder (`bin/`) and the app root folder (`..`) for a file named `portable.txt` or `.portable`.
   - If found, it creates a `./data/` folder inside the app root and stores `animecinema.db` at `./data/animecinema.db`.
   - Both `artifacts/AnimeCinema-Portable-win-x64.zip` and the installer's **"Portable Unpack"** radio option automatically create `portable.txt` and `./data/` for you.
3. **Standard Installed Mode (Default Fallback)**:
   If no `portable.txt` or `.portable` file exists, AnimeCinema uses Electrobun's OS user data directory (`Utils.paths.userData`, which maps to `%LOCALAPPDATA%\com.animecinema.desktop\stable` on Windows or `~/.local/share/com.animecinema.desktop/stable` on Linux).

> **Tip**: You can turn *any* installed copy of AnimeCinema into a portable copy at any time simply by creating an empty `portable.txt` file in its root folder (next to `bin/` and `Resources/`), or convert a portable copy back to standard mode by deleting `portable.txt`.

---

## 4. Building a Linux Release (`linux-x64` / `linux-arm64`)

> **Important**: Electrobun packages native OS binaries (`launcher`, `libElectrobunCore.so`, `libNativeWrapper.so`, and the Linux `bun` runtime). Always run the Linux build on a **Linux machine, WSL2 (Ubuntu/Debian), or a Linux GitHub Actions runner**.

### Prerequisites (Ubuntu / Debian)
On your Linux build machine or WSL2 Ubuntu terminal, install the system WebKitGTK and windowing dependencies required by Electrobun's native renderer:

```bash
sudo apt-get update
sudo apt-get install -y \
  curl unzip xz-utils zstd build-essential pkg-config \
  libgtk-3-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev \
  librsvg2-dev patchelf
```

*(Note: If you want to bundle Chromium/CEF on Linux instead of using the system `webkit2gtk-4.1`, set `build.linux.bundleCEF = true` and `build.linux.defaultRenderer = "cef"` in `electrobun.config.ts`.)*

### Step-by-Step Linux Release

```bash
# 1. Install the exact pinned Electrobun 2.0.7 Linux devkit via Hutch
hutch install

# 2. Run tests
hutch test

# 3. Build the stable Linux release
hutch run release
```

### Linux Output Artifacts
- **Portable App Directory**: `build/stable-linux-x64/AnimeCinema/`
- **Release Tarball & Installer**: `artifacts/` (contains the packaged `.tar.zst` / self-extracting Linux bundle).

### Optional: Generating a Flatpak Recipe on Linux
Electrobun v2 includes built-in Flatpak recipe generation. To emit a Flatpak manifest and `/app` payload into `artifacts/flatpak/`:

1. Update `build.linux` in [electrobun.config.ts](../electrobun.config.ts):
   ```ts
   linux: {
       bundleCEF: false,
       flatpak: {
           enabled: true,
           outputPath: "flatpak",
           runtime: "org.freedesktop.Platform",
           runtimeVersion: "25.08",
           sdk: "org.freedesktop.Sdk",
       },
   },
   ```
2. Run `hutch run release` on Linux, then build the Flatpak bundle with `flatpak-builder`.

---

## 5. First Release & Auto-Updates (`release` Config)

### First Release (`generatePatch: false`)
In [electrobun.config.ts](../electrobun.config.ts), we currently have:

```ts
release: {
    generatePatch: false,
}
```
Why? On your **first release (`v1.0.0`)**, there is no previous published release at a remote URL to diff against. Keeping `generatePatch: false` tells Electrobun to package the full release artifacts cleanly without trying to download a prior `v0.x` archive to compute a binary delta patch.

### Publishing to GitHub Releases (Subsequent Releases)
When you are ready to publish `v1.0.0` and enable delta auto-updates for `v1.1.0+`:

1. Upload the files generated in `artifacts/` from your `v1.0.0` Windows and Linux builds to your GitHub Release (or S3/Cloudflare R2 bucket).
2. For `v1.1.0`, bump `app.version` in `electrobun.config.ts` and configure `release.baseUrl`:
   ```ts
   release: {
       baseUrl: "https://github.com/<your-org>/<your-repo>/releases/latest/download",
       generatePatch: true,
   }
   ```
3. Run `hutch run release` — Electrobun will automatically fetch the previous release from `baseUrl` and generate lightweight `.patch` delta files alongside the full installer.

---

## 6. Interactive Over-The-Air (OTA) Updates

AnimeCinema includes a hybrid, non-blocking **OTA Update Manager** ([src/bun/services/otaUpdater.ts](../src/bun/services/otaUpdater.ts) + [src/mainview/js/ota.js](../src/mainview/js/ota.js)) that works across **both** Electrobun's native updater and custom/portable installations.

### How the User Experience Works
1. **Automated or Manual Check**:
   - **Automated**: If **Auto-Check for Updates on Launch** is enabled (default `ON`), AnimeCinema checks the release feed silently 3.5 seconds after startup.
   - **Manual**: Users can click **Check for Updates** (or **Simulate OTA** to test the live UI flow without a remote server) in **Profile & Settings → Software Updates (OTA)**.
2. **Non-Blocking Floating OTA Dock & Topbar Status Pill**:
   - When an update is detected, a themed **Update Available** pill appears in the custom window titlebar alongside a floating bottom-right **OTA Dock**.
   - Clicking **Download in Background** (or enabling **Auto-Download Updates in Background**) streams the `.tar.zst` update payload asynchronously in the Bun main process while the user freely navigates between **Browse**, **Search**, **Details**, **Watch**, and **Catalog**.
   - Even if the user minimizes the floating dock (`✕`), the live progress percentage (`Downloading 41%`) remains visible in the topbar pill and can be clicked at any time to reopen the dock.
3. **Background Unpacking & User Choice (Apply Now vs. Defer to App Close)**:
   - As soon as the download reaches 97%, `OtaUpdaterService` automatically unpacks and stages the `.tar.zst` payload into `ota-staging/extracted` in the background.
   - Once ready (`100%`), the user is prompted with two choices:
     - **Apply & Restart Now**: Immediately swaps the staged files and relaunches AnimeCinema into the new version.
     - **Apply on Close / Restart** (Defer): Schedules the already-unpacked update to apply automatically via `before-quit` as soon as the user closes the app—zero interruption while watching an episode.

### How to Publish an OTA Update
1. Bump `app.version` (e.g., `"1.1.0"`) in [electrobun.config.ts](../electrobun.config.ts) and set `release.baseUrl` (or configure the **OTA Release Feed URL** inside the app's **Profile & Settings** page):
   ```ts
   release: {
       baseUrl: "https://github.com/<your-org>/<your-repo>/releases/latest/download",
       generatePatch: true,
   }
   ```
2. Run `hutch run release`.
3. Upload the generated files from `artifacts/` (`stable-win-x64-update.json`, `stable-win-x64-AnimeCinema.tar.zst`, `stable-win-x64-checksum.json`, `AnimeCinema-Setup-win-x64.exe`, and `AnimeCinema-Portable-win-x64.zip`) to your GitHub Release or static file host.

---

## 7. Controlled GitHub Actions Workflow (`release-control.json` + `CHANGELOG.md`)

To prevent GitHub Actions from burning runner minutes or publishing an OTA release on every regular `git push`, our workflow ([.github/workflows/release.yml](../.github/workflows/release.yml)) is gated by [release-control.json](../release-control.json) at the repository root.

### 7.1 Controlling What Happens on Push (`release-control.json`)
Open [release-control.json](../release-control.json):

```json
{
  "action": "skip",
  "channel": "stable",
  "platforms": ["win-x64", "linux-x64"],
  "draft": false,
  "prerelease": false
}
```

Set `"action"` before pushing (or override it manually from the GitHub Actions **"Run workflow"** tab):

| `"action"` Value | What GitHub Actions Does on Push | Uploaded to Public GitHub Releases? | Triggers In-App OTA Update? |
| :--- | :--- | :--- | :--- |
| **`"skip"`** *(default)* | Exits in ~3 seconds at the `gate` job. Nothing is built or released on normal code pushes. | No | No |
| **`"test-only"`** | Runs `bun test` on Ubuntu to verify all unit and integration tests without compiling desktop installers. | No | No |
| **`"build"`** | Compiles Windows (`win-x64`) & Linux (`linux-x64`) bundles and attaches them privately to the **GitHub Actions workflow run summary** (`Actions` tab → artifacts download) for testing. | **No** (Actions tab only) | No |
| **`"release"`** | Compiles Windows & Linux installers (`AnimeCinema-Setup-win-x64.exe`), Portable ZIP (`AnimeCinema-Portable-win-x64.zip`), and Linux bundles, and publishes them to your repository's **GitHub Releases** page **without** `*-update.json` OTA manifest files. | **Yes** (Installers & Portable ZIP only) | **No** |
| **`"release-ota"`** | Compiles everything in `"release"` **plus** `stable-win-x64-update.json`, `stable-linux-x64-update.json`, and `.tar.zst` OTA bundles with [CHANGELOG.md](../CHANGELOG.md) notes embedded, and publishes them to **GitHub Releases**. *(Pushing a `v*` git tag also triggers `"release-ota"` automatically).* | **Yes** (Full Installers + Portable ZIP + OTA Feed) | **Yes** |

### 7.2 Automated Version Bump & Changelog Command (`bun run bump`)
Instead of manually editing multiple files when releasing a new version, use the `bump` script in [package.json](../package.json) ([scripts/bump-version.ts](../scripts/bump-version.ts)):

```powershell
# Bump to an explicit version (updates package.json, electrobun.config.ts, InstallerStub.cs, and CHANGELOG.md)
bun run bump 1.0.2

# Or bump automatically by semver increment (patch | minor | major)
bun run bump patch
bun run bump minor
bun run bump major

# Pass a custom changelog note and set release-control.json action in one command:
bun run bump 1.0.2 --note="Added new servers & improved player startup" --action=release-ota
```

What `bun run bump <version>` updates in lockstep:
1. `package.json` (`"version"`)
2. `electrobun.config.ts` (`app.version`)
3. `scripts/installer/InstallerStub.cs` (`AssemblyVersion`, `AssemblyFileVersion`, `AppVersion`, and the Setup window title)
4. `CHANGELOG.md` (automatically prepends a dated `## [<version>] - YYYY-MM-DD` section if one doesn't exist yet)
5. `release-control.json` (when `--action=release-ota`, `--action=release`, `--action=build`, or `--action=skip` is provided)

When `hutch run release` (`scripts/release.ts`) runs:
- [scripts/changelog.ts](../scripts/changelog.ts) automatically parses the `## [<version>]` section from `CHANGELOG.md` and embeds it into `stable-win-x64-update.json` (and `stable-linux-x64-update.json`) under `"releaseNotes"` along with `"publishedAt"` and the exact `.tar.zst` byte size.
- Users running AnimeCinema immediately see your formatted changelog notes inside the in-app **OTA Update Dock** before clicking **Download in Background**.
- In GitHub Actions (`"action": "release-ota"` or `"release"`), the exact same `CHANGELOG.md` section is used as the body of the published GitHub Release.

### 7.3 Configured GitHub Repository OTA Feed URL
Your repository (`https://github.com/Ikechukwu11/AnimeCinema_Desktop`) is now wired into both [electrobun.config.ts](../electrobun.config.ts) and [src/bun/repositories/userData.ts](../src/bun/repositories/userData.ts):

```ts
release: {
    baseUrl: "https://github.com/Ikechukwu11/AnimeCinema_Desktop/releases/latest/download",
    generatePatch: false, // Set to true once v1.0.0 is published on GitHub Releases
}
```

