import type {
	AppPreferences,
	AudioTrack,
	ColorScheme,
	ContinueWatchingItem,
	PreferenceKey,
	StreamProviderKey,
	WatchHistoryItem,
	WatchlistItem,
	WatchlistStatus,
} from "../../shared/rpc";
import type { DatabaseContext } from "../db";

export const WATCHLIST_STATUSES: Record<WatchlistStatus, string> = {
	watching: "Watching",
	plan_to_watch: "Plan to Watch",
	completed: "Completed",
	on_hold: "On Hold",
	dropped: "Dropped",
};

export function formatWatchlistStatusLabel(status: string): string {
	if (status in WATCHLIST_STATUSES) {
		return WATCHLIST_STATUSES[status as WatchlistStatus];
	}
	return status
		.split("_")
		.filter(Boolean)
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}

export function normalizeWatchlistStatus(status?: string | null): WatchlistStatus {
	const clean = String(status ?? "").trim().toLowerCase();
	if (clean in WATCHLIST_STATUSES) {
		return clean as WatchlistStatus;
	}
	return "plan_to_watch";
}

export function computeProgressPercentage(
	progress: number,
	timestamp: number,
	duration: number,
): number {
	if (duration > 0 && timestamp > 0) {
		return Math.min(100, Math.max(1, Math.round((timestamp / duration) * 100)));
	}

	if (progress > 0 && progress <= 100 && timestamp > 0) {
		return Math.min(100, Math.max(1, Math.trunc(progress)));
	}

	const seconds = Math.max(Math.trunc(timestamp), Math.trunc(progress));
	if (seconds <= 0) {
		return 5;
	}

	return Math.min(98, Math.max(5, Math.round((seconds / 1440) * 100)));
}

export function computeResumeSeconds(timestamp: number, progress: number): number {
	if (timestamp > 0) {
		return Math.trunc(timestamp);
	}
	return progress > 100 ? Math.trunc(progress) : 0;
}

export interface RecordWatchProgressInput {
	animeId: number;
	episode: number;
	currentTime: number;
	duration: number;
	provider: string;
	track: string;
	title?: string | null;
	coverImage?: string | null;
}

export interface SaveWatchlistInput {
	animeId: number;
	title: string;
	coverImage?: string | null;
	status: WatchlistStatus;
}

/**
 * Repository boundary for user library & settings.
 * Backed by local SQLite today; swap/extend with a remote API adapter later.
 */
export interface UserDataRepository {
	getWatchlist(status?: string): WatchlistItem[];
	getWatchlistEntry(animeId: number): WatchlistItem | null;
	saveWatchlistStatus(input: SaveWatchlistInput): WatchlistItem;
	removeWatchlistItem(animeId: number): boolean;

	getWatchHistory(limit?: number): WatchHistoryItem[];
	getContinueWatching(limit?: number): ContinueWatchingItem[];
	getEpisodeResume(
		animeId: number,
		episode?: number,
	): { episode: number; resumeSeconds: number } | null;
	recordWatchProgress(input: RecordWatchProgressInput): WatchHistoryItem;
	syncHistoryMetadata(animeId: number, title?: string | null, coverImage?: string | null): void;
	removeHistoryItem(id: number): boolean;
	clearWatchHistory(): void;

	getPreference(key: string, defaultValue: string): string;
	setPreference(key: string, value: string): void;
	getPreferences(): AppPreferences;
	setAppPreference(key: PreferenceKey, value: string | boolean): AppPreferences;

	getLibraryStats(): { watchlistCount: number; historyCount: number };
}

interface RawWatchlistRow {
	id: number;
	anime_id: number;
	title: string;
	cover_image: string | null;
	status: string;
	created_at: string;
	updated_at: string;
}

interface RawHistoryRow {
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
	created_at: string;
	updated_at: string;
}

function mapWatchlistRow(row: RawWatchlistRow): WatchlistItem {
	const status = normalizeWatchlistStatus(row.status);
	return {
		id: row.id,
		anime_id: row.anime_id,
		title: row.title,
		cover_image: row.cover_image,
		status,
		status_label: formatWatchlistStatusLabel(status),
		created_at: row.created_at,
		updated_at: row.updated_at,
	};
}

