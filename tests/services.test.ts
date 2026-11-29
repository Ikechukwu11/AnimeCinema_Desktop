import { describe, expect, test } from "bun:test";
import { createDatabase } from "../src/bun/db";
import {
	LocalSqliteUserDataRepository,
	computeProgressPercentage,
	computeResumeSeconds,
} from "../src/bun/repositories/userData";
import { normalizeAniZipEpisodes } from "../src/bun/services/anizip";
import {
	AD_KEYWORDS,
	STREAM_PROVIDERS,
	buildNavigationRules,
	buildStreamEmbed,
	isAllowedStreamUrl,
	normalizeProvider,
	normalizeTrack,
} from "../src/bun/services/streamProvider";
import { startPlayerServer } from "../src/bun/playerServer";
import {
	THEME_PRESETS,
	hslToHex,
	resolveThemeState,
} from "../src/bun/services/theme";
import {
	OtaUpdaterService,
	compareSemver,
} from "../src/bun/services/otaUpdater";
import { extractChangelogForVersion } from "../scripts/changelog";

describe("SQLite Database & LocalSqliteUserDataRepository", () => {
	test("handles watchlist CRUD, filtering, and library stats", () => {
		const ctx = createDatabase(":memory:");
		const repo = new LocalSqliteUserDataRepository(ctx);

		expect(repo.getWatchlist()).toEqual([]);

		const saved = repo.saveWatchlistStatus({
			animeId: 21,
			title: "One Piece",
			coverImage: "https://example.com/op.jpg",
			status: "watching",
		});
		expect(saved.anime_id).toBe(21);
		expect(saved.status).toBe("watching");
		expect(saved.status_label).toBe("Watching");

		repo.saveWatchlistStatus({
			animeId: 16498,
			title: "Attack on Titan",
			coverImage: "https://example.com/aot.jpg",
			status: "completed",
		});

		expect(repo.getWatchlist("all")).toHaveLength(2);
		expect(repo.getWatchlist("watching")).toHaveLength(1);
		expect(repo.getWatchlist("completed")).toHaveLength(1);
		expect(repo.getWatchlistEntry(21)?.status).toBe("watching");
		expect(repo.getLibraryStats().watchlistCount).toBe(2);

		expect(repo.removeWatchlistItem(21)).toBe(true);
		expect(repo.getWatchlistEntry(21)).toBeNull();
		expect(repo.getLibraryStats().watchlistCount).toBe(1);

		ctx.close();
	});

	test("computes progress percentage and resume seconds accurately", () => {
		expect(computeProgressPercentage(0, 600, 1200)).toBe(50);
		expect(computeProgressPercentage(0, 1250, 1200)).toBe(100);
		expect(computeProgressPercentage(42, 300, 0)).toBe(42);
		expect(computeProgressPercentage(0, 0, 0)).toBe(5);
		expect(computeProgressPercentage(0, 720, 0)).toBe(50);

		expect(computeResumeSeconds(415, 30)).toBe(415);
		expect(computeResumeSeconds(0, 250)).toBe(250);
		expect(computeResumeSeconds(0, 35)).toBe(0);
	});

	test("records monotonic watch progress, metadata backfill, and continue watching", () => {
		const ctx = createDatabase(":memory:");
		const repo = new LocalSqliteUserDataRepository(ctx);

		const first = repo.recordWatchProgress({
			animeId: 101,
			episode: 3,
			currentTime: 540,
			duration: 1440,
			provider: "megabuzz",
			track: "dub",
			title: "Solo Leveling",
			coverImage: "https://example.com/sl.jpg",
		});

		expect(first.timestamp).toBe(540);
		expect(first.progress_pct).toBe(38);
		expect(first.resume_seconds).toBe(540);

		// Regression protection: smaller timestamp shouldn't overwrite higher progress
		const rewound = repo.recordWatchProgress({
			animeId: 101,
			episode: 3,
			currentTime: 120,
			duration: 1440,
			provider: "animeembed",
			track: "sub",
		});
		expect(rewound.timestamp).toBe(540);
		expect(rewound.provider).toBe("animeembed");
		expect(rewound.track).toBe("sub");
		expect(rewound.title).toBe("Solo Leveling");

		// Later episode for same anime
		repo.recordWatchProgress({
			animeId: 101,
			episode: 4,
			currentTime: 200,
			duration: 1440,
			provider: "tryembed",
			track: "dub",
			title: null,
			coverImage: null,
		});
		repo.syncHistoryMetadata(101, "Solo Leveling", "https://example.com/sl.jpg");

		const cw = repo.getContinueWatching(10);
		expect(cw).toHaveLength(1);
		expect(cw[0]?.episode).toBe(4);
		expect(cw[0]?.title).toBe("Solo Leveling");

		const resume = repo.getEpisodeResume(101, 3);
		expect(resume?.resumeSeconds).toBe(540);

		repo.clearWatchHistory();
		expect(repo.getWatchHistory()).toEqual([]);

		ctx.close();
	});

	test("preserves preferences and user library when clearing API cache", () => {
		const ctx = createDatabase(":memory:");
		const repo = new LocalSqliteUserDataRepository(ctx);

		repo.saveWatchlistStatus({
			animeId: 99,
			title: "Frieren",
			status: "watching",
		});
		repo.setAppPreference("defaultProvider", "animeembed");
		repo.setAppPreference("defaultTrack", "sub");
		repo.setAppPreference("autoNext", false);
		repo.setAppPreference("themeMode", "eva_01");

		ctx.setCache("anilist_home_bundle_v2", { trending: [{ id: 1 }] }, 3600);
		expect(ctx.getFreshCache<{ trending: unknown[] }>("anilist_home_bundle_v2")?.trending).toHaveLength(1);

		// Expired fresh cache vs stale fallback
		ctx.db
			.query("UPDATE api_cache SET expires_at = ? WHERE cache_key = ?")
			.run(Date.now() - 5000, "anilist_home_bundle_v2");
		expect(ctx.getFreshCache("anilist_home_bundle_v2")).toBeNull();
		expect(ctx.getStaleCache<{ trending: unknown[] }>("anilist_home_bundle_v2")?.trending).toHaveLength(1);

		ctx.clearAllApiCache();
		expect(ctx.getStaleCache("anilist_home_bundle_v2")).toBeNull();

		const prefs = repo.getPreferences();
		expect(prefs.defaultProvider).toBe("animeembed");
		expect(prefs.defaultTrack).toBe("sub");
		expect(prefs.autoNext).toBe(false);
		expect(prefs.themeMode).toBe("eva_01");
		expect(repo.getWatchlist()).toHaveLength(1);

		ctx.close();
	});
});

