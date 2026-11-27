import {
	api,
	escapeHtml,
	getAnimeCover,
	getAnimeTitle,
	stripHtml,
} from "../rpc.js";
import { icon } from "../icons.js";

const QUICK_GENRES = [
	"Action",
	"Adventure",
	"Fantasy",
	"Romance",
	"Sci-Fi",
	"Comedy",
	"Thriller",
	"Supernatural",
];

function renderPosterCard(anime) {
	const title = escapeHtml(getAnimeTitle(anime));
	const cover = escapeHtml(getAnimeCover(anime));
	const score = anime.averageScore ? `<span class="anime-card-score">${icon("star")} ${anime.averageScore}%</span>` : "";
	const format = anime.format ? `<span class="anime-card-format">${escapeHtml(anime.format)}</span>` : "";
	const metaParts = [anime.seasonYear, anime.episodes ? `${anime.episodes} eps` : null].filter(Boolean);

	return `
		<article class="anime-card" data-nav="/anime/${anime.id}">
			<div class="anime-card-thumb">
				${cover ? `<img src="${cover}" alt="${title}" loading="lazy" />` : ""}
				${score}
				${format}
			</div>
			<h3 class="anime-card-title" title="${title}">${title}</h3>
			${metaParts.length ? `<div class="anime-card-sub">${escapeHtml(metaParts.join(" • "))}</div>` : ""}
		</article>
	`;
}

function renderSkeletonRow(count = 7) {
	let items = "";
	for (let i = 0; i < count; i++) {
		items += `
			<div class="anime-card">
				<div class="anime-card-thumb skeleton"></div>
				<div class="skeleton" style="height: 14px; width: 85%;"></div>
			</div>
		`;
	}
	return `<div class="rail-scroll">${items}</div>`;
}

