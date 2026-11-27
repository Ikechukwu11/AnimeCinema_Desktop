import { api, escapeHtml, getAnimeCover, getAnimeTitle } from "../rpc.js";
import { icon } from "../icons.js";

export async function renderSearchView(ctx) {
	ctx.setTitle("Search & Discover");

	const genres = ctx.constants?.genres || [];
	const formats = ctx.constants?.formats || {};
	const sorts = ctx.constants?.sorts || {};

	let query = ctx.route.query.get("q") || "";
	let selectedGenre = ctx.route.query.get("genre") || null;
	let selectedFormat = null;
	let selectedSort = "POPULARITY_DESC";
	let results = [];
	let trendingDiscovery = [];
	let isSearching = false;
	let debounceTimer = null;
	let searchSeq = 0;

	function hasActiveFilters() {
		return (
			query.trim().length >= 2 ||
			Boolean(selectedGenre) ||
			Boolean(selectedFormat) ||
			selectedSort !== "POPULARITY_DESC"
		);
	}

	function renderResultCard(anime) {
		const title = escapeHtml(getAnimeTitle(anime));
		const cover = escapeHtml(getAnimeCover(anime));
		const score = anime.averageScore
			? `<span class="anime-card-score">${icon("star")} ${anime.averageScore}%</span>`
			: "";
		const format = anime.format
			? `<span class="anime-card-format">${escapeHtml(anime.format)}</span>`
			: "";
		const meta = [
			anime.episodes ? `${anime.episodes} eps` : null,
			anime.seasonYear || null,
		]
			.filter(Boolean)
			.join(" • ");
		const genreLine = Array.isArray(anime.genres)
			? anime.genres.slice(0, 3).join(" • ")
			: "";

		return `
			<article class="anime-card" data-nav="/anime/${anime.id}">
				<div class="anime-card-thumb">
					${cover ? `<img src="${cover}" alt="${title}" loading="lazy" />` : ""}
					${score}
					${format}
				</div>
				<h3 class="anime-card-title" title="${title}">${title}</h3>
				${meta ? `<div class="anime-card-sub">${escapeHtml(meta)}</div>` : ""}
				${genreLine ? `<div class="anime-card-sub">${escapeHtml(genreLine)}</div>` : ""}
			</article>
		`;
	}

	function renderBody() {
		const bodyEl = ctx.root.querySelector("#search-results-body");
		if (!bodyEl) return;

		if (isSearching && results.length === 0) {
			let skel = "";
			for (let i = 0; i < 10; i++) {
				skel += `
					<div class="anime-card">
						<div class="anime-card-thumb skeleton"></div>
						<div class="skeleton" style="height:14px;width:80%;"></div>
					</div>
				`;
			}
			bodyEl.innerHTML = `<div class="poster-grid">${skel}</div>`;
			return;
		}

		if (hasActiveFilters() && results.length === 0) {
			bodyEl.innerHTML = `
				<div class="empty-state">
					<strong>No matching anime found</strong>
					<span>Try adjusting your search keywords, genre, or format filters.</span>
				</div>
			`;
			return;
		}

		if (results.length > 0) {
			bodyEl.innerHTML = `<div class="poster-grid">${results.map(renderResultCard).join("")}</div>`;
			return;
		}

		bodyEl.innerHTML = `
			<div class="section-block">
				<div class="surface-card">
					<strong>Explore Anime</strong>
					<div style="color:var(--theme-on-surface-variant);margin-top:4px;font-size:13px;">
						Type at least 2 characters above or click a genre/format filter chip to browse the catalog.
					</div>
				</div>
				${
					trendingDiscovery.length > 0
						? `
							<div class="section-header" style="margin-top:10px;">
								<h2 class="section-title">Trending Right Now</h2>
							</div>
							<div class="poster-grid">
								${trendingDiscovery.map(renderResultCard).join("")}
							</div>
						`
						: ""
				}
			</div>
		`;
	}

	function renderFilters() {
		const filtersEl = ctx.root.querySelector("#search-filters-area");
		if (!filtersEl) return;

		filtersEl.innerHTML = `
			<div class="chip-scroll">
				<button class="chip ${!selectedGenre ? "active" : ""}" data-genre="">All Genres</button>
				${genres
					.map(
						(g) =>
							`<button class="chip ${selectedGenre === g ? "active" : ""}" data-genre="${escapeHtml(g)}">${escapeHtml(g)}</button>`,
					)
					.join("")}
			</div>
			<div class="chip-strip">
				${Object.entries(formats)
					.map(
						([k, label]) =>
							`<button class="chip ${selectedFormat === k ? "active-secondary" : ""}" data-format="${escapeHtml(k)}">${escapeHtml(label)}</button>`,
					)
					.join("")}
				<span style="color:var(--theme-outline);margin:0 4px;">|</span>
				${Object.entries(sorts)
					.map(
						([k, label]) =>
							`<button class="chip ${selectedSort === k ? "active-accent" : ""}" data-sort="${escapeHtml(k)}">${escapeHtml(label)}</button>`,
					)
					.join("")}
				${
					hasActiveFilters()
						? `<button id="search-reset-btn" class="btn btn-danger btn-sm">Reset</button>`
						: ""
				}
			</div>
		`;
	}

	async function executeSearch() {
		if (!hasActiveFilters()) {
			results = [];
			isSearching = false;
			renderBody();
			return;
		}

		const seq = ++searchSeq;
		isSearching = true;
		renderBody();

		try {
			const items = await api.searchAnime({
				query: query.trim(),
				genre: selectedGenre,
				format: selectedFormat,
				sort: selectedSort,
				page: 1,
				perPage: 24,
			});
			if (seq !== searchSeq || !ctx.isActive()) return;
			results = items || [];
		} catch (err) {
			console.warn("[Search] Failed:", err);
			if (seq === searchSeq) results = [];
		} finally {
			if (seq === searchSeq && ctx.isActive()) {
				isSearching = false;
				renderBody();
			}
		}
	}

	ctx.root.innerHTML = `
		<div class="page-stack" style="gap: 18px;">
			<input
				id="search-page-input"
				class="input-control"
				type="search"
				placeholder="Search anime titles (e.g., Frieren, Attack on Titan, Dandadan)..."
				value="${escapeHtml(query)}"
			/>
			<div id="search-filters-area" style="display:flex;flex-direction:column;gap:10px;"></div>
			<div id="search-results-body"></div>
		</div>
	`;

	const inputEl = ctx.root.querySelector("#search-page-input");
	const filtersEl = ctx.root.querySelector("#search-filters-area");

	inputEl.addEventListener("input", () => {
		query = inputEl.value;
		if (debounceTimer) clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => {
			renderFilters();
			void executeSearch();
		}, 400);
	});

	filtersEl.addEventListener("click", (e) => {
		const gBtn = e.target.closest("[data-genre]");
		if (gBtn) {
			const val = gBtn.getAttribute("data-genre") || null;
			selectedGenre = selectedGenre === val ? null : val;
			renderFilters();
			void executeSearch();
			return;
		}

		const fBtn = e.target.closest("[data-format]");
		if (fBtn) {
			const val = fBtn.getAttribute("data-format");
			selectedFormat = selectedFormat === val ? null : val;
			renderFilters();
			void executeSearch();
			return;
		}

		const sBtn = e.target.closest("[data-sort]");
		if (sBtn) {
			selectedSort = sBtn.getAttribute("data-sort") || "POPULARITY_DESC";
			renderFilters();
			void executeSearch();
			return;
		}

		if (e.target.closest("#search-reset-btn")) {
			query = "";
			selectedGenre = null;
			selectedFormat = null;
			selectedSort = "POPULARITY_DESC";
			inputEl.value = "";
			results = [];
			isSearching = false;
			renderFilters();
			renderBody();
		}
	});

	renderFilters();

	const cachedHome = await api.getCachedHomeBundle().catch(() => null);
	if (cachedHome?.trending?.length) {
		trendingDiscovery = cachedHome.trending.slice(0, 10);
	}
	renderBody();

	if (hasActiveFilters()) {
		void executeSearch();
	} else {
		inputEl.focus();
	}

	return () => {
		if (debounceTimer) clearTimeout(debounceTimer);
	};
}

