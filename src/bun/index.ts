import {
	BrowserView,
	BrowserWindow,
	Updater,
	Utils,
} from "electrobun/main";
import electrobunEvents from "electrobun/main/events";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { AnimeCinemaRPC, ColorScheme, WatchlistStatus } from "../shared/rpc";
import { createDatabase } from "./db";
import {
	LocalSqliteUserDataRepository,
	WATCHLIST_STATUSES,
} from "./repositories/userData";
import {
	ANILIST_FORMATS,
	ANILIST_GENRES,
	ANILIST_SORTS,
	AniListService,
} from "./services/anilist";
import { AniZipService } from "./services/anizip";
import { OtaUpdaterService } from "./services/otaUpdater";
import {
	AD_KEYWORDS,
	ALLOWED_STREAM_HOSTS,
	STREAM_PROVIDERS,
	buildNavigationRules,
	buildStreamEmbed,
	normalizeProvider,
	normalizeTrack,
} from "./services/streamProvider";
import {
	THEME_PRESETS,
	pickRandomPresetKey,
	resolveThemeState,
} from "./services/theme";
import { startPlayerServer } from "./playerServer";

function resolvePortableDataDir(): string | null {
	try {
		const envDir = process.env["ANIMECINEMA_PORTABLE_DIR"]?.trim();
		if (envDir) {
			mkdirSync(envDir, { recursive: true });
			return envDir;
		}
		const exeDir = dirname(process.execPath);
		const rootCandidates = [exeDir, resolve(exeDir, "..")];
		for (const root of rootCandidates) {
			if (
				existsSync(join(root, "portable.txt")) ||
				existsSync(join(root, ".portable")) ||
				existsSync(join(root, "data", "portable.txt"))
			) {
				const dataDir = join(root, "data");
				mkdirSync(dataDir, { recursive: true });
				return dataDir;
			}
		}
	} catch {
		// fall back to system userData path
	}
	return null;
}

const portableDataDir = resolvePortableDataDir();

const dbPath = (() => {
	if (portableDataDir) {
		return join(portableDataDir, "animecinema.db");
	}
	try {
		if (Utils.paths.userData) {
			return join(Utils.paths.userData, "animecinema.db");
		}
	} catch {
		// fallback to default local path
	}
	return undefined;
})();

const dbCtx = createDatabase(dbPath);
const repo = new LocalSqliteUserDataRepository(dbCtx);
const anilist = new AniListService(dbCtx);
const anizip = new AniZipService(dbCtx);
const sessionRandomThemeKey = pickRandomPresetKey();

const appRootDir = (() => {
	const exeDir = dirname(process.execPath);
	const parentDir = resolve(exeDir, "..");
	if (existsSync(join(parentDir, "Resources"))) {
		return parentDir;
	}
	return process.cwd();
})();

const otaStagingDir = join(
	portableDataDir ?? Utils.paths.userData ?? process.cwd(),
	"ota-staging",
);

const otaUpdater = new OtaUpdaterService({
	appRootDir,
	stagingDir: otaStagingDir,
	isPortable: Boolean(portableDataDir),
	getFeedUrl: () => repo.getPreferences().otaFeedUrl,
	getAutoDownload: () => repo.getPreferences().autoDownloadUpdates,
	getAutoApplyOnClose: () => repo.getPreferences().autoApplyOnClose,
	nativeUpdater: Updater,
	onStateChange: (nextState) => {
		try {
			mainWindow?.webview?.rpc?.send.otaStateChanged(nextState);
		} catch {
			// webview not ready yet
		}
	},
	onQuitAndRestart: () => {
		try {
			Utils.quit();
		} catch {
			process.exit(0);
		}
	},
});

const playerServer = startPlayerServer({
	onProgress: (payload) => {
		const cachedDetails = anilist.getCachedDetails(payload.animeId);
		const title =
			cachedDetails?.title?.english ?? cachedDetails?.title?.romaji ?? null;
		const coverImage =
			cachedDetails?.coverImage?.extraLarge ??
			cachedDetails?.coverImage?.large ??
			null;
		repo.recordWatchProgress({
			animeId: payload.animeId,
			episode: payload.episode,
			currentTime: payload.currentTime,
			duration: payload.duration,
			provider: payload.provider,
			track: payload.track,
			title,
			coverImage,
		});
	},
});
console.log(`[AnimeCinema] Player server listening on ${playerServer.baseUrl}`);

