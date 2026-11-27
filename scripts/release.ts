import {
	appendFileSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { patchWindowsExecutables } from "./patch-windows-exe";
import { extractChangelogForVersion } from "./changelog";

/**
 * Complete Release & Packaging Pipeline for AnimeCinema Desktop.
 *
 * Produces:
 * 1. Standard Electrobun build & updater artifacts (`artifacts/stable-win-x64-*`)
 * 2. Standalone Portable Edition (`artifacts/AnimeCinema-Portable-win-x64.zip` + unpacked `artifacts/AnimeCinema-Portable-win-x64/`)
 * 3. Single-File All-in-One Windows Installer (`artifacts/AnimeCinema-Setup-win-x64.exe`)
 *    with custom install directory picker, Standard vs Portable mode toggle,
 *    shortcut toggles, and silent CLI flags (`/S`, `--dir="C:\Path"`, `--portable`).
 */

const targetEnv = process.argv[2] === "canary" ? "canary" : "stable";
const packageOnly = process.argv.includes("--package-only");
const rootDir = process.cwd();
const artifactsDir = join(rootDir, "artifacts");

mkdirSync(artifactsDir, { recursive: true });

// 1. Sanitize PSModulePath so Windows PowerShell 5.1 Compress-Archive works from PowerShell 7
const cleanEnv: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) {
	if (typeof value === "string" && key.toUpperCase() !== "PSMODULEPATH") {
		cleanEnv[key] = value;
	}
}

if (!packageOnly) {
	console.log(`[Release] Building Electrobun (${targetEnv})...`);
	const buildProc = Bun.spawnSync(
		["hutch", "electrobun", "build", `--env=${targetEnv}`],
		{
			cwd: rootDir,
			env: cleanEnv,
			stdout: "inherit",
			stderr: "inherit",
			stdin: "inherit",
		},
	);

	if (buildProc.exitCode !== 0) {
		process.exit(buildProc.exitCode ?? 1);
	}
}

// 1b. Embed CHANGELOG.md release notes & artifact byte size into *-update.json manifests
// so the in-app OTA Update Dock displays rich release notes automatically.
try {
	for (const file of readdirSync(artifactsDir)) {
		if (!file.endsWith("-update.json")) continue;
		const manifestPath = join(artifactsDir, file);
		const manifest = JSON.parse(readFileSync(manifestPath, "utf-8")) as {
			version?: string;
			releaseNotes?: string;
			publishedAt?: string;
			artifact?: { file?: string; size?: number };
		};
		const cl = extractChangelogForVersion(manifest.version);
		if (cl) {
			manifest.releaseNotes = cl.notes;
			manifest.publishedAt = cl.date
				? new Date(cl.date).toISOString()
				: new Date().toISOString();
		}
		if (manifest.artifact?.file) {
			const tarPath = join(artifactsDir, manifest.artifact.file);
			if (existsSync(tarPath)) {
				manifest.artifact.size = statSync(tarPath).size;
			}
		}
		writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
		console.log(`[Release] Embedded CHANGELOG.md notes into artifacts/${file}`);
	}
} catch (err) {
	console.warn("[Release] Could not enrich update.json with changelog:", err);
}

