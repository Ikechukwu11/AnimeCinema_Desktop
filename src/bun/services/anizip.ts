import type { EpisodeItem } from "../../shared/rpc";
import type { DatabaseContext } from "../db";

const ANIZIP_BASE_URL = "https://api.ani.zip/mappings";

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

interface RawAniZipEpisode {
	episodeNumber?: unknown;
	episode?: unknown;
	title?: {
		en?: string | null;
		"x-jat"?: string | null;
		ja?: string | null;
	} | null;
	airDate?: string | null;
	airdate?: string | null;
	overview?: string | null;
	image?: string | null;
	runtime?: number | null;
	length?: number | null;
}

/**
 * Normalize raw AniZip `episodes` map into sorted numeric episode entries,
 * filtering out special keys like `S1`, `OP1`, etc.
 */
export function normalizeAniZipEpisodes(rawEpisodes: unknown): EpisodeItem[] {
	if (!rawEpisodes || typeof rawEpisodes !== "object" || Array.isArray(rawEpisodes)) {
		return [];
	}

	const normalized: EpisodeItem[] = [];

	for (const [key, value] of Object.entries(rawEpisodes as Record<string, unknown>)) {
		if (!/^\d+$/.test(key) || !value || typeof value !== "object" || Array.isArray(value)) {
			continue;
		}

		const ep = value as RawAniZipEpisode;
		const epNum = Math.trunc(Number(ep.episodeNumber ?? ep.episode ?? key));
		if (!Number.isFinite(epNum) || epNum <= 0) {
			continue;
		}

		const title =
			ep.title?.en ||
			ep.title?.["x-jat"] ||
			ep.title?.ja ||
			`Episode ${epNum}`;

		normalized.push({
			mal_id: epNum,
			episode_number: epNum,
			title,
			aired: ep.airDate ?? ep.airdate ?? null,
			overview: ep.overview ?? null,
			image: ep.image ?? null,
			runtime: ep.runtime ?? ep.length ?? null,
		});
	}

	normalized.sort((a, b) => a.episode_number - b.episode_number);
	return normalized;
}

export class AniZipService {
	private readonly ctx: DatabaseContext;

	constructor(ctx: DatabaseContext) {
		this.ctx = ctx;
	}

	getCachedEpisodes(anilistId: number): EpisodeItem[] | null {
		if (!Number.isFinite(anilistId) || anilistId <= 0) return null;
		const cached = this.ctx.getStaleCache<EpisodeItem[]>(`anizip_episodes_${anilistId}`);
		return Array.isArray(cached) && cached.length > 0 ? cached : null;
	}

	async getEpisodes(anilistId: number): Promise<EpisodeItem[]> {
		if (!Number.isFinite(anilistId) || anilistId <= 0) {
			return [];
		}

		const cacheKey = `anizip_episodes_${anilistId}`;
		const fresh = this.ctx.getFreshCache<EpisodeItem[]>(cacheKey);
		if (Array.isArray(fresh) && fresh.length > 0) {
			return fresh;
		}

		let lastError: unknown = null;
		for (let attempt = 0; attempt < 3; attempt++) {
			try {
				const url = `${ANIZIP_BASE_URL}?anilist_id=${encodeURIComponent(String(anilistId))}`;
				const response = await fetch(url, {
					headers: { Accept: "application/json" },
					signal: AbortSignal.timeout(10_000),
				});

				if (!response.ok) {
					throw new Error(`AniZip HTTP Error: ${response.status}`);
				}

				const data = (await response.json()) as { episodes?: unknown };
				const normalized = normalizeAniZipEpisodes(data?.episodes);

				if (normalized.length > 0) {
					this.ctx.setCache(cacheKey, normalized, 86_400);
				}

				return normalized;
			} catch (err) {
				lastError = err;
				if (attempt < 2) {
					await sleep(400);
				}
			}
		}

		console.warn("[AniZipService] Fetch failed:", lastError);
		return this.getCachedEpisodes(anilistId) ?? [];
	}
}