// Enforce navigation lock on sandboxed player <electrobun-webview> tags
BrowserView.on("created", (view) => {
	if (!view.sandbox) return;
	view.setNavigationRules(buildNavigationRules(playerServer.baseUrl));
});

const rpc = BrowserView.defineRPC<AnimeCinemaRPC>({
	handlers: {
		requests: {
			getCachedHomeBundle: () => {
				return anilist.getCachedHomeBundle();
			},
			getHomeBundle: async (params) => {
				return await anilist.getHomeBundle(params?.perPage ?? 12);
			},
			searchAnime: async (params) => {
				return await anilist.search(params ?? {});
			},
			getCachedDetails: ({ id }) => {
				return anilist.getCachedDetails(id);
			},
			getAnimeDetails: async ({ id }) => {
				const details = await anilist.getDetails(id);
				if (details) {
					const title =
						details.title?.english ?? details.title?.romaji ?? null;
					const cover =
						details.coverImage?.extraLarge ??
						details.coverImage?.large ??
						null;
					repo.syncHistoryMetadata(id, title, cover);
				}
				return details;
			},
			getEpisodes: async ({ anilistId }) => {
				return await anizip.getEpisodes(anilistId);
			},
			getContinueWatching: (params) => {
				return repo.getContinueWatching(params?.limit ?? 10);
			},
			getWatchlist: (params) => {
				return repo.getWatchlist(params?.status);
			},
			getWatchlistEntry: ({ animeId }) => {
				return repo.getWatchlistEntry(animeId);
			},
			saveWatchlistStatus: ({ animeId, title, coverImage, status }) => {
				return repo.saveWatchlistStatus({
					animeId,
					title,
					coverImage,
					status: status as WatchlistStatus,
				});
			},
			removeWatchlistItem: ({ animeId }) => {
				return { ok: repo.removeWatchlistItem(animeId) };
			},
			getWatchHistory: (params) => {
				return repo.getWatchHistory(params?.limit ?? 100);
			},
			getEpisodeResume: ({ animeId, episode }) => {
				return repo.getEpisodeResume(animeId, episode);
			},
			recordWatchProgress: (params) => {
				return repo.recordWatchProgress(params);
			},
			removeHistoryItem: ({ id }) => {
				return { ok: repo.removeHistoryItem(id) };
			},
			clearWatchHistory: () => {
				repo.clearWatchHistory();
				return { ok: true };
			},
			buildStreamEmbed: ({
				animeId,
				episode,
				provider,
				track,
				forceReloadToken,
			}) => {
				const prefs = repo.getPreferences();
				const activeProvider = provider
					? normalizeProvider(provider)
					: prefs.defaultProvider;
				const activeTrack = track
					? normalizeTrack(track)
					: prefs.defaultTrack;
				const resume = repo.getEpisodeResume(animeId, episode);

				const embed = buildStreamEmbed({
					animeId,
					episode,
					provider: activeProvider,
					track: activeTrack,
					resumeSeconds: resume?.resumeSeconds ?? 0,
					autoSkip: prefs.autoSkip,
					autoNext: prefs.autoNext,
					forceReloadToken,
				});

				return {
					...embed,
					player_url: playerServer.buildPlayerUrl({
						src: embed.url,
						animeId,
						episode,
						provider: embed.provider,
						track: embed.track,
					}),
					preload_script: playerServer.preloadScript,
					navigation_rules: buildNavigationRules(playerServer.baseUrl),
				};
			},
			getPreferences: () => {
				return repo.getPreferences();
			},
			setPreference: ({ key, value }) => {
				if (key === "defaultProvider") {
					return repo.setAppPreference(key, normalizeProvider(String(value)));
				}
				if (key === "defaultTrack") {
					return repo.setAppPreference(key, normalizeTrack(String(value)));
				}
				return repo.setAppPreference(key, value);
			},
			getThemeState: () => {
				const prefs = repo.getPreferences();
				return resolveThemeState(
					prefs.themeMode,
					prefs.colorScheme,
					sessionRandomThemeKey,
				);
			},
			setThemeMode: ({ mode }) => {
				const prefs = repo.setAppPreference("themeMode", mode);
				return resolveThemeState(
					prefs.themeMode,
					prefs.colorScheme,
					sessionRandomThemeKey,
				);
			},
			setColorScheme: ({ scheme }) => {
				const clean: ColorScheme = scheme === "light" ? "light" : "dark";
				const prefs = repo.setAppPreference("colorScheme", clean);
				return resolveThemeState(
					prefs.themeMode,
					prefs.colorScheme,
					sessionRandomThemeKey,
				);
			},
			clearApiCache: () => {
				dbCtx.clearAllApiCache();
				return { ok: true };
			},
			getLibraryStats: () => {
				return repo.getLibraryStats();
			},
			getCatalogConstants: () => {
				return {
					genres: ANILIST_GENRES,
					formats: ANILIST_FORMATS,
					sorts: ANILIST_SORTS,
					providers: STREAM_PROVIDERS,
					watchlistStatuses: WATCHLIST_STATUSES,
					themePresets: THEME_PRESETS,
					allowedStreamHosts: ALLOWED_STREAM_HOSTS,
					adKeywords: AD_KEYWORDS,
				};
			},
			toggleFullscreen: (params) => {
				const next =
					typeof params?.force === "boolean"
						? params.force
						: !mainWindow.isFullScreen();
				mainWindow.setFullScreen(next);
				return { isFullScreen: mainWindow.isFullScreen() };
			},
			playerCommand: ({ command }) => {
				playerServer.queueCommand(command);
				return { ok: true };
			},
			windowControl: ({ action }) => {
				if (action === "minimize") {
					mainWindow.minimize();
				} else if (action === "maximize") {
					if (mainWindow.isMaximized()) {
						mainWindow.unmaximize();
					} else {
						mainWindow.maximize();
					}
				} else if (action === "close") {
					mainWindow.close();
					return { isMaximized: false, isFullScreen: false };
				}
				return {
					isMaximized: mainWindow.isMaximized(),
					isFullScreen: mainWindow.isFullScreen(),
				};
			},
			getOtaState: () => {
				return otaUpdater.getState();
			},
			checkForOtaUpdate: async (params) => {
				return await otaUpdater.checkForUpdate(params);
			},
			downloadOtaUpdate: async () => {
				return await otaUpdater.downloadUpdate();
			},
			applyOtaUpdateNow: async () => {
				return await otaUpdater.applyUpdateNow();
			},
			deferOtaUpdateToClose: ({ defer }) => {
				return otaUpdater.setDeferredToExit(defer);
			},
		},
		messages: {},
	},
});

