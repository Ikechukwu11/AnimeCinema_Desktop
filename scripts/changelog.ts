import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Extracts the markdown section for a specific version (or the latest version)
 * from `CHANGELOG.md`.
 */
export function extractChangelogForVersion(
	version?: string,
	changelogPath = join(process.cwd(), "CHANGELOG.md"),
): { version: string; date: string | null; notes: string } | null {
	if (!existsSync(changelogPath)) return null;

	const raw = readFileSync(changelogPath, "utf-8").replace(/\r\n/g, "\n");
	const headingRegex = /^##\s+\[?v?([0-9]+\.[0-9]+\.[0-9]+[^\]]*)\]?(?:\s*-\s*(\S+))?/gm;

	const matches: Array<{
		version: string;
		date: string | null;
		startIndex: number;
		contentStart: number;
	}> = [];

	let match: RegExpExecArray | null;
	while ((match = headingRegex.exec(raw)) !== null) {
		matches.push({
			version: (match[1] || "").trim(),
			date: match[2] ? match[2].trim() : null,
			startIndex: match.index,
			contentStart: match.index + match[0].length,
		});
	}

	if (matches.length === 0) return null;

	const cleanTarget = version ? version.replace(/^v/i, "").trim() : "";
	const targetIdx = cleanTarget
		? matches.findIndex((m) => m.version === cleanTarget)
		: 0;
	const pickedIdx = targetIdx >= 0 ? targetIdx : 0;
	const picked = matches[pickedIdx]!;
	const nextHeading = matches[pickedIdx + 1];

	const sliceEnd = nextHeading ? nextHeading.startIndex : raw.length;
	const notes = raw
		.slice(picked.contentStart, sliceEnd)
		.replace(/^---\s*$/gm, "")
		.trim();

	return {
		version: picked.version,
		date: picked.date,
		notes,
	};
}

if (import.meta.main) {
	const argVer = process.argv[2];
	const outFile = process.argv[3];
	const entry = extractChangelogForVersion(argVer);
	if (entry) {
		if (outFile) {
			await Bun.write(outFile, entry.notes);
		} else {
			console.log(entry.notes);
		}
	}
}

