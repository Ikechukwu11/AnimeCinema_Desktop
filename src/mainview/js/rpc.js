import { Electroview } from "electrobun/view";

const otaListeners = new Set();

const rpc = Electroview.defineRPC({
	maxRequestTime: 30000,
	handlers: {
		requests: {},
		messages: {
			otaStateChanged: (state) => {
				for (const fn of otaListeners) {
					try {
						fn(state);
					} catch {
						// ignore listener error
					}
				}
			},
		},
	},
});

export function onOtaStateChanged(listener) {
	otaListeners.add(listener);
	return () => otaListeners.delete(listener);
}

export const electroview = new Electroview({ rpc });

function req(method, params) {
	return electroview.rpc.request[method](params);
}

export const api = {
	getCachedHomeBundle: () => req("getCachedHomeBundle"),
	getHomeBundle: (perPage = 12) => req("getHomeBundle", { perPage }),
	searchAnime: (params) => req("searchAnime", params),
	getCachedDetails: (id) => req("getCachedDetails", { id }),
	getAnimeDetails: (id) => req("getAnimeDetails", { id }),
	getEpisodes: (anilistId) => req("getEpisodes", { anilistId }),
	getContinueWatching: (limit = 10) => req("getContinueWatching", { limit }),
	getWatchlist: (status = "all") => req("getWatchlist", { status }),
	getWatchlistEntry: (animeId) => req("getWatchlistEntry", { animeId }),
	saveWatchlistStatus: (payload) => req("saveWatchlistStatus", payload),
	removeWatchlistItem: (animeId) => req("removeWatchlistItem", { animeId }),
	getWatchHistory: (limit = 100) => req("getWatchHistory", { limit }),
	getEpisodeResume: (animeId, episode) => req("getEpisodeResume", { animeId, episode }),
	recordWatchProgress: (payload) => req("recordWatchProgress", payload),
	removeHistoryItem: (id) => req("removeHistoryItem", { id }),
	clearWatchHistory: () => req("clearWatchHistory"),
	buildStreamEmbed: (payload) => req("buildStreamEmbed", payload),
	getPreferences: () => req("getPreferences"),
	setPreference: (key, value) => req("setPreference", { key, value }),
	getThemeState: () => req("getThemeState"),
	setThemeMode: (mode) => req("setThemeMode", { mode }),
	setColorScheme: (scheme) => req("setColorScheme", { scheme }),
	clearApiCache: () => req("clearApiCache"),
	getLibraryStats: () => req("getLibraryStats"),
	getCatalogConstants: () => req("getCatalogConstants"),
	toggleFullscreen: (force) =>
		req("toggleFullscreen", typeof force === "boolean" ? { force } : undefined),
	playerCommand: (command) => req("playerCommand", { command }),
	windowControl: (action) => req("windowControl", { action }),
	getOtaState: () => req("getOtaState"),
	checkForOtaUpdate: (params) => req("checkForOtaUpdate", params),
	downloadOtaUpdate: () => req("downloadOtaUpdate"),
	applyOtaUpdateNow: () => req("applyOtaUpdateNow"),
	deferOtaUpdateToClose: (defer) => req("deferOtaUpdateToClose", { defer }),
};

export function escapeHtml(str) {
	return String(str ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

export function stripHtml(html) {
	if (!html) return "";
	const tmp = document.createElement("div");
	tmp.innerHTML = String(html);
	return (tmp.textContent || tmp.innerText || "").replace(/\s+/g, " ").trim();
}

export function getAnimeTitle(anime) {
	if (!anime) return "Untitled Anime";
	return anime.title?.english || anime.title?.romaji || anime.title?.native || `Anime #${anime.id ?? ""}`;
}

export function getAnimeCover(anime, preferLarge = false) {
	if (!anime) return "";
	if (preferLarge) {
		return anime.coverImage?.extraLarge || anime.coverImage?.large || "";
	}
	return anime.coverImage?.large || anime.coverImage?.extraLarge || "";
}

export function showToast(message, durationMs = 3000) {
	const root = document.getElementById("toast-root");
	if (!root) return;
	const toast = document.createElement("div");
	toast.className = "toast";
	toast.textContent = message;
	root.appendChild(toast);
	setTimeout(() => {
		toast.remove();
	}, durationMs);
}

let activeModalCleanup = null;

export function closeModal() {
	const root = document.getElementById("modal-root");
	if (!root) return;
	root.classList.add("hidden");
	root.setAttribute("aria-hidden", "true");
	root.innerHTML = "";
	// Restore any hidden <electrobun-webview> player overlays
	document.querySelectorAll("electrobun-webview").forEach((wv) => {
		if (typeof wv.toggleHidden === "function") {
			wv.toggleHidden(false);
		}
	});
	if (typeof activeModalCleanup === "function") {
		activeModalCleanup();
		activeModalCleanup = null;
	}
}

export function openModal(html, onMount) {
	const root = document.getElementById("modal-root");
	if (!root) return;

	// Hide native WebView2 HWND overlays so modal sits cleanly above the player
	document.querySelectorAll("electrobun-webview").forEach((wv) => {
		if (typeof wv.toggleHidden === "function") {
			wv.toggleHidden(true);
		}
	});

	root.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true">${html}</div>`;
	root.classList.remove("hidden");
	root.setAttribute("aria-hidden", "false");

	const onBackdropClick = (e) => {
		if (e.target === root) {
			closeModal();
		}
	};
	root.addEventListener("click", onBackdropClick);
	activeModalCleanup = () => root.removeEventListener("click", onBackdropClick);

	if (typeof onMount === "function") {
		onMount(root.querySelector(".modal-card"));
	}
}