describe("AniZipService normalization", () => {
	test("filters non-numeric special keys, resolves title fallbacks, and sorts ascending", () => {
		const raw = {
			S1: { episodeNumber: 0, title: { en: "Special 1" } },
			OP1: { title: { en: "Opening" } },
			"12": {
				episodeNumber: 12,
				title: { "x-jat": "Dai Juuni Wa" },
				airdate: "2024-03-22",
				length: 24,
			},
			"2": {
				episodeNumber: 2,
				title: { en: "It Didn't Have to Be Magic", ja: "魔法じゃなくても" },
				airDate: "2023-10-06",
				image: "https://example.com/ep2.jpg",
				runtime: 24,
			},
			"1": {
				episode: 1,
				title: {},
			},
		};

		const normalized = normalizeAniZipEpisodes(raw);
		expect(normalized.map((e) => e.episode_number)).toEqual([1, 2, 12]);
		expect(normalized[0]?.title).toBe("Episode 1");
		expect(normalized[1]?.title).toBe("It Didn't Have to Be Magic");
		expect(normalized[1]?.aired).toBe("2023-10-06");
		expect(normalized[2]?.title).toBe("Dai Juuni Wa");
		expect(normalized[2]?.aired).toBe("2024-03-22");
		expect(normalized[2]?.runtime).toBe(24);
	});
});

