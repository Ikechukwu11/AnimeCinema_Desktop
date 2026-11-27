import { api } from "./rpc.js";
import { icon } from "./icons.js";

let rgbCycleTimer = null;
let currentThemeState = null;

function hslToHex(h, s, l) {
	const hue = ((h % 360) + 360) % 360;
	const sat = s / 100;
	const light = l / 100;
	const c = (1 - Math.abs(2 * light - 1)) * sat;
	const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
	const m = light - c / 2;
	let r = 0;
	let g = 0;
	let b = 0;
	if (hue < 60) [r, g, b] = [c, x, 0];
	else if (hue < 120) [r, g, b] = [x, c, 0];
	else if (hue < 180) [r, g, b] = [0, c, x];
	else if (hue < 240) [r, g, b] = [0, x, c];
	else if (hue < 300) [r, g, b] = [x, 0, c];
	else [r, g, b] = [c, 0, x];
	const toHex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, "0").toUpperCase();
	return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function applyThemeTokens(themeState) {
	currentThemeState = themeState;
	const root = document.documentElement;
	root.setAttribute("data-scheme", themeState.scheme);

	const tokens = themeState.tokens || {};
	for (const [key, value] of Object.entries(tokens)) {
		root.style.setProperty(`--theme-${key}`, value);
	}

	const labelEl = document.getElementById("sidebar-theme-label");
	if (labelEl) {
		labelEl.textContent = themeState.label || "Crimson Noir";
	}

	const toggleBtn = document.getElementById("scheme-toggle-btn");
	if (toggleBtn) {
		toggleBtn.innerHTML = themeState.scheme === "dark" ? icon("sun") : icon("moon");
	}

	if (rgbCycleTimer) {
		clearInterval(rgbCycleTimer);
		rgbCycleTimer = null;
	}

	if (themeState.mode === "rgb_cycle") {
		rgbCycleTimer = setInterval(() => {
			const hue = (Math.floor(Date.now() / 1000) * 18) % 360;
			root.style.setProperty("--theme-primary", hslToHex(hue, 85, 52));
			root.style.setProperty("--theme-accent", hslToHex((hue + 45) % 360, 90, 58));
		}, 1000);
	}
}

export function getCurrentThemeState() {
	return currentThemeState;
}

export async function initTheme() {
	const state = await api.getThemeState();
	applyThemeTokens(state);
	return state;
}

export async function toggleColorScheme() {
	const nextScheme = currentThemeState?.scheme === "dark" ? "light" : "dark";
	const state = await api.setColorScheme(nextScheme);
	applyThemeTokens(state);
	return state;
}

export async function setThemeMode(mode) {
	const state = await api.setThemeMode(mode);
	applyThemeTokens(state);
	return state;
}

