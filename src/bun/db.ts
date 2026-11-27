import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

export interface DatabaseContext {
	db: Database;
	getFreshCache<T>(key: string): T | null;
	getStaleCache<T>(key: string): T | null;
	setCache(key: string, value: unknown, ttlSeconds: number): void;
	clearAllApiCache(): void;
	close(): void;
}

function resolveDefaultDbPath(): string {
	return join(process.cwd(), ".local-data", "animecinema.db");
}

function initSchema(db: Database): void {
	db.exec(`
		PRAGMA journal_mode = WAL;
		PRAGMA foreign_keys = ON;

		CREATE TABLE IF NOT EXISTS watchlists (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			anime_id INTEGER NOT NULL UNIQUE,
			title TEXT NOT NULL,
			cover_image TEXT,
			status TEXT NOT NULL DEFAULT 'plan_to_watch',
			created_at TEXT NOT NULL,
			updated_at TEXT NOT NULL
		);

		CREATE INDEX IF NOT EXISTS idx_watchlists_updated_at ON watchlists(updated_at DESC);
		CREATE INDEX IF NOT EXISTS idx_watchlists_status ON watchlists(status);

		CREATE TABLE IF NOT EXISTS watch_histories (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			anime_id INTEGER NOT NULL,
			title TEXT,
			cover_image TEXT,
			episode INTEGER NOT NULL DEFAULT 1,
			progress INTEGER NOT NULL DEFAULT 0,
			timestamp INTEGER NOT NULL DEFAULT 0,
			duration INTEGER NOT NULL DEFAULT 0,
			provider TEXT NOT NULL DEFAULT 'megabuzz',
			track TEXT NOT NULL DEFAULT 'dub',
			created_at TEXT NOT NULL,
			updated_at TEXT NOT NULL,
			UNIQUE(anime_id, episode)
		);

		CREATE INDEX IF NOT EXISTS idx_watch_histories_updated_at ON watch_histories(updated_at DESC);
		CREATE INDEX IF NOT EXISTS idx_watch_histories_anime_id ON watch_histories(anime_id);

		CREATE TABLE IF NOT EXISTS preferences (
			key TEXT PRIMARY KEY,
			value TEXT NOT NULL
		);

		CREATE TABLE IF NOT EXISTS api_cache (
			cache_key TEXT PRIMARY KEY,
			payload_json TEXT NOT NULL,
			expires_at INTEGER NOT NULL,
			updated_at INTEGER NOT NULL
		);
	`);
}

export function createDatabase(dbPath?: string): DatabaseContext {
	const resolvedPath = dbPath ?? resolveDefaultDbPath();
	if (resolvedPath !== ":memory:") {
		mkdirSync(dirname(resolvedPath), { recursive: true });
	}

	const db = new Database(resolvedPath, { create: true });
	initSchema(db);

	const selectCacheStmt = db.query<{ payload_json: string; expires_at: number }, [string]>(
		"SELECT payload_json, expires_at FROM api_cache WHERE cache_key = ? LIMIT 1",
	);
	const upsertCacheStmt = db.query(
		`INSERT INTO api_cache (cache_key, payload_json, expires_at, updated_at)
		 VALUES (?1, ?2, ?3, ?4)
		 ON CONFLICT(cache_key) DO UPDATE SET
			payload_json = excluded.payload_json,
			expires_at = excluded.expires_at,
			updated_at = excluded.updated_at`,
	);
	const deleteAllCacheStmt = db.query("DELETE FROM api_cache");

	return {
		db,
		getFreshCache<T>(key: string): T | null {
			const row = selectCacheStmt.get(key);
			if (!row || row.expires_at <= Date.now()) {
				return null;
			}
			try {
				return JSON.parse(row.payload_json) as T;
			} catch {
				return null;
			}
		},
		getStaleCache<T>(key: string): T | null {
			const row = selectCacheStmt.get(key);
			if (!row) {
				return null;
			}
			try {
				return JSON.parse(row.payload_json) as T;
			} catch {
				return null;
			}
		},
		setCache(key: string, value: unknown, ttlSeconds: number): void {
			const now = Date.now();
			const expiresAt = now + Math.max(1, ttlSeconds) * 1000;
			upsertCacheStmt.run(key, JSON.stringify(value), expiresAt, now);
		},
		clearAllApiCache(): void {
			deleteAllCacheStmt.run();
		},
		close(): void {
			db.close();
		},
	};
}