// 2. On Windows, package the Portable ZIP and Single-File All-in-One Setup.exe
if (process.platform === "win32") {
	const tarZstPath = join(
		artifactsDir,
		`${targetEnv}-win-x64-AnimeCinema.tar.zst`,
	);

	if (existsSync(tarZstPath)) {
		console.log("[Release] Extracting runnable app bundle for Portable & All-in-One Installer...");
		const stageRoot = join(artifactsDir, ".packaging-stage");
		rmSync(stageRoot, { recursive: true, force: true });
		mkdirSync(stageRoot, { recursive: true });

		const untar = Bun.spawnSync(["tar.exe", "-xf", tarZstPath, "-C", stageRoot], {
			cwd: rootDir,
			env: cleanEnv,
			stdout: "inherit",
			stderr: "inherit",
		});

		const extractedAppDir = join(stageRoot, "AnimeCinema");
		if (untar.exitCode === 0 && existsSync(extractedAppDir)) {
			// Create root AnimeCinema.cmd launcher & bin/AnimeCinema.exe alias
			const launcherExe = join(extractedAppDir, "bin", "launcher.exe");
			const aliasExe = join(extractedAppDir, "bin", "AnimeCinema.exe");
			if (existsSync(launcherExe)) {
				copyFileSync(launcherExe, aliasExe);
			}
			// Patch PE FileDescription & ProductName to "AnimeCinema" on bun.exe, launcher.exe, and AnimeCinema.exe
			patchWindowsExecutables([extractedAppDir]);

			writeFileSync(
				join(extractedAppDir, "Launch AnimeCinema.cmd"),
				'@echo off\r\nstart "" "%~dp0bin\\AnimeCinema.exe"\r\n',
			);

			// 2a. Build inner payload zip for the All-in-One Setup.exe (before adding portable.txt)
			const payloadZipPath = join(stageRoot, "payload.zip");
			const zipPayloadProc = Bun.spawnSync(
				[
					"powershell.exe",
					"-NoProfile",
					"-NonInteractive",
					"-Command",
					`Compress-Archive -Path '${extractedAppDir}\\*' -DestinationPath '${payloadZipPath}' -CompressionLevel Optimal -Force`,
				],
				{ cwd: rootDir, env: cleanEnv, stdout: "inherit", stderr: "inherit" },
			);

			// 2b. Compile Single-File All-in-One GUI Setup.exe using built-in Windows .NET csc.exe
			const cscPath = "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe";
			const stubCsPath = join(rootDir, "scripts", "installer", "InstallerStub.cs");
			const stubExePath = join(stageRoot, "stub.exe");
			const allInOneExePath = join(artifactsDir, "AnimeCinema-Setup-win-x64.exe");

			if (
				zipPayloadProc.exitCode === 0 &&
				existsSync(cscPath) &&
				existsSync(stubCsPath) &&
				existsSync(payloadZipPath)
			) {
				console.log("[Release] Compiling single-file All-in-One installer (AnimeCinema-Setup-win-x64.exe)...");
				const iconPath = join(rootDir, "assets", "icon.ico");
				const cscArgs = [
					cscPath,
					"/nologo",
					"/target:winexe",
					"/optimize+",
					`/out:${stubExePath}`,
					...(existsSync(iconPath) ? [`/win32icon:${iconPath}`] : []),
					"/r:System.dll",
					"/r:System.Core.dll",
					"/r:System.Drawing.dll",
					"/r:System.Windows.Forms.dll",
					"/r:System.IO.Compression.dll",
					"/r:System.IO.Compression.FileSystem.dll",
					"/r:Microsoft.CSharp.dll",
					stubCsPath,
				];
				const cscProc = Bun.spawnSync(cscArgs, {
					cwd: rootDir,
					env: cleanEnv,
					stdout: "inherit",
					stderr: "inherit",
				});

				if (cscProc.exitCode === 0 && existsSync(stubExePath)) {
					copyFileSync(stubExePath, allInOneExePath);
					const zipBytes = readFileSync(payloadZipPath);
					appendFileSync(allInOneExePath, zipBytes);

					// Write 16-byte footer: [8-byte int64 little-endian zipSize][8-byte ASCII "ACSETUP1"]
					const footer = Buffer.alloc(16);
					footer.writeBigInt64LE(BigInt(zipBytes.byteLength), 0);
					footer.write("ACSETUP1", 8, "ascii");
					appendFileSync(allInOneExePath, footer);

					const sizeMb = (statSync(allInOneExePath).size / (1024 * 1024)).toFixed(2);
					console.log(`[Release] Created All-in-One Installer: artifacts/AnimeCinema-Setup-win-x64.exe (${sizeMb} MB)`);
				}
			}

			// 2c. Configure Portable Edition directory & zip
			console.log("[Release] Creating Portable Edition (AnimeCinema-Portable-win-x64.zip)...");
			const portableDir = join(artifactsDir, "AnimeCinema-Portable-win-x64");
			rmSync(portableDir, { recursive: true, force: true });
			mkdirSync(join(extractedAppDir, "data"), { recursive: true });
			writeFileSync(
				join(extractedAppDir, "portable.txt"),
				"AnimeCinema Portable Mode enabled.\r\nAll SQLite databases, watchlists, watch history, and preferences are stored locally in ./data/animecinema.db.\r\nDelete this file to use %LOCALAPPDATA% instead.\r\n",
			);

			const portableZipPath = join(
				artifactsDir,
				"AnimeCinema-Portable-win-x64.zip",
			);
			rmSync(portableZipPath, { force: true });

			Bun.spawnSync(
				[
					"powershell.exe",
					"-NoProfile",
					"-NonInteractive",
					"-Command",
					`Copy-Item -Path '${extractedAppDir}' -Destination '${portableDir}' -Recurse -Force; Compress-Archive -Path '${portableDir}' -DestinationPath '${portableZipPath}' -CompressionLevel Optimal -Force`,
				],
				{ cwd: rootDir, env: cleanEnv, stdout: "inherit", stderr: "inherit" },
			);

			if (existsSync(portableZipPath)) {
				const sizeMb = (statSync(portableZipPath).size / (1024 * 1024)).toFixed(2);
				console.log(`[Release] Created Portable ZIP: artifacts/AnimeCinema-Portable-win-x64.zip (${sizeMb} MB)`);
			}
		}

		rmSync(stageRoot, { recursive: true, force: true });
	}
}