const mainWindow = new BrowserWindow({
	title: "AnimeCinema",
	url: "views://mainview/index.html",
	titleBarStyle: "hiddenInset",
	frame: {
		width: 1280,
		height: 840,
	},
	rpc,
});

// Lock down the main UI shell so external links never navigate away from views://mainview/
mainWindow.webview.setNavigationRules(["^*", "views://mainview/*"]);

// Handle external link requests safely: only allow opening in default browser from non-sandboxed views
electrobunEvents.on("new-window-open", (event: { data?: { detail?: unknown } }) => {
	try {
		const rawDetail = event?.data?.detail;
		const parsed =
			typeof rawDetail === "string"
				? (JSON.parse(rawDetail) as { url?: string })
				: (rawDetail as { url?: string } | undefined);
		const url = parsed?.url;
		if (!url || typeof url !== "string") return;

		// Never open ad URLs externally
		const lower = url.toLowerCase();
		if (AD_KEYWORDS.some((kw) => lower.includes(kw))) {
			return;
		}
		if (url.startsWith("https://anilist.co")) {
			Utils.openExternal(url);
		}
	} catch {
		// Ignore malformed events
	}
});

electrobunEvents.on("before-quit", () => {
	otaUpdater.applyStagedUpdateOnCloseIfReady();
	playerServer.stop();
});

// Perform non-blocking background update check 3.5s after launch if enabled
setTimeout(() => {
	try {
		if (repo.getPreferences().autoCheckUpdates) {
			void otaUpdater.checkForUpdate({ manual: false });
		}
	} catch {
		// ignore startup check errors
	}
}, 3500);

console.log("[AnimeCinema] Desktop app initialized.");
