import type { ElectrobunRPCSchema, RPCSchema } from "electrobun/main";

export type WatchlistStatus =
	| "watching"
	| "plan_to_watch"
	| "completed"
	| "on_hold"
	| "dropped";

export type StreamProviderKey =
	| "aniembed"
	| "megabuzz"
	| "animeembed"
	| "tryembed"
	| "vidnest";

export type AudioTrack = "dub" | "sub";

export type ColorScheme = "dark" | "light";

export interface AnimeTitle {
	english?: string | null;
	romaji?: string | null;
	native?: string | null;
}

export interface AnimeCoverImage {
	large?: string | null;
	extraLarge?: string | null;
}

export interface AnimeMedia {
	id: number;
	idMal?: number | null;
	mal_id?: number | null;
	title: AnimeTitle;
	coverImage?: AnimeCoverImage | null;
	bannerImage?: string | null;
	description?: string | null;
	averageScore?: number | null;
	genres?: string[];
	format?: string | null;
	episodes?: number | null;
	status?: string | null;
	seasonYear?: number | null;
}

export interface AnimeRelationEdge {
	relationType: string;
	node: {
		id: number;
		type?: string | null;
		format?: string | null;
		title: AnimeTitle;
		coverImage?: AnimeCoverImage | null;
		averageScore?: number | null;
		seasonYear?: number | null;
	};
}

export interface AnimeDetail extends AnimeMedia {
	type?: string | null;
	startDate?: { year?: number | null; month?: number | null; day?: number | null } | null;
	duration?: number | null;
	season?: string | null;
	seasonInt?: number | null;
	studios?: {
		nodes: Array<{ name: string }>;
	} | null;
	nextAiringEpisode?: {
		episode: number;
		timeUntilAiring: number;
	} | null;
	relations?: {
		edges: AnimeRelationEdge[];
	} | null;
}

export interface HomeBundle {
	trending: AnimeMedia[];
	popular: AnimeMedia[];
	upcoming: AnimeMedia[];
}

export interface SearchParams {
	query?: string;
	genre?: string | null;
	format?: string | null;
	sort?: string;
	page?: number;
	perPage?: number;
}

export interface EpisodeItem {
	mal_id: number;
	episode_number: number;
	title: string;
	aired?: string | null;
	overview?: string | null;
	image?: string | null;
	runtime?: number | null;
}

export interface WatchlistItem {
	id: number;
	anime_id: number;
	title: string;
	cover_image: string | null;
	status: WatchlistStatus;
	status_label: string;
	created_at: string;
	updated_at: string;
}

export interface WatchHistoryItem {
	id: number;
	anime_id: number;
	title: string | null;
	cover_image: string | null;
	episode: number;
	progress: number;
	timestamp: number;
	duration: number;
	provider: string;
	track: string;
	progress_pct: number;
	resume_seconds: number;
	created_at: string;
	updated_at: string;
}

export interface ContinueWatchingItem {
	id: number;
	anime_id: number;
	title: string;
	cover_image: string;
	episode: number;
	progress_pct: number;
	resume_seconds: number;
	provider: string;
	track: string;
	updated_at: string;
}

export interface ProviderMeta {
	key: StreamProviderKey;
	label: string;
	badge: string;
	host: string;
	description: string;
}

export interface StreamEmbedResult {
	url: string;
	player_url: string;
	preload_script: string;
	base_url: string;
	provider: StreamProviderKey;
	track: AudioTrack;
	label: string;
	resume_seconds: number;
	allowed_hosts: string[];
	navigation_rules: string[];
}

export interface AppPreferences {
	defaultProvider: StreamProviderKey;
	defaultTrack: AudioTrack;
	autoNext: boolean;
	autoSkip: boolean;
	themeMode: string;
	colorScheme: ColorScheme;
	autoCheckUpdates: boolean;
	autoDownloadUpdates: boolean;
	autoApplyOnClose: boolean;
	otaFeedUrl: string;
}

export type PreferenceKey = keyof AppPreferences;

export type OtaPhase =
	| "idle"
	| "checking"
	| "up-to-date"
	| "available"
	| "downloading"
	| "ready"
	| "applying"
	| "error";

export interface OtaUpdateState {
	phase: OtaPhase;
	currentVersion: string;
	currentHash: string;
	channel: string;
	feedUrl: string;
	usingNativeUpdater: boolean;
	isPortable: boolean;
	availableVersion: string | null;
	availableHash: string | null;
	releaseNotes: string | null;
	publishedAt: string | null;
	downloadProgress: number;
	bytesDownloaded: number;
	totalBytes: number;
	statusMessage: string;
	errorMessage: string | null;
	deferredToExit: boolean;
	lastCheckedAt: string | null;
}

export interface ThemeTokens {
	primary: string;
	"on-primary": string;
	secondary: string;
	"on-secondary": string;
	surface: string;
	"on-surface": string;
	background: string;
	"on-background": string;
	"surface-variant": string;
	"on-surface-variant": string;
	outline: string;
	destructive: string;
	"on-destructive": string;
	accent: string;
	"on-accent": string;
}