function mapHistoryRow(row: RawHistoryRow): WatchHistoryItem {
	return {
		id: row.id,
		anime_id: row.anime_id,
		title: row.title,
		cover_image: row.cover_image,
		episode: row.episode,
		progress: row.progress,
		timestamp: row.timestamp,
		duration: row.duration,
		provider: row.provider,
		track: row.track,
		progress_pct: computeProgressPercentage(row.progress, row.timestamp, row.duration),
		resume_seconds: computeResumeSeconds(row.timestamp, row.progress),
		created_at: row.created_at,
		updated_at: row.updated_at,
	};
}

export const DEFAULT_OTA_FEED_URL =
	"https://github.com/Ikechukwu11/AnimeCinema_Desktop/releases/latest/download";

const DEFAULT_PREFERENCES: AppPreferences = {
	defaultProvider: "aniembed",
	defaultTrack: "dub",
	autoNext: true,
	autoSkip: true,
	themeMode: "crimson_noir",
	colorScheme: "dark",
	autoCheckUpdates: true,
	autoDownloadUpdates: false,
	autoApplyOnClose: true,
	otaFeedUrl: DEFAULT_OTA_FEED_URL,
};

export class LocalSqliteUserDataRepository implements UserDataRepository {
	private readonly ctx: DatabaseContext;

	constructor(ctx: DatabaseContext) {
		this.ctx = ctx;
	}

	getWatchlist(status?: string): WatchlistItem[] {
		const cleanStatus = String(status ?? "all").trim().toLowerCase();
		if (cleanStatus !== "" && cleanStatus !== "all" && cleanStatus in WATCHLIST_STATUSES) {
			const rows = this.ctx.db
				.query<RawWatchlistRow, [string]>(
					"SELECT * FROM watchlists WHERE status = ? ORDER BY updated_at DESC, id DESC",
				)
				.all(cleanStatus);
			return rows.map(mapWatchlistRow);
		}

		const rows = this.ctx.db
			.query<RawWatchlistRow, []>(
				"SELECT * FROM watchlists ORDER BY updated_at DESC, id DESC",
			)
			.all();
		return rows.map(mapWatchlistRow);
	}

	getWatchlistEntry(animeId: number): WatchlistItem | null {
		const row = this.ctx.db
			.query<RawWatchlistRow, [number]>(
				"SELECT * FROM watchlists WHERE anime_id = ? LIMIT 1",
			)
			.get(animeId);
		return row ? mapWatchlistRow(row) : null;
	}

	saveWatchlistStatus(input: SaveWatchlistInput): WatchlistItem {
		const now = new Date().toISOString();
		const status = normalizeWatchlistStatus(input.status);
		const title = (input.title || "").trim() || `Anime #${input.animeId}`;
		const cover = input.coverImage ?? null;

		this.ctx.db
			.query(
				`INSERT INTO watchlists (anime_id, title, cover_image, status, created_at, updated_at)
				 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
				 ON CONFLICT(anime_id) DO UPDATE SET
					title = excluded.title,
					cover_image = COALESCE(excluded.cover_image, watchlists.cover_image),
					status = excluded.status,
					updated_at = excluded.updated_at`,
			)
			.run(input.animeId, title, cover, status, now, now);

		const saved = this.getWatchlistEntry(input.animeId);
		if (!saved) {
			throw new Error(`Failed to load saved watchlist entry for anime ${input.animeId}`);
		}
		return saved;
	}

	removeWatchlistItem(animeId: number): boolean {
		const res = this.ctx.db
			.query("DELETE FROM watchlists WHERE anime_id = ?")
			.run(animeId);
		return res.changes > 0;
	}

	getWatchHistory(limit = 100): WatchHistoryItem[] {
		const safeLimit = Math.max(1, Math.min(500, Math.trunc(limit)));
		const rows = this.ctx.db
			.query<RawHistoryRow, [number]>(
				"SELECT * FROM watch_histories ORDER BY updated_at DESC, id DESC LIMIT ?",
			)
			.all(safeLimit);
		return rows.map(mapHistoryRow);
	}