describe("StreamProviderService", () => {
	test("normalizes providers and tracks correctly", () => {
		expect(Object.keys(STREAM_PROVIDERS)).toEqual([
			"aniembed",
			"megabuzz",
			"animeembed",
			"tryembed",
			"vidnest",
		]);
		expect(normalizeProvider("aniembed")).toBe("aniembed");
		expect(normalizeProvider("megaplay")).toBe("megabuzz");
		expect(normalizeProvider("ANIMEEMBED")).toBe("animeembed");
		expect(normalizeProvider("unknown_host")).toBe("aniembed");

		expect(normalizeTrack("SUB")).toBe("sub");
		expect(normalizeTrack("dub")).toBe("dub");
		expect(normalizeTrack("other")).toBe("dub");
	});

	test("builds exact embed URLs and navigation lock rules for all 5 providers", () => {
		const aniEmbed = buildStreamEmbed({
			animeId: 154587,
			episode: 5,
			provider: "aniembed",
			track: "dub",
			resumeSeconds: 210,
		});
		expect(aniEmbed.url).toContain("https://aniembed.se/e/154587/5");
		expect(aniEmbed.url).toContain("lang=dub");
		expect(aniEmbed.url).toContain("autoplay=1");
		expect(aniEmbed.url).toContain("hasPrev=1");
		expect(aniEmbed.url).toContain("hasNext=1");
		expect(aniEmbed.url).toContain("t=210");
		expect(aniEmbed.base_url).toBe("https://aniembed.se");

		const mega = buildStreamEmbed({
			animeId: 154587,
			episode: 5,
			provider: "megabuzz",
			track: "dub",
			resumeSeconds: 320,
		});
		expect(mega.url).toContain("https://megaplay.buzz/stream/ani/154587/5/dub");
		expect(mega.url).toContain("oa=320");
		expect(mega.url).toContain("progress=320");
		expect(mega.url).toContain("time=320");
		expect(mega.base_url).toBe("https://megaplay.buzz");

		const animeEmbed = buildStreamEmbed({
			animeId: 154587,
			episode: 5,
			provider: "animeembed",
			track: "sub",
			resumeSeconds: 180,
			autoSkip: true,
			autoNext: false,
		});
		expect(animeEmbed.url).toContain("https://animeembed.com/embed/ani/154587/5");
		expect(animeEmbed.url).toContain("track=sub");
		expect(animeEmbed.url).toContain("autoSkip=1");
		expect(animeEmbed.url).toContain("autoNext=0");
		expect(animeEmbed.url).toContain("start=180");

		const tryEmbed = buildStreamEmbed({
			animeId: 154587,
			episode: 5,
			provider: "tryembed",
			track: "dub",
			resumeSeconds: 95,
		});
		expect(tryEmbed.url).toContain("https://tryembed.us.cc/embed/anime/154587/5/dub");
		expect(tryEmbed.url).toContain("skin=silicon");
		expect(tryEmbed.url).toContain("startAt=95");

		const vidnest = buildStreamEmbed({
			animeId: 154587,
			episode: 5,
			provider: "vidnest",
			track: "sub",
			resumeSeconds: 45,
			forceReloadToken: 2,
		});
		expect(vidnest.url).toBe("https://vidnest.fun/anime/154587/5/sub?startAt=45&_r=2");

		const rules = buildNavigationRules("http://127.0.0.1:54321");
		expect(rules[0]).toBe("*");
		expect(rules).toContain("^intent:*");
		expect(rules).toContain("^market:*");
		expect(rules).toContain("http://127.0.0.1:54321/*");
		for (const kw of AD_KEYWORDS) {
			expect(rules).toContain(`^*://*${kw}*`);
		}

		expect(isAllowedStreamUrl("https://aniembed.se/e/154587/1?lang=dub")).toBe(true);
		expect(isAllowedStreamUrl("https://megaplay.buzz/stream/ani/154587/1/dub")).toBe(true);
		expect(isAllowedStreamUrl("https://sub.tryembed.us.cc/embed/1")).toBe(true);
		expect(isAllowedStreamUrl("https://evil-ad-site.example/bad")).toBe(false);
		expect(isAllowedStreamUrl("javascript:alert(1)")).toBe(false);
	});
});

describe("Local Player Server", () => {
	test("serves preload.js, validates trusted stream hosts, and secures progress endpoint", async () => {
		const recorded: Array<{ animeId: number; episode: number; currentTime: number }> = [];
		const server = startPlayerServer({
			onProgress(payload) {
				recorded.push({
					animeId: payload.animeId,
					episode: payload.episode,
					currentTime: payload.currentTime,
				});
			},
		});

		try {
			const preloadRes = await fetch(`${server.baseUrl}/preload.js`);
			expect(preloadRes.status).toBe(200);
			const preloadText = await preloadRes.text();
			expect(preloadText).toContain("window.open");
			expect(preloadText).toContain("lockWindowOpen");
			expect(preloadText).toContain("/internal/session");
			expect(preloadText).toContain("requestFullscreen");
			expect(preloadText).toContain("popads.net");

			const playerUrl = server.buildPlayerUrl({
				src: "https://megaplay.buzz/stream/ani/154587/1/dub?autoPlay=true&q=720",
				animeId: 154587,
				episode: 1,
				provider: "megabuzz",
				track: "dub",
			});
			const okRes = await fetch(playerUrl);
			expect(okRes.status).toBe(200);
			const okHtml = await okRes.text();
			expect(okHtml).toContain('referrerpolicy="origin"');
			expect(okHtml).toContain("https://megaplay.buzz/stream/ani/154587/1/dub?autoPlay=true&amp;q=720");

			const badRes = await fetch(
				`${server.baseUrl}/player?src=${encodeURIComponent("https://evil-ad-site.example/bad")}`,
			);
			expect(badRes.status).toBe(403);

			const unauthProgress = await fetch(`${server.baseUrl}/progress`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ animeId: 154587, episode: 1, currentTime: 42 }),
			});
			expect(unauthProgress.status).toBe(403);

			const authProgress = await fetch(`${server.baseUrl}/progress`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"X-Player-Token": server.sessionToken,
				},
				body: JSON.stringify({
					animeId: 154587,
					episode: 2,
					provider: "megabuzz",
					track: "dub",
					currentTime: 185,
					duration: 1440,
					eventType: "timeupdate",
				}),
			});
			expect(authProgress.status).toBe(200);
			expect(recorded).toEqual([{ animeId: 154587, episode: 2, currentTime: 185 }]);
		} finally {
			server.stop();
		}
	});
});

