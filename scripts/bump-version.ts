import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Automated Version Bump Utility for AnimeCinema Desktop.
 *
 * Usage:
 *   bun run bump 1.0.2
 *   bun run bump patch
 *   bun run bump minor
 *   bun run bump major
 *   bun run bump 1.0.2 --action=release-ota
 *   bun run bump 1.0.2 --action=release
 *   bun run bump 1.0.2 --note="Fixed subtitle timing & improved cache speed"
 *
 * Updates in lockstep:
 *   1. package.json ("version")
 *   2. electrobun.config.ts (app.version)
 *   3. scripts/installer/InstallerStub.cs (AssemblyVersion, AssemblyFileVersion, AppVersion, Setup window title)
 *   4. CHANGELOG.md (prepends a new `## [X.Y.Z] - YYYY-MM-DD` section if not already present)
 *   5. release-control.json (if `--action=<mode>` is passed)
 */

const rootDir = process.cwd();
const pkgPath = join(rootDir, "package.json");
const ebConfigPath = join(rootDir, "electrobun.config.ts");
const installerCsPath = join(rootDir, "scripts", "installer", "InstallerStub.cs");
const changelogPath = join(rootDir, "CHANGELOG.md");
const releaseCtrlPath = join(rootDir, "release-control.json");

function parseCurrentVersion(): string {
	const pkg = JSON.parse(readFileSync(pkgPath, "utf-8")) as { version?: string };
	return (pkg.version || "1.0.0").trim();
}

function resolveNextVersion(current: string, input?: string): string {
	const raw = (input || "patch").replace(/^v/i, "").trim().toLowerCase();
	const parts = current.split(".").map((n) => Number(n) || 0);
	const maj = parts[0] ?? 1;
	const min = parts[1] ?? 0;
	const pat = parts[2] ?? 0;

	if (raw === "patch") return `${maj}.${min}.${pat + 1}`;
	if (raw === "minor") return `${maj}.${min + 1}.0`;
	if (raw === "major") return `${maj + 1}.0.0`;

	if (!/^\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$/.test(raw)) {
		throw new Error(
			`Invalid version "${input}". Pass a semantic version like "1.0.2" or "patch" | "minor" | "major".`,
		);
	}
	return raw;
}

export function bumpProjectVersion(options: {
	targetVersion: string;
	note?: string;
	action?: string;
}): { previousVersion: string; nextVersion: string } {
	const previousVersion = parseCurrentVersion();
	const nextVersion = resolveNextVersion(previousVersion, options.targetVersion);
	const cleanFourPart = `${nextVersion.split("-")[0]}.0`;

	// 1. Update package.json
	const pkgRaw = JSON.parse(readFileSync(pkgPath, "utf-8")) as Record<string, unknown>;
	pkgRaw["version"] = nextVersion;
	writeFileSync(pkgPath, `${JSON.stringify(pkgRaw, null, "\t")}\n`);

	// 2. Update electrobun.config.ts
	if (existsSync(ebConfigPath)) {
		const ebRaw = readFileSync(ebConfigPath, "utf-8");
		const ebUpdated = ebRaw.replace(
			/(\bversion:\s*")([^"]+)(")/,
			`$1${nextVersion}$3`,
		);
		writeFileSync(ebConfigPath, ebUpdated);
	}

	// 3. Update scripts/installer/InstallerStub.cs
	if (existsSync(installerCsPath)) {
		let csRaw = readFileSync(installerCsPath, "utf-8");
		csRaw = csRaw
			.replace(
				/(\[assembly:\s*AssemblyVersion\(")([^"]+)("\)\])/,
				`$1${cleanFourPart}$3`,
			)
			.replace(
				/(\[assembly:\s*AssemblyFileVersion\(")([^"]+)("\)\])/,
				`$1${cleanFourPart}$3`,
			)
			.replace(
				/(public const string AppVersion\s*=\s*")([^"]+)(")/,
				`$1${nextVersion}$3`,
			)
			.replace(
				/(Text\s*=\s*"AnimeCinema v)([0-9]+\.[0-9]+\.[0-9]+[^\s"]*)(\s*—\s*Setup")/,
				`$1${nextVersion}$3`,
			);
		writeFileSync(installerCsPath, csRaw);
	}

	// 4. Prepend section to CHANGELOG.md if not already documented
	if (existsSync(changelogPath)) {
		const clRaw = readFileSync(changelogPath, "utf-8");
		const escapedVer = nextVersion.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const hasHeading = new RegExp(`^##\\s+\\[?v?${escapedVer}\\]?`, "m").test(clRaw);

		if (!hasHeading) {
			const today = new Date().toISOString().slice(0, 10);
			const bullet = options.note?.trim()
				? `- ${options.note.trim()}`
				: `- Maintenance update and stability improvements for AnimeCinema v${nextVersion}.`;

			const newSection = [
				"---",
				"",
				`## [${nextVersion}] - ${today}`,
				"",
				"### Fixed & Improved",
				bullet,
				"",
			].join("\n");

			const firstDividerIdx = clRaw.indexOf("---");
			if (firstDividerIdx !== -1) {
				const updatedCl =
					clRaw.slice(0, firstDividerIdx) +
					newSection +
					clRaw.slice(firstDividerIdx);
				writeFileSync(changelogPath, updatedCl);
			} else {
				writeFileSync(changelogPath, `${clRaw.trimEnd()}\n\n${newSection}`);
			}
		}
	}

	// 5. Optionally update release-control.json action
	if (options.action && existsSync(releaseCtrlPath)) {
		const ctrl = JSON.parse(readFileSync(releaseCtrlPath, "utf-8")) as Record<
			string,
			unknown
		>;
		ctrl["action"] = options.action;
		writeFileSync(releaseCtrlPath, `${JSON.stringify(ctrl, null, "\t")}\n`);
	}

	return { previousVersion, nextVersion };
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	let versionArg = "patch";
	let note: string | undefined;
	let action: string | undefined;

	for (const arg of args) {
		if (arg.startsWith("--note=")) {
			note = arg.slice("--note=".length).replace(/^["']|["']$/g, "");
		} else if (arg.startsWith("--action=")) {
			action = arg.slice("--action=".length).trim();
		} else if (!arg.startsWith("-")) {
			versionArg = arg;
		}
	}

	const { previousVersion, nextVersion } = bumpProjectVersion({
		targetVersion: versionArg,
		note,
		action,
	});

	console.log(
		`[Bump] Updated version ${previousVersion} -> ${nextVersion} across package.json, electrobun.config.ts, InstallerStub.cs, and CHANGELOG.md${action ? ` (release-control action: ${action})` : ""}.`,
	);
}