	getContinueWatching(limit = 10): ContinueWatchingItem[] {
		const safeLimit = Math.max(1, Math.min(50, Math.trunc(limit)));
		// Group to the most recently updated episode per anime (tie-breaking by id DESC)
		const rows = this.ctx.db
			.query<RawHistoryRow, [number]>(
				`SELECT id, anime_id, title, cover_image, episode, progress, timestamp, duration, provider, track, created_at, updated_at
				 FROM (
					SELECT *,
						ROW_NUMBER() OVER (PARTITION BY anime_id ORDER BY updated_at DESC, id DESC) AS rn
					FROM watch_histories
				 )
				 WHERE rn = 1
				 ORDER BY updated_at DESC, id DESC
				 LIMIT ?`,
			)
			.all(safeLimit);

		return rows.map((row) => ({
			id: row.id,
			anime_id: row.anime_id,
			title: row.title || `Anime #${row.anime_id}`,
			cover_image: row.cover_image || "",
			episode: row.episode,
			progress_pct: computeProgressPercentage(row.progress, row.timestamp, row.duration),
			resume_seconds: computeResumeSeconds(row.timestamp, row.progress),
			provider: row.provider,
			track: row.track,
			updated_at: row.updated_at,
		}));
	}

	getEpisodeResume(
		animeId: number,
		episode?: number,
	): { episode: number; resumeSeconds: number } | null {
		if (episode && episode > 0) {
			const row = this.ctx.db
				.query<RawHistoryRow, [number, number]>(
					"SELECT * FROM watch_histories WHERE anime_id = ? AND episode = ? LIMIT 1",
				)
				.get(animeId, episode);
			if (!row) return null;
			return {
				episode: row.episode,
				resumeSeconds: computeResumeSeconds(row.timestamp, row.progress),
			};
		}

		const latest = this.ctx.db
			.query<RawHistoryRow, [number]>(
				"SELECT * FROM watch_histories WHERE anime_id = ? ORDER BY updated_at DESC, id DESC LIMIT 1",
			)
			.get(animeId);
		if (!latest) return null;
		return {
			episode: latest.episode,
			resumeSeconds: computeResumeSeconds(latest.timestamp, latest.progress),
		};
	}

	recordWatchProgress(input: RecordWatchProgressInput): WatchHistoryItem {
		const now = new Date().toISOString();
		const episode = Math.max(1, Math.trunc(input.episode));
		const currentTime = Math.max(0, Math.round(input.currentTime));
		const duration = Math.max(0, Math.round(input.duration));
		const provider = (input.provider || "aniembed").trim().toLowerCase();
		const track = input.track === "sub" ? "sub" : "dub";
		const title = input.title?.trim() || null;
		const coverImage = input.coverImage?.trim() || null;

		let progressPct = 5;
		if (duration > 0 && currentTime > 0) {
			progressPct = Math.min(100, Math.max(1, Math.round((currentTime / duration) * 100)));
		} else if (currentTime > 0) {
			progressPct = Math.min(98, Math.max(5, Math.round((currentTime / 1440) * 100)));
		}

		const existing = this.ctx.db
			.query<RawHistoryRow, [number, number]>(
				"SELECT * FROM watch_histories WHERE anime_id = ? AND episode = ? LIMIT 1",
			)
			.get(input.animeId, episode);

		if (!existing) {
			this.ctx.db
				.query(
					`INSERT INTO watch_histories
					 (anime_id, title, cover_image, episode, progress, timestamp, duration, provider, track, created_at, updated_at)
					 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`,
				)
				.run(
					input.animeId,
					title,
					coverImage,
					episode,
					progressPct,
					currentTime,
					duration,
					provider,
					track,
					now,
					now,
				);
		} else {
			const nextTitle = existing.title || title;
			const nextCover = existing.cover_image || coverImage;
			const nextTimestamp = currentTime >= existing.timestamp ? currentTime : existing.timestamp;
			const nextProgress =
				currentTime >= existing.timestamp
					? Math.max(existing.progress, progressPct)
					: existing.progress;
			const nextDuration = duration > 0 ? duration : existing.duration;

			this.ctx.db
				.query(
					`UPDATE watch_histories
					 SET title = ?1,
						 cover_image = ?2,
						 progress = ?3,
						 timestamp = ?4,
						 duration = ?5,
						 provider = ?6,
						 track = ?7,
						 updated_at = ?8
					 WHERE id = ?9`,
				)
				.run(
					nextTitle,
					nextCover,
					nextProgress,
					nextTimestamp,
					nextDuration,
					provider,
					track,
					now,
					existing.id,
				);
		}

		const updated = this.ctx.db
			.query<RawHistoryRow, [number, number]>(
				"SELECT * FROM watch_histories WHERE anime_id = ? AND episode = ? LIMIT 1",
			)
			.get(input.animeId, episode);
		if (!updated) {
			throw new Error(`Failed to persist watch progress for anime ${input.animeId} ep ${episode}`);
		}
		return mapHistoryRow(updated);
	}