describe("ThemeService", () => {
	test("provides all 14 anime presets, HSL conversion, and dynamic/live RGB modes", () => {
		expect(Object.keys(THEME_PRESETS)).toHaveLength(14);
		for (const preset of Object.values(THEME_PRESETS)) {
			expect(preset.dark.primary).toMatch(/^#[0-9A-F]{6}$/);
			expect(preset.light.primary).toMatch(/^#[0-9A-F]{6}$/);
		}

		expect(hslToHex(0, 100, 50)).toBe("#FF0000");
		expect(hslToHex(120, 100, 50)).toBe("#00FF00");
		expect(hslToHex(240, 100, 50)).toBe("#0000FF");

		const eva = resolveThemeState("eva_01", "dark");
		expect(eva.activeKey).toBe("eva_01");
		expect(eva.tokens.primary).toBe("#8B5CF6");

		const oled = resolveThemeState("obsidian_oled", "dark");
		expect(oled.activeKey).toBe("obsidian_oled");
		expect(oled.tokens.background).toBe("#000000");

		const rgb = resolveThemeState("rgb_cycle", "dark");
		expect(rgb.activeKey).toBe("rgb_cycle");
		expect(rgb.tokens.primary).toMatch(/^#[0-9A-F]{6}$/);

		const random = resolveThemeState("random", "light", "gojo_infinity");
		expect(random.activeKey).toBe("gojo_infinity");
		expect(random.tokens.primary).toBe("#0284C7");
	});
});

describe("OtaUpdaterService", () => {
	test("compares semantic versions and runs interactive check -> background download -> defer/apply lifecycle", async () => {
		expect(compareSemver("1.1.0", "1.0.0")).toBe(1);
		expect(compareSemver("1.0.0", "1.0.0")).toBe(0);
		expect(compareSemver("1.0.0", "1.0.2")).toBe(-1);

		const emittedPhases: string[] = [];
		const updater = new OtaUpdaterService({
			appRootDir: process.cwd(),
			stagingDir: `${process.cwd()}/artifacts/.ota-test-stage`,
			isPortable: false,
			defaultVersion: "1.0.0",
			getFeedUrl: () => "",
			getAutoDownload: () => false,
			getAutoApplyOnClose: () => true,
			onStateChange: (s) => {
				emittedPhases.push(s.phase);
			},
		});

		expect(updater.getState().currentVersion).toBe("1.0.0");

		const available = await updater.checkForUpdate({
			manual: true,
			simulateDemo: true,
		});
		expect(available.phase).toBe("available");
		expect(available.availableVersion).toBe("1.1.0");

		const ready = await updater.downloadUpdate();
		expect(ready.phase).toBe("ready");
		expect(ready.downloadProgress).toBe(100);
		expect(ready.deferredToExit).toBe(true);

		const deferred = updater.setDeferredToExit(false);
		expect(deferred.deferredToExit).toBe(false);

		const applied = await updater.applyUpdateNow();
		expect(applied.ok).toBe(true);
		expect(updater.getState().phase).toBe("up-to-date");
		expect(updater.getState().currentVersion).toBe("1.1.0");
		expect(emittedPhases).toContain("checking");
		expect(emittedPhases).toContain("available");
		expect(emittedPhases).toContain("downloading");
		expect(emittedPhases).toContain("ready");

		const cl = extractChangelogForVersion("1.0.0");
		expect(cl).not.toBeNull();
		expect(cl?.version).toBe("1.0.0");
		expect(cl?.notes).toContain("Sandboxed Cinema Player");
	});
});