export interface ThemePreset {
	key: string;
	label: string;
	light: ThemeTokens;
	dark: ThemeTokens;
}

export interface ThemeState {
	mode: string;
	scheme: ColorScheme;
	activeKey: string;
	label: string;
	tokens: ThemeTokens;
	light: ThemeTokens;
	dark: ThemeTokens;
}

export interface CatalogConstants {
	genres: string[];
	formats: Record<string, string>;
	sorts: Record<string, string>;
	providers: Record<StreamProviderKey, ProviderMeta>;
	watchlistStatuses: Record<WatchlistStatus, string>;
	themePresets: Record<string, ThemePreset>;
	allowedStreamHosts: string[];
	adKeywords: string[];
}

export type AnimeCinemaRPC = ElectrobunRPCSchema & {
	bun: RPCSchema<{
		requests: {
			getCachedHomeBundle: {
				params: undefined;
				response: HomeBundle | null;
			};
			getHomeBundle: {
				params: { perPage?: number };
				response: HomeBundle;
			};
			searchAnime: {
				params: SearchParams;
				response: AnimeMedia[];
			};
			getCachedDetails: {
				params: { id: number };
				response: AnimeDetail | null;
			};
			getAnimeDetails: {
				params: { id: number };
				response: AnimeDetail | null;
			};
			getEpisodes: {
				params: { anilistId: number };
				response: EpisodeItem[];
			};
			getContinueWatching: {
				params: { limit?: number };
				response: ContinueWatchingItem[];
			};
			getWatchlist: {
				params: { status?: string };
				response: WatchlistItem[];
			};
			getWatchlistEntry: {
				params: { animeId: number };
				response: WatchlistItem | null;
			};
			saveWatchlistStatus: {
				params: {
					animeId: number;
					title: string;
					coverImage?: string | null;
					status: WatchlistStatus;
				};
				response: WatchlistItem;
			};
			removeWatchlistItem: {
				params: { animeId: number };
				response: { ok: boolean };
			};
			getWatchHistory: {
				params: { limit?: number };
				response: WatchHistoryItem[];
			};
			getEpisodeResume: {
				params: { animeId: number; episode?: number };
				response: { episode: number; resumeSeconds: number } | null;
			};
			recordWatchProgress: {
				params: {
					animeId: number;
					episode: number;
					currentTime: number;
					duration: number;
					provider: string;
					track: string;
					title?: string | null;
					coverImage?: string | null;
				};
				response: WatchHistoryItem;
			};
			removeHistoryItem: {
				params: { id: number };
				response: { ok: boolean };
			};
			clearWatchHistory: {
				params: undefined;
				response: { ok: boolean };
			};
			buildStreamEmbed: {
				params: {
					animeId: number;
					episode: number;
					provider?: string;
					track?: string;
					forceReloadToken?: number;
				};
				response: StreamEmbedResult;
			};
			getPreferences: {
				params: undefined;
				response: AppPreferences;
			};
			setPreference: {
				params: { key: PreferenceKey; value: string | boolean };
				response: AppPreferences;
			};
			getThemeState: {
				params: undefined;
				response: ThemeState;
			};
			setThemeMode: {
				params: { mode: string };
				response: ThemeState;
			};
			setColorScheme: {
				params: { scheme: ColorScheme };
				response: ThemeState;
			};
			clearApiCache: {
				params: undefined;
				response: { ok: boolean };
			};
			getLibraryStats: {
				params: undefined;
				response: { watchlistCount: number; historyCount: number };
			};
			getCatalogConstants: {
				params: undefined;
				response: CatalogConstants;
			};
			toggleFullscreen: {
				params: { force?: boolean } | undefined;
				response: { isFullScreen: boolean };
			};
			playerCommand: {
				params: { command: "toggle-play" | "seek-forward" | "seek-backward" };
				response: { ok: boolean };
			};
			windowControl: {
				params: { action: "minimize" | "maximize" | "close" | "getState" };
				response: { isMaximized: boolean; isFullScreen: boolean };
			};
			getOtaState: {
				params: undefined;
				response: OtaUpdateState;
			};
			checkForOtaUpdate: {
				params: { manual?: boolean; simulateDemo?: boolean } | undefined;
				response: OtaUpdateState;
			};
			downloadOtaUpdate: {
				params: undefined;
				response: OtaUpdateState;
			};
			applyOtaUpdateNow: {
				params: undefined;
				response: { ok: boolean; error?: string };
			};
			deferOtaUpdateToClose: {
				params: { defer: boolean };
				response: OtaUpdateState;
			};
		};
		messages: {};
	}>;
	webview: RPCSchema<{
		requests: {};
		messages: {
			otaStateChanged: OtaUpdateState;
		};
	}>;
};