	syncHistoryMetadata(
		animeId: number,
		title?: string | null,
		coverImage?: string | null,
	): void {
		const cleanTitle = title?.trim() || null;
		const cleanCover = coverImage?.trim() || null;
		if (!cleanTitle && !cleanCover) return;

		this.ctx.db
			.query(
				`UPDATE watch_histories
				 SET title = COALESCE(?1, title),
					 cover_image = COALESCE(?2, cover_image)
				 WHERE anime_id = ?3`,
			)
			.run(cleanTitle, cleanCover, animeId);
	}

	removeHistoryItem(id: number): boolean {
		const res = this.ctx.db
			.query("DELETE FROM watch_histories WHERE id = ?")
			.run(id);
		return res.changes > 0;
	}

	clearWatchHistory(): void {
		this.ctx.db.query("DELETE FROM watch_histories").run();
	}

	getPreference(key: string, defaultValue: string): string {
		const row = this.ctx.db
			.query<{ value: string }, [string]>(
				"SELECT value FROM preferences WHERE key = ? LIMIT 1",
			)
			.get(key);
		return row ? row.value : defaultValue;
	}

	setPreference(key: string, value: string): void {
		this.ctx.db
			.query(
				`INSERT INTO preferences (key, value)
				 VALUES (?1, ?2)
				 ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
			)
			.run(key, value);
	}

	getPreferences(): AppPreferences {
		const rawProvider = this.getPreference("defaultProvider", DEFAULT_PREFERENCES.defaultProvider);
		const defaultProvider: StreamProviderKey =
			rawProvider === "aniembed" ||
			rawProvider === "megabuzz" ||
			rawProvider === "animeembed" ||
			rawProvider === "tryembed" ||
			rawProvider === "vidnest"
				? rawProvider
				: "aniembed";

		const rawTrack = this.getPreference("defaultTrack", DEFAULT_PREFERENCES.defaultTrack);
		const defaultTrack: AudioTrack = rawTrack === "sub" ? "sub" : "dub";

		const autoNext = this.getPreference("autoNext", "true") !== "false";
		const autoSkip = this.getPreference("autoSkip", "true") !== "false";
		const themeMode = this.getPreference("themeMode", DEFAULT_PREFERENCES.themeMode);
		const rawScheme = this.getPreference("colorScheme", DEFAULT_PREFERENCES.colorScheme);
		const colorScheme: ColorScheme = rawScheme === "light" ? "light" : "dark";
		const autoCheckUpdates = this.getPreference("autoCheckUpdates", "true") !== "false";
		const autoDownloadUpdates = this.getPreference("autoDownloadUpdates", "false") === "true";
		const autoApplyOnClose = this.getPreference("autoApplyOnClose", "true") !== "false";
		const otaFeedUrl = this.getPreference("otaFeedUrl", DEFAULT_OTA_FEED_URL).trim() || DEFAULT_OTA_FEED_URL;

		return {
			defaultProvider,
			defaultTrack,
			autoNext,
			autoSkip,
			themeMode,
			colorScheme,
			autoCheckUpdates,
			autoDownloadUpdates,
			autoApplyOnClose,
			otaFeedUrl,
		};
	}

	setAppPreference(key: PreferenceKey, value: string | boolean): AppPreferences {
		this.setPreference(key, String(value));
		return this.getPreferences();
	}

	getLibraryStats(): { watchlistCount: number; historyCount: number } {
		const wRow = this.ctx.db
			.query<{ count: number }, []>("SELECT COUNT(*) AS count FROM watchlists")
			.get();
		const hRow = this.ctx.db
			.query<{ count: number }, []>("SELECT COUNT(*) AS count FROM watch_histories")
			.get();
		return {
			watchlistCount: wRow?.count ?? 0,
			historyCount: hRow?.count ?? 0,
		};
	}
}