export async function renderBrowseView(ctx) {
	ctx.setTitle("Browse");

	let bundle = null;
	let continueWatching = [];
	let isInitialLoading = true;
	let isRefreshing = false;

	function paint() {
		if (!ctx.isActive()) return;

		const trending = bundle?.trending || [];
		const popular = bundle?.popular || [];
		const upcoming = bundle?.upcoming || [];
		const hero = trending[0] || null;

		let heroHtml = "";
		if (hero) {
			const heroTitle = escapeHtml(getAnimeTitle(hero));
			const heroImg = escapeHtml(hero.bannerImage || getAnimeCover(hero, true));
			const heroDesc = escapeHtml(stripHtml(hero.description));
			heroHtml = `
				<section class="hero-card">
					<div class="hero-media" data-nav="/anime/${hero.id}">
						${heroImg ? `<img src="${heroImg}" alt="${heroTitle}" />` : ""}
					</div>
					<div class="hero-body">
						<div class="hero-meta-row">
							<div style="display:flex;align-items:center;gap:8px;">
								<span class="badge-primary">Spotlight #1</span>
								${hero.format ? `<span class="badge-soft">${escapeHtml(hero.format)}</span>` : ""}
								${hero.seasonYear ? `<span class="badge-soft">${hero.seasonYear}</span>` : ""}
							</div>
							${hero.averageScore ? `<span class="score-pill">${icon("star")} ${hero.averageScore}%</span>` : ""}
						</div>
						<h2 class="hero-title" data-nav="/anime/${hero.id}">${heroTitle}</h2>
						${heroDesc ? `<p class="hero-desc">${heroDesc}</p>` : ""}
						<div class="hero-actions">
							<button class="btn btn-primary" data-nav="/watch/${hero.id}/1">
								${icon("play")} Watch Ep 1
							</button>
							<button class="btn btn-surface" data-nav="/anime/${hero.id}">
								${icon("info")} Details
							</button>
						</div>
					</div>
				</section>
			`;
		} else if (isInitialLoading) {
			heroHtml = `<div class="skeleton" style="height: 270px; border-radius: 20px;"></div>`;
		}

		const genreStripHtml = `
			<div class="chip-scroll">
				${QUICK_GENRES.map(
					(g) =>
						`<button class="chip" data-nav="/search?genre=${encodeURIComponent(g)}">${escapeHtml(g)}</button>`,
				).join("")}
			</div>
		`;

		let cwHtml = "";
		if (continueWatching.length > 0) {
			cwHtml = `
				<section class="section-block">
					<div class="section-header">
						<h2 class="section-title">${icon("play")} Continue Watching</h2>
						<button class="btn btn-surface btn-sm" data-nav="/catalog?tab=history">View History</button>
					</div>
					<div class="rail-scroll">
						${continueWatching
							.map((cw) => {
								const title = escapeHtml(cw.title || `Anime #${cw.anime_id}`);
								const cover = escapeHtml(cw.cover_image || "");
								const pct = Math.min(100, Math.max(1, Number(cw.progress_pct || 5)));
								return `
									<article class="cw-card" data-nav="/watch/${cw.anime_id}/${cw.episode}">
										<div class="cw-top">
											${cover ? `<img class="cw-cover" src="${cover}" alt="${title}" loading="lazy" />` : `<div class="cw-cover" style="display:flex;align-items:center;justify-content:center;color:var(--theme-primary);">${icon("play")}</div>`}
											<div class="cw-meta">
												<div class="cw-title">${title}</div>
												<div class="cw-ep">Episode ${cw.episode}</div>
												<div class="cw-pct">${pct}% watched</div>
											</div>
										</div>
										<div class="progress-track">
											<div class="progress-fill" style="width:${pct}%"></div>
										</div>
									</article>
								`;
							})
							.join("")}
					</div>
				</section>
			`;
		}

		const emptyNotice =
			!isInitialLoading && trending.length === 0 && popular.length === 0
				? `
					<div class="empty-state">
						<strong>Unable to reach AniList right now</strong>
						<span>Check your internet connection and try refreshing.</span>
						<button id="browse-retry-btn" class="btn btn-primary btn-sm">Retry</button>
					</div>
				`
				: "";

		ctx.root.innerHTML = `
			<div class="page-stack">
				${heroHtml}
				${genreStripHtml}
				${cwHtml}
				${emptyNotice}
				<section class="section-block">
					<div class="section-header">
						<h2 class="section-title">Trending Now</h2>
						${isRefreshing ? `<span class="badge-soft">Syncing...</span>` : ""}
					</div>
					${
						isInitialLoading && trending.length === 0
							? renderSkeletonRow()
							: `<div class="rail-scroll">${trending.map(renderPosterCard).join("")}</div>`
					}
				</section>

				<section class="section-block">
					<div class="section-header">
						<h2 class="section-title">Most Popular</h2>
					</div>
					${
						isInitialLoading && popular.length === 0
							? renderSkeletonRow()
							: `<div class="rail-scroll">${popular.map(renderPosterCard).join("")}</div>`
					}
				</section>

				<section class="section-block">
					<div class="section-header">
						<h2 class="section-title">Upcoming Releases</h2>
					</div>
					${
						isInitialLoading && upcoming.length === 0
							? renderSkeletonRow()
							: `<div class="rail-scroll">${upcoming.map(renderPosterCard).join("")}</div>`
					}
				</section>
			</div>
		`;

		const retryBtn = ctx.root.querySelector("#browse-retry-btn");
		if (retryBtn) {
			retryBtn.addEventListener("click", () => refreshFromNetwork());
		}
	}

	async function refreshFromNetwork() {
		isRefreshing = true;
		paint();
		try {
			const fresh = await api.getHomeBundle(12);
			if (fresh && (fresh.trending?.length || fresh.popular?.length || fresh.upcoming?.length)) {
				bundle = fresh;
			}
		} catch (err) {
			console.warn("[Browse] Home bundle fetch failed:", err);
		} finally {
			isRefreshing = false;
			isInitialLoading = false;
			paint();
		}
	}

	// Render cached bundle + Continue Watching immediately (SWR pattern)
	paint();
	const [cachedBundle, cwItems] = await Promise.all([
		api.getCachedHomeBundle().catch(() => null),
		api.getContinueWatching(10).catch(() => []),
	]);

	continueWatching = cwItems || [];
	if (cachedBundle && cachedBundle.trending?.length) {
		bundle = cachedBundle;
		isInitialLoading = false;
	}
	paint();

	// Background sync
	void refreshFromNetwork();

	return null;
}

