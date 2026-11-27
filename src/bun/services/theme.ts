import type {
	ColorScheme,
	ThemePreset,
	ThemeState,
	ThemeTokens,
} from "../../shared/rpc";

export const THEME_PRESETS: Record<string, ThemePreset> = {
	crimson_noir: {
		key: "crimson_noir",
		label: "Crimson Noir",
		light: {
			primary: "#D91A2A",
			"on-primary": "#FFFFFF",
			secondary: "#27272A",
			"on-secondary": "#FFFFFF",
			surface: "#F4F4F5",
			"on-surface": "#18181B",
			background: "#FAFAFA",
			"on-background": "#18181B",
			"surface-variant": "#E4E4E7",
			"on-surface-variant": "#52525B",
			outline: "#D4D4D8",
			destructive: "#DC2626",
			"on-destructive": "#FFFFFF",
			accent: "#D97706",
			"on-accent": "#FFFFFF",
		},
		dark: {
			primary: "#E5192E",
			"on-primary": "#FFFFFF",
			secondary: "#991B1B",
			"on-secondary": "#FFFFFF",
			surface: "#121316",
			"on-surface": "#F4F4F5",
			background: "#0B0C0E",
			"on-background": "#F4F4F5",
			"surface-variant": "#1C1E23",
			"on-surface-variant": "#A1A1AA",
			outline: "#272A30",
			destructive: "#EF4444",
			"on-destructive": "#111827",
			accent: "#F59E0B",
			"on-accent": "#111827",
		},
	},
	eva_01: {
		key: "eva_01",
		label: "Eva Unit-01",
		light: {
			primary: "#6D28D9",
			"on-primary": "#FFFFFF",
			secondary: "#4D7C0F",
			"on-secondary": "#FFFFFF",
			surface: "#F5F3F7",
			"on-surface": "#1C1924",
			background: "#FAF9FC",
			"on-background": "#1C1924",
			"surface-variant": "#E9E5F0",
			"on-surface-variant": "#575266",
			outline: "#D6CFE2",
			destructive: "#DC2626",
			"on-destructive": "#FFFFFF",
			accent: "#65A30D",
			"on-accent": "#FFFFFF",
		},
		dark: {
			primary: "#8B5CF6",
			"on-primary": "#FFFFFF",
			secondary: "#65A30D",
			"on-secondary": "#0B0D10",
			surface: "#15131C",
			"on-surface": "#F3F1F8",
			background: "#0D0B12",
			"on-background": "#F3F1F8",
			"surface-variant": "#201D2B",
			"on-surface-variant": "#A8A1B8",
			outline: "#2E293D",
			destructive: "#EF4444",
			"on-destructive": "#111827",
			accent: "#84CC16",
			"on-accent": "#0B0D10",
		},
	},
	gojo_infinity: {
		key: "gojo_infinity",
		label: "Gojo Infinity",
		light: {
			primary: "#0284C7",
			"on-primary": "#FFFFFF",
			secondary: "#4F46E5",
			"on-secondary": "#FFFFFF",
			surface: "#F1F5F9",
			"on-surface": "#0F172A",
			background: "#F8FAFC",
			"on-background": "#0F172A",
			"surface-variant": "#E2E8F0",
			"on-surface-variant": "#475569",
			outline: "#CBD5E1",
			destructive: "#DC2626",
			"on-destructive": "#FFFFFF",
			accent: "#7C3AED",
			"on-accent": "#FFFFFF",
		},
		dark: {
			primary: "#38BDF8",
			"on-primary": "#082F49",
			secondary: "#6366F1",
			"on-secondary": "#FFFFFF",
			surface: "#111622",
			"on-surface": "#F1F5F9",
			background: "#0A0E17",
			"on-background": "#F1F5F9",
			"surface-variant": "#1A2233",
			"on-surface-variant": "#94A3B8",
			outline: "#263147",
			destructive: "#EF4444",
			"on-destructive": "#111827",
			accent: "#A855F7",
			"on-accent": "#FFFFFF",
		},
	},
	miku_cyber: {
		key: "miku_cyber",
		label: "Miku Cyber",
		light: {
			primary: "#0D9488",
			"on-primary": "#FFFFFF",
			secondary: "#DB2777",
			"on-secondary": "#FFFFFF",
			surface: "#F1F6F6",
			"on-surface": "#122121",
			background: "#F8FAFA",
			"on-background": "#122121",
			"surface-variant": "#E1ECEB",
			"on-surface-variant": "#486361",
			outline: "#C8DAD9",
			destructive: "#DC2626",
			"on-destructive": "#FFFFFF",
			accent: "#E11D48",
			"on-accent": "#FFFFFF",
		},
		dark: {
			primary: "#14B8A6",
			"on-primary": "#042F2E",
			secondary: "#EC4899",
			"on-secondary": "#FFFFFF",
			surface: "#11181A",
			"on-surface": "#F0F7F7",
			background: "#0A0F11",
			"on-background": "#F0F7F7",
			"surface-variant": "#1A2427",
			"on-surface-variant": "#96ABA9",
			outline: "#263538",
			destructive: "#EF4444",
			"on-destructive": "#111827",
			accent: "#F43F5E",
			"on-accent": "#FFFFFF",
		},
	},
	super_saiyan: {
		key: "super_saiyan",
		label: "Super Saiyan",
		light: {
			primary: "#D97706",
			"on-primary": "#FFFFFF",
			secondary: "#1D4ED8",
			"on-secondary": "#FFFFFF",
			surface: "#F6F4EF",
			"on-surface": "#1F1B14",
			background: "#FBF9F5",
			"on-background": "#1F1B14",
			"surface-variant": "#EAE5DC",
			"on-surface-variant": "#615A4C",
			outline: "#D8D0C2",
			destructive: "#DC2626",
			"on-destructive": "#FFFFFF",
			accent: "#0284C7",
			"on-accent": "#FFFFFF",
		},
		dark: {
			primary: "#F59E0B",
			"on-primary": "#18140B",
			secondary: "#2563EB",
			"on-secondary": "#FFFFFF",
			surface: "#171511",
			"on-surface": "#F7F5F0",
			background: "#0E0D0A",
			"on-background": "#F7F5F0",
			"surface-variant": "#232019",
			"on-surface-variant": "#ABA393",
			outline: "#332E24",
			destructive: "#EF4444",
			"on-destructive": "#111827",
			accent: "#38BDF8",
			"on-accent": "#082F49",
		},
	},
	sakura_bloom: {
		key: "sakura_bloom",
		label: "Sakura Bloom",
		light: {
			primary: "#DB2777",
			"on-primary": "#FFFFFF",
			secondary: "#7E22CE",
			"on-secondary": "#FFFFFF",
			surface: "#F7F2F5",
			"on-surface": "#24171E",
			background: "#FCF9FB",
			"on-background": "#24171E",
			"surface-variant": "#EDE3E8",
			"on-surface-variant": "#66525C",
			outline: "#DBCBD4",
			destructive: "#DC2626",
			"on-destructive": "#FFFFFF",
			accent: "#E11D48",
			"on-accent": "#FFFFFF",
		},
		dark: {
			primary: "#EC4899",
			"on-primary": "#FFFFFF",
			secondary: "#9333EA",
			"on-secondary": "#FFFFFF",
			surface: "#181317",
			"on-surface": "#F7F0F4",
			background: "#100C0F",
			"on-background": "#F7F0F4",
			"surface-variant": "#251D23",
			"on-surface-variant": "#B09EA9",
			outline: "#362B33",
			destructive: "#EF4444",
			"on-destructive": "#111827",
			accent: "#F472B6",
			"on-accent": "#190A14",
		},
	},
	emerald_forest: {
		key: "emerald_forest",
		label: "Emerald Forest",
		light: {
			primary: "#059669",
			"on-primary": "#FFFFFF",
			secondary: "#0F766E",
			"on-secondary": "#FFFFFF",
			surface: "#F1F6F3",
			"on-surface": "#12211A",
			background: "#F8FBF9",
			"on-background": "#12211A",
			"surface-variant": "#E1ECE6",
			"on-surface-variant": "#496356",
			outline: "#C8DBD1",
			destructive: "#DC2626",
			"on-destructive": "#FFFFFF",
			accent: "#D97706",
			"on-accent": "#FFFFFF",
		},
		dark: {
			primary: "#10B981",
			"on-primary": "#022C22",
			secondary: "#059669",
			"on-secondary": "#FFFFFF",
			surface: "#111815",
			"on-surface": "#EFF7F3",
			background: "#0A0F0D",
			"on-background": "#EFF7F3",
			"surface-variant": "#19241F",
			"on-surface-variant": "#95AB9F",
			outline: "#25362E",
			destructive: "#EF4444",
			"on-destructive": "#111827",
			accent: "#34D399",
			"on-accent": "#022C22",
		},
	},
	shonen_flame: {
		key: "shonen_flame",
		label: "Shonen Flame",
		light: {
			primary: "#EA580C",
			"on-primary": "#FFFFFF",
			secondary: "#B91C1C",
			"on-secondary": "#FFFFFF",
			surface: "#F7F3F0",
			"on-surface": "#241914",
			background: "#FCF9F7",
			"on-background": "#241914",
			"surface-variant": "#ECE4DF",
			"on-surface-variant": "#66554B",
			outline: "#DBD0C8",
			destructive: "#B91C1C",
			"on-destructive": "#FFFFFF",
			accent: "#D97706",
			"on-accent": "#FFFFFF",
		},
		dark: {
			primary: "#F97316",
			"on-primary": "#FFFFFF",
			secondary: "#DC2626",
			"on-secondary": "#FFFFFF",
			surface: "#181311",
			"on-surface": "#F7F2EF",
			background: "#100C0A",
			"on-background": "#F7F2EF",
			"surface-variant": "#251D19",
			"on-surface-variant": "#B09F95",
			outline: "#362B25",
			destructive: "#EF4444",
			"on-destructive": "#111827",
			accent: "#FBBF24",
			"on-accent": "#160B06",
		},
	},
	synthwave_84: {
		key: "synthwave_84",
		label: "Synthwave 84",
		light: {
			primary: "#E11D48",
			"on-primary": "#FFFFFF",
			secondary: "#6D28D9",
			"on-secondary": "#FFFFFF",
			surface: "#F4F2F8",
			"on-surface": "#1C1726",
			background: "#FAF8FC",
			"on-background": "#1C1726",
			"surface-variant": "#E7E3F0",
			"on-surface-variant": "#5A526B",
			outline: "#D5CEE3",
			destructive: "#DC2626",
			"on-destructive": "#FFFFFF",
			accent: "#0891B2",
			"on-accent": "#FFFFFF",
		},
		dark: {
			primary: "#F43F5E",
			"on-primary": "#FFFFFF",
			secondary: "#7C3AED",
			"on-secondary": "#FFFFFF",
			surface: "#15121D",
			"on-surface": "#F5F2F8",
			background: "#0D0B13",
			"on-background": "#F5F2F8",
			"surface-variant": "#211C2D",
			"on-surface-variant": "#A79FB8",
			outline: "#302840",
			destructive: "#EF4444",
			"on-destructive": "#111827",
			accent: "#22D3EE",
			"on-accent": "#083344",
		},
	},
	akira_neo: {
		key: "akira_neo",
		label: "Neo-Tokyo 88",
		light: {
			primary: "#DC2626",
			"on-primary": "#FFFFFF",
			secondary: "#0284C7",
			"on-secondary": "#FFFFFF",
			surface: "#F3F4F6",
			"on-surface": "#111827",
			background: "#F9FAFB",
			"on-background": "#111827",
			"surface-variant": "#E5E7EB",
			"on-surface-variant": "#4B5563",
			outline: "#D1D5DB",
			destructive: "#B91C1C",
			"on-destructive": "#FFFFFF",
			accent: "#EAB308",
			"on-accent": "#111827",
		},
		dark: {
			primary: "#EF233C",
			"on-primary": "#FFFFFF",
			secondary: "#0096C7",
			"on-secondary": "#FFFFFF",
			surface: "#12151B",
			"on-surface": "#EDF2F4",
			background: "#0A0C10",
			"on-background": "#EDF2F4",
			"surface-variant": "#1B2029",
			"on-surface-variant": "#949BA6",
			outline: "#282F3C",
			destructive: "#EF4444",
			"on-destructive": "#111827",
			accent: "#FFB703",
			"on-accent": "#0A0C10",
		},
	},
	edgerunner_gold: {
		key: "edgerunner_gold",
		label: "Edgerunner",
		light: {
			primary: "#CA8A04",
			"on-primary": "#FFFFFF",
			secondary: "#0891B2",
			"on-secondary": "#FFFFFF",
			surface: "#F4F4F2",
			"on-surface": "#181816",
			background: "#FAFAF8",
			"on-background": "#181816",
			"surface-variant": "#E6E6E1",
			"on-surface-variant": "#575751",
			outline: "#D4D4CE",
			destructive: "#DC2626",
			"on-destructive": "#FFFFFF",
			accent: "#06B6D4",
			"on-accent": "#FFFFFF",
		},
		dark: {
			primary: "#FCEE09",
			"on-primary": "#0B0C0E",
			secondary: "#00F0FF",
			"on-secondary": "#0B0C0E",
			surface: "#131519",
			"on-surface": "#F3F4F6",
			background: "#0B0C0E",
			"on-background": "#F3F4F6",
			"surface-variant": "#1D2026",
			"on-surface-variant": "#9CA3AF",
			outline: "#2B303A",
			destructive: "#FF2A6D",
			"on-destructive": "#FFFFFF",
			accent: "#00F0FF",
			"on-accent": "#0B0C0E",
		},
	},
	bebop_jazz: {
		key: "bebop_jazz",
		label: "Bebop Brass",
		light: {
			primary: "#B45309",
			"on-primary": "#FFFFFF",
			secondary: "#1E3A8A",
			"on-secondary": "#FFFFFF",
			surface: "#F5F2EB",
			"on-surface": "#1C1917",
			background: "#FAF8F4",
			"on-background": "#1C1917",
			"surface-variant": "#E7E1D6",
			"on-surface-variant": "#57534E",
			outline: "#D6CEC0",
			destructive: "#DC2626",
			"on-destructive": "#FFFFFF",
			accent: "#0F766E",
			"on-accent": "#FFFFFF",
		},
		dark: {
			primary: "#D97706",
			"on-primary": "#FFFFFF",
			secondary: "#3B82F6",
			"on-secondary": "#FFFFFF",
			surface: "#171513",
			"on-surface": "#F5F2EB",
			background: "#0F0E0C",
			"on-background": "#F5F2EB",
			"surface-variant": "#23201C",
			"on-surface-variant": "#A8A29E",
			outline: "#332E29",
			destructive: "#EF4444",
			"on-destructive": "#111827",
			accent: "#F59E0B",
			"on-accent": "#171513",
		},
	},
	ghibli_meadow: {
		key: "ghibli_meadow",
		label: "Ghibli Meadow",
		light: {
			primary: "#2E7D5B",
			"on-primary": "#FFFFFF",
			secondary: "#0369A1",
			"on-secondary": "#FFFFFF",
			surface: "#F4F3EE",
			"on-surface": "#1E2420",
			background: "#FAF9F5",
			"on-background": "#1E2420",
			"surface-variant": "#E5E4DC",
			"on-surface-variant": "#525E56",
			outline: "#D2D1C7",
			destructive: "#DC2626",
			"on-destructive": "#FFFFFF",
			accent: "#D97706",
			"on-accent": "#FFFFFF",
		},
		dark: {
			primary: "#40916C",
			"on-primary": "#FFFFFF",
			secondary: "#38BDF8",
			"on-secondary": "#082F49",
			surface: "#131816",
			"on-surface": "#F1F3EE",
			background: "#0B0E0D",
			"on-background": "#F1F3EE",
			"surface-variant": "#1C2421",
			"on-surface-variant": "#9BA8A1",
			outline: "#293530",
			destructive: "#EF4444",
			"on-destructive": "#111827",
			accent: "#E9C46A",
			"on-accent": "#131816",
		},
	},
	obsidian_oled: {
		key: "obsidian_oled",
		label: "Obsidian Studio",
		light: {
			primary: "#18181B",
			"on-primary": "#FFFFFF",
			secondary: "#3F3F46",
			"on-secondary": "#FFFFFF",
			surface: "#F4F4F5",
			"on-surface": "#09090B",
			background: "#FFFFFF",
			"on-background": "#09090B",
			"surface-variant": "#E4E4E7",
			"on-surface-variant": "#52525B",
			outline: "#D4D4D8",
			destructive: "#DC2626",
			"on-destructive": "#FFFFFF",
			accent: "#2563EB",
			"on-accent": "#FFFFFF",
		},
		dark: {
			primary: "#F4F4F5",
			"on-primary": "#09090B",
			secondary: "#52525B",
			"on-secondary": "#FFFFFF",
			surface: "#0C0C0E",
			"on-surface": "#FAFAFA",
			background: "#000000",
			"on-background": "#FAFAFA",
			"surface-variant": "#16161A",
			"on-surface-variant": "#A1A1AA",
			outline: "#232329",
			destructive: "#EF4444",
			"on-destructive": "#111827",
			accent: "#60A5FA",
			"on-accent": "#09090B",
		},
	},
};

