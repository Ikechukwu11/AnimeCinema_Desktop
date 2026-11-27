import type {
	AnimeDetail,
	AnimeMedia,
	HomeBundle,
	SearchParams,
} from "../../shared/rpc";
import type { DatabaseContext } from "../db";

const ANILIST_URL = "https://graphql.anilist.co";

export const ANILIST_GENRES: string[] = [
	"Action",
	"Adventure",
	"Comedy",
	"Drama",
	"Fantasy",
	"Horror",
	"Mecha",
	"Mystery",
	"Psychological",
	"Romance",
	"Sci-Fi",
	"Slice of Life",
	"Sports",
	"Supernatural",
	"Thriller",
];

export const ANILIST_FORMATS: Record<string, string> = {
	TV: "TV Series",
	MOVIE: "Movie",
	OVA: "OVA",
	ONA: "ONA",
};

export const ANILIST_SORTS: Record<string, string> = {
	POPULARITY_DESC: "Most Popular",
	TRENDING_DESC: "Trending",
	SCORE_DESC: "Top Rated",
	START_DATE_DESC: "Newest",
};

interface AniListGraphQLResponse<T> {
	data?: T;
	errors?: unknown[];
}

function stableHash(input: string): string {
	const hasher = new Bun.CryptoHasher("md5");
	hasher.update(input);
	return hasher.digest("hex");
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

export class AniListService {
	private readonly ctx: DatabaseContext;

	constructor(ctx: DatabaseContext) {
		this.ctx = ctx;
	}

	async query<T>(
		graphqlQuery: string,
		variables: Record<string, unknown> = {},
		cacheKey = "",
		ttlSeconds = 3600,
	): Promise<AniListGraphQLResponse<T> | null> {
		const key = `anilist_${cacheKey || stableHash(graphqlQuery + JSON.stringify(variables))}`;
		let lastError: unknown = null;

		for (let attempt = 0; attempt < 3; attempt++) {
			try {
				const response = await fetch(ANILIST_URL, {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Accept: "application/json",
					},
					body: JSON.stringify({ query: graphqlQuery, variables }),
					signal: AbortSignal.timeout(10_000),
				});

				if (!response.ok) {
					throw new Error(`AniList HTTP Error: ${response.status}`);
				}

				const data = (await response.json()) as AniListGraphQLResponse<T>;
				if (!data || data.errors || !data.data) {
					throw new Error(`AniList GraphQL Error: ${JSON.stringify(data?.errors ?? "Empty data")}`);
				}

				this.ctx.setCache(key, data, ttlSeconds);
				return data;
			} catch (err) {
				lastError = err;
				if (attempt < 2) {
					await sleep(500);
				}
			}
		}

		console.warn("[AniListService] Query failed:", lastError);
		const stale = this.ctx.getStaleCache<AniListGraphQLResponse<T>>(key);
		if (stale?.data) {
			return stale;
		}
		return null;
	}

	getCachedHomeBundle(): HomeBundle | null {
		const bundle = this.ctx.getStaleCache<HomeBundle>("anilist_home_bundle_v2");
		if (bundle && Array.isArray(bundle.trending) && bundle.trending.length > 0) {
			return bundle;
		}
		return null;
	}

	async getHomeBundle(perPage = 12): Promise<HomeBundle> {
		const freshBundle = this.ctx.getFreshCache<HomeBundle>("anilist_home_bundle_v2");
		if (freshBundle && freshBundle.trending.length > 0) {
			return freshBundle;
		}

		const gql = `
		query ($perPage: Int) {
			trending: Page (page: 1, perPage: $perPage) {
				media (sort: TRENDING_DESC, type: ANIME, isAdult: false) {
					id
					idMal
					title { romaji english }
					coverImage { large extraLarge }
					bannerImage
					description
					averageScore
					genres
					format
					episodes
					status
					seasonYear
				}
			}
			popular: Page (page: 1, perPage: $perPage) {
				media (sort: POPULARITY_DESC, type: ANIME, isAdult: false) {
					id
					idMal
					title { romaji english }
					coverImage { large extraLarge }
					averageScore
					format
					episodes
					genres
					seasonYear
				}
			}
			upcoming: Page (page: 1, perPage: $perPage) {
				media (sort: POPULARITY_DESC, type: ANIME, status: NOT_YET_RELEASED, isAdult: false) {
					id
					idMal
					title { romaji english }
					coverImage { large extraLarge }
					averageScore
					format
					genres
					seasonYear
				}
			}
		}`;

		type HomeQueryData = {
			trending?: { media?: AnimeMedia[] };
			popular?: { media?: AnimeMedia[] };
			upcoming?: { media?: AnimeMedia[] };
		};

		const result = await this.query<HomeQueryData>(
			gql,
			{ perPage },
			`home_bundle_query_${perPage}`,
			10_800,
		);

		const bundle: HomeBundle = {
			trending: result?.data?.trending?.media ?? [],
			popular: result?.data?.popular?.media ?? [],
			upcoming: result?.data?.upcoming?.media ?? [],
		};

		if (bundle.trending.length > 0) {
			this.ctx.setCache("anilist_home_bundle_v2", bundle, 10_800);
			return bundle;
		}

		return this.getCachedHomeBundle() ?? bundle;
	}

	getCachedDetails(id: number): AnimeDetail | null {
		const cached =
			this.ctx.getStaleCache<AniListGraphQLResponse<{ Media?: AnimeDetail }>>(
				`anilist_details_v2_${id}`,
			) ??
			this.ctx.getStaleCache<AniListGraphQLResponse<{ Media?: AnimeDetail }>>(
				`anilist_details_${id}`,
			);
		const media = cached?.data?.Media ?? null;
		if (!media) return null;
		return {
			...media,
			mal_id: media.idMal ?? null,
		};
	}

	async getDetails(id: number): Promise<AnimeDetail | null> {
		if (!Number.isFinite(id) || id <= 0) return null;

		const fresh = this.ctx.getFreshCache<AniListGraphQLResponse<{ Media?: AnimeDetail }>>(
			`anilist_details_v2_${id}`,
		);
		const freshMedia = fresh?.data?.Media;
		if (freshMedia && "relations" in freshMedia) {
			return { ...freshMedia, mal_id: freshMedia.idMal ?? null };
		}

		const gql = `
		query ($id: Int) {
			Media (id: $id, type: ANIME) {
				id
				idMal
				title { english romaji native }
				type
				format
				coverImage { extraLarge large }
				bannerImage
				startDate { year month day }
				description
				episodes
				duration
				season
				seasonInt
				seasonYear
				averageScore
				genres
				status
				studios (isMain: true) {
					nodes { name }
				}
				nextAiringEpisode {
					episode
					timeUntilAiring
				}
				relations {
					edges {
						relationType (version: 2)
						node {
							id
							type
							format
							title { english romaji }
							coverImage { large }
							averageScore
							seasonYear
						}
					}
				}
			}
		}`;

		const result = await this.query<{ Media?: AnimeDetail }>(
			gql,
			{ id },
			`details_v2_${id}`,
			86_400,
		);
		const media = result?.data?.Media ?? null;
		if (media) {
			return { ...media, mal_id: media.idMal ?? null };
		}
		return this.getCachedDetails(id);
	}

	buildSearchCacheKey(params: SearchParams): string {
		const payload = {
			q: (params.query ?? "").trim().toLowerCase(),
			genre: params.genre || "",
			format: params.format || "",
			sort: params.sort || "POPULARITY_DESC",
			page: params.page ?? 1,
			perPage: params.perPage ?? 24,
		};
		return `search_v2_${stableHash(JSON.stringify(payload))}`;
	}

	async search(params: SearchParams): Promise<AnimeMedia[]> {
		const trimmed = (params.query ?? "").trim();
		const genre = params.genre || null;
		const format = params.format || null;
		const sort = params.sort && params.sort in ANILIST_SORTS ? params.sort : "POPULARITY_DESC";
		const page = Math.max(1, params.page ?? 1);
		const perPage = Math.max(1, Math.min(50, params.perPage ?? 24));

		if (trimmed === "" && !genre && !format && sort === "POPULARITY_DESC") {
			return [];
		}

		const cacheKey = this.buildSearchCacheKey({
			query: trimmed,
			genre,
			format,
			sort,
			page,
			perPage,
		});
		const cached = this.ctx.getFreshCache<AniListGraphQLResponse<{ Page?: { media?: AnimeMedia[] } }>>(
			`anilist_${cacheKey}`,
		);
		if (cached?.data?.Page?.media?.length) {
			return cached.data.Page.media;
		}

		const variables: Record<string, unknown> = {
			page,
			perPage,
			sort: [trimmed !== "" && sort === "POPULARITY_DESC" ? "SEARCH_MATCH" : sort],
		};
		if (trimmed !== "") variables["search"] = trimmed;
		if (genre) variables["genre"] = genre;
		if (format) variables["format"] = format;

		const gql = `
		query ($page: Int, $perPage: Int, $search: String, $genre: String, $format: MediaFormat, $sort: [MediaSort]) {
			Page (page: $page, perPage: $perPage) {
				media (search: $search, genre: $genre, format: $format, sort: $sort, type: ANIME, isAdult: false) {
					id
					idMal
					title { romaji english }
					coverImage { large extraLarge }
					averageScore
					format
					episodes
					genres
					seasonYear
					status
				}
			}
		}`;

		const result = await this.query<{ Page?: { media?: AnimeMedia[] } }>(
			gql,
			variables,
			cacheKey,
			3600,
		);
		return result?.data?.Page?.media ?? [];
	}
}

