import type { ElectrobunConfig } from "electrobun";

export default {
	app: {
		name: "AnimeCinema",
		identifier: "com.animecinema.desktop",
		version: "1.0.2",
		description: "Desktop anime discovery, tracking, and streaming client",
	},
	build: {
		mainProcess: "bun",
		bun: {
			entrypoint: "src/bun/index.ts",
		},
		views: {
			mainview: {
				entrypoint: "src/mainview/main.js",
			},
		},
		copy: {
			"src/mainview/index.html": "views/mainview/index.html",
			"src/mainview/styles": "views/mainview/styles",
			"src/mainview/assets": "views/mainview/assets",
		},
		mac: {
			bundleCEF: false,
		},
		linux: {
			bundleCEF: false,
			icon: "assets/icon.png",
		},
		win: {
			bundleCEF: false,
			icon: "assets/icon.ico",
		},
	},
	release: {
		baseUrl: "https://github.com/Ikechukwu11/AnimeCinema_Desktop/releases/latest/download",
		generatePatch: false,
	},
	scripts: {
		preBuild: "scripts/ensure-artifacts.ts",
		postBuild: "scripts/patch-windows-exe.ts",
		postWrap: "scripts/patch-windows-exe.ts",
	},
	runtime: {
		exitOnLastWindowClosed: true,
	},
} satisfies ElectrobunConfig;
