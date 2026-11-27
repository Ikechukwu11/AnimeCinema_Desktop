// @hutch cli=0.30.0 cottontail=0.7.3
export default {
	scripts: {
		install: ["hutch", "install", "--frozen-lockfile"],
		start: ["hutch", "electrobun", "dev"],
		dev: ["hutch", "electrobun", "dev", "--watch"],
		bump: ["bun", "scripts/bump-version.ts"],
		"build:dev": ["hutch", "electrobun", "build", "--env=dev"],
		"build:canary": ["bun", "scripts/release.ts", "canary"],
		build: ["bun", "scripts/release.ts", "stable"],
		release: ["bun", "scripts/release.ts", "stable"],
	},
	electrobun: {
		version: "2.0.7",
	},
};