export function hslToHex(h: number, s: number, l: number): string {
	const hue = ((h % 360) + 360) % 360;
	const sat = s / 100;
	const light = l / 100;
	const c = (1 - Math.abs(2 * light - 1)) * sat;
	const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
	const m = light - c / 2;

	let r = 0;
	let g = 0;
	let b = 0;
	if (hue < 60) {
		[r, g, b] = [c, x, 0];
	} else if (hue < 120) {
		[r, g, b] = [x, c, 0];
	} else if (hue < 180) {
		[r, g, b] = [0, c, x];
	} else if (hue < 240) {
		[r, g, b] = [0, x, c];
	} else if (hue < 300) {
		[r, g, b] = [x, 0, c];
	} else {
		[r, g, b] = [c, 0, x];
	}

	const toHex = (v: number) =>
		Math.round((v + m) * 255)
			.toString(16)
			.padStart(2, "0")
			.toUpperCase();

	return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

const presetKeys = Object.keys(THEME_PRESETS);

export function pickRandomPresetKey(): string {
	return presetKeys[Math.floor(Math.random() * presetKeys.length)] ?? "crimson_noir";
}

export function resolveThemeState(
	mode: string,
	scheme: ColorScheme,
	sessionRandomKey?: string,
): ThemeState {
	const base = THEME_PRESETS["crimson_noir"]!;
	let activeKey = mode;
	let label = "";
	let light: ThemeTokens;
	let dark: ThemeTokens;

	if (mode === "rgb_cycle") {
		const hue = (Math.floor(Date.now() / 1000) * 18) % 360;
		const primary = hslToHex(hue, 85, 52);
		const accent = hslToHex((hue + 45) % 360, 90, 58);
		activeKey = "rgb_cycle";
		label = "Live RGB Cycle";
		light = { ...base.light, primary, accent };
		dark = { ...base.dark, primary, accent };
	} else if (mode === "random" || !(mode in THEME_PRESETS)) {
		const picked =
			sessionRandomKey && sessionRandomKey in THEME_PRESETS
				? sessionRandomKey
				: pickRandomPresetKey();
		const preset = THEME_PRESETS[picked] ?? base;
		activeKey = preset.key;
		label = preset.label;
		light = preset.light;
		dark = preset.dark;
	} else {
		const preset = THEME_PRESETS[mode] ?? base;
		activeKey = preset.key;
		label = preset.label;
		light = preset.light;
		dark = preset.dark;
	}

	return {
		mode,
		scheme,
		activeKey,
		label,
		tokens: scheme === "light" ? light : dark,
		light,
		dark,
	};
}

