import {
	api,
	closeModal,
	escapeHtml,
	getAnimeCover,
	getAnimeTitle,
	openModal,
	showToast,
	stripHtml,
} from "../rpc.js";
import { icon } from "../icons.js";

const EPISODES_PER_RANGE = 50;

function formatAirDate(raw) {
	if (!raw) return "";
	const dt = new Date(raw);
	if (Number.isNaN(dt.getTime())) return String(raw);
	return dt.toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
}

export async function renderDetailView(ctx) {
	const animeId = Number(ctx.route.params.id);
	const statuses = ctx.constants?.watchlistStatuses || {
		watching: "Watching",
		plan_to_watch: "Plan to Watch",
		completed: "Completed",
		on_hold: "On Hold",
		dropped: "Dropped",
	};

	ctx.setTitle("Anime Details");

	let anime = null;
	let episodes = [];
	let watchlistEntry = null;
	let resumeEpisode = null;
	let isLoadingDetails = true;
	let isLoadingEpisodes = false;
	let searchQuery = "";
	let selectedRangeIndex = 0;

	function computeTotalEpisodes() {
		let total = Number(anime?.episodes || 0);
		if (total <= 0 && anime?.nextAiringEpisode?.episode) {
			total = Math.max(1, Number(anime.nextAiringEpisode.episode) - 1);
		}
		for (const ep of episodes) {
			const num = Number(ep.episode_number || ep.mal_id || 0);
			if (num > total) {
				total = num;
			}
		}
		if (episodes.length > total) {
			total = episodes.length;
		}
		if (resumeEpisode && resumeEpisode > total) {
			total = resumeEpisode;
		}
		return Math.max(0, total);
	}

	function computeRanges(total) {
		if (total <= 0) return [];
		const numRanges = Math.ceil(total / EPISODES_PER_RANGE);
		const ranges = [];
		for (let i = 0; i < numRanges; i++) {
			const start = i * EPISODES_PER_RANGE + 1;
			const end = Math.min(total, (i + 1) * EPISODES_PER_RANGE);
			ranges.push({ index: i, label: `${start}–${end}`, start, end });
		}
		return ranges;
	}

	function getEpisodeMap() {
		const map = new Map();
		for (const ep of episodes) {
			const num = Number(ep.episode_number || ep.mal_id || 0);
			if (num > 0) {
				map.set(num, ep);
			}
		}
		return map;
	}

	function renderEpisodeList() {
		const wrap = ctx.root.querySelector("#detail-ep-list-wrap");
		if (!wrap) return;

		const total = computeTotalEpisodes();
		const countEl = ctx.root.querySelector("#detail-ep-total-badge");
		if (countEl) {
			countEl.textContent = total > 0 ? `${total} total` : "";
		}

		if (total <= 0) {
			wrap.innerHTML = isLoadingEpisodes
				? `
					<div class="episode-list">
						<div class="skeleton" style="height:60px;"></div>
						<div class="skeleton" style="height:60px;"></div>
						<div class="skeleton" style="height:60px;"></div>
					</div>
				`
				: `
					<div class="empty-state" style="padding:28px;">
						<span>Episodes will appear once available.</span>
					</div>
				`;
			return;
		}

		const ranges = computeRanges(total);
		if (selectedRangeIndex >= ranges.length) {
			selectedRangeIndex = 0;
		}

		const epMap = getEpisodeMap();
		const q = searchQuery.trim().toLowerCase();

		const visibleNums = [];
		if (q) {
			for (let epNum = 1; epNum <= total; epNum++) {
				const meta = epMap.get(epNum);
				const epTitle = String(meta?.title || `Episode ${epNum}`).toLowerCase();
				if (String(epNum).includes(q) || epTitle.includes(q)) {
					visibleNums.push(epNum);
					if (visibleNums.length >= EPISODES_PER_RANGE) break;
				}
			}
		} else {
			const activeRange = ranges[selectedRangeIndex] || { start: 1, end: total };
			for (let epNum = activeRange.start; epNum <= activeRange.end; epNum++) {
				visibleNums.push(epNum);
			}
		}

		const rangeChipsHtml =
			ranges.length > 1 && !q
				? `
					<div class="chip-scroll">
						${ranges
							.map(
								(r) =>
									`<button type="button" class="chip ${selectedRangeIndex === r.index ? "active-secondary" : ""}" data-detail-range="${r.index}">${r.label}</button>`,
							)
							.join("")}
					</div>
				`
				: "";

		const rowsHtml =
			visibleNums.length > 0
				? visibleNums
						.map((epNum) => {
							const ep = epMap.get(epNum);
							const epTitle = escapeHtml(ep?.title || `Episode ${epNum}`);
							const thumb = ep?.image
								? `<img class="episode-thumb" src="${escapeHtml(ep.image)}" alt="${epTitle}" loading="lazy" />`
								: "";
							const isResume = resumeEpisode === epNum;
							const metaParts = [
								isResume ? "Last watched" : null,
								ep?.aired ? `Aired ${formatAirDate(ep.aired)}` : null,
								ep?.runtime ? `${ep.runtime} min` : null,
							].filter(Boolean);
							return `
								<div class="episode-row ${isResume ? "active" : ""}" data-nav="/watch/${animeId}/${epNum}">
									<div class="episode-num-box">${epNum}</div>
									${thumb}
									<div class="episode-info">
										<div class="episode-title">${epTitle}</div>
										${
											metaParts.length
												? `<div class="episode-sub" ${isResume ? 'style="color:var(--theme-primary);font-weight:700;"' : ""}>${escapeHtml(metaParts.join(" • "))}</div>`
												: ""
										}
									</div>
									<span style="color:var(--theme-primary);display:inline-flex;">${icon("play")}</span>
								</div>
							`;
						})
						.join("")
				: `
					<div class="empty-state" style="padding:24px;">
						<span>No matching episodes found for "${escapeHtml(searchQuery.trim())}".</span>
					</div>
				`;

		wrap.innerHTML = `
			${rangeChipsHtml}
			<div class="detail-ep-scroll">
				<div class="episode-list">${rowsHtml}</div>
			</div>
		`;

		wrap.querySelectorAll("[data-detail-range]").forEach((btn) => {
			btn.addEventListener("click", () => {
				selectedRangeIndex = Number(btn.getAttribute("data-detail-range") || 0);
				renderEpisodeList();
			});
		});
	}

	function openStatusModal() {
		if (!anime) return;
		const title = getAnimeTitle(anime);
		const cover = getAnimeCover(anime);
		const inList = Boolean(watchlistEntry);
		const activeStatus = watchlistEntry?.status || "plan_to_watch";

		const buttonsHtml = Object.entries(statuses)
			.map(([key, label]) => {
				const isCurrent = inList && activeStatus === key;
				return `
					<button
						type="button"
						class="btn ${isCurrent ? "btn-primary" : "btn-surface"}"
						style="width:100%;justify-content:space-between;"
						data-pick-status="${escapeHtml(key)}"
					>
						<span>${escapeHtml(label)}</span>
						${isCurrent ? icon("check") : ""}
					</button>
				`;
			})
			.join("");

		openModal(
			`
				<div style="display:flex;align-items:center;justify-content:space-between;">
					<h3 style="margin:0;font-size:17px;">Watchlist Status</h3>
					<button type="button" class="icon-btn-sm" id="modal-close-x">✕</button>
				</div>
				<div style="font-size:12.5px;color:var(--theme-on-surface-variant);">
					Choose a category for <strong>${escapeHtml(title)}</strong>:
				</div>
				<div style="display:flex;flex-direction:column;gap:8px;">
					${buttonsHtml}
				</div>
				${
					inList
						? `<button type="button" id="modal-remove-wl" class="btn btn-danger" style="width:100%;margin-top:4px;">Remove from Watchlist</button>`
						: ""
				}
			`,
			(card) => {
				card.querySelector("#modal-close-x")?.addEventListener("click", closeModal);
				card.querySelectorAll("[data-pick-status]").forEach((btn) => {
					btn.addEventListener("click", async () => {
						const chosen = btn.getAttribute("data-pick-status");
						watchlistEntry = await api.saveWatchlistStatus({
							animeId,
							title,
							coverImage: cover,
							status: chosen,
						});
						closeModal();
						await ctx.refreshBadges();
						showToast(`Saved as ${statuses[chosen] || chosen}`);
						paint();
					});
				});
				card.querySelector("#modal-remove-wl")?.addEventListener("click", async () => {
					await api.removeWatchlistItem(animeId);
					watchlistEntry = null;
					closeModal();
					await ctx.refreshBadges();
					showToast("Removed from Watchlist");
					paint();
				});
			},
		);
	}

	function paint() {
		if (!ctx.isActive()) return;

		if (isLoadingDetails && !anime) {
			ctx.root.innerHTML = `
				<div class="page-stack">
					<div class="skeleton" style="height: 300px; border-radius: 20px;"></div>
					<div class="skeleton" style="height: 110px;"></div>
					<div class="skeleton" style="height: 220px;"></div>
				</div>
			`;
			return;
		}

		if (!anime) {
			ctx.root.innerHTML = `
				<div class="empty-state">
					<strong>Anime details not available</strong>
					<span>Failed to load metadata from AniList.</span>
					<button type="button" id="detail-retry-btn" class="btn btn-primary btn-sm">Retry</button>
				</div>
			`;
			ctx.root.querySelector("#detail-retry-btn")?.addEventListener("click", () => {
				void loadDetails();
			});
			return;
		}

		const title = getAnimeTitle(anime);
		ctx.setTitle(title);

		const banner = escapeHtml(anime.bannerImage || getAnimeCover(anime, true));
		const poster = escapeHtml(getAnimeCover(anime, true));
		const nativeTitle = anime.title?.native ? escapeHtml(anime.title.native) : "";
		const studio = escapeHtml(anime.studios?.nodes?.[0]?.name || "Unknown Studio");
		const seasonText = escapeHtml(
			[anime.season, anime.seasonYear].filter(Boolean).join(" ") || "TBA",
		);
		const durationText = anime.duration ? `${anime.duration} min` : "24 min";
		const targetWatchEp = resumeEpisode || 1;
		const nextAiring = anime.nextAiringEpisode;
		let airingBadge = "";
		if (nextAiring?.episode) {
			const days =
				typeof nextAiring.timeUntilAiring === "number"
					? Math.max(0, Math.floor(nextAiring.timeUntilAiring / 86400))
					: null;
			const when = days !== null ? (days === 0 ? "today" : `in ${days}d`) : "soon";
			airingBadge = `
				<span class="badge-soft" style="border-color:var(--theme-primary);color:var(--theme-primary);align-self:flex-start;">
					${icon("clock")} Ep ${nextAiring.episode} airs ${when}
				</span>
			`;
		}

		const relations = (anime.relations?.edges || []).filter(
			(edge) => (edge.node?.type || "ANIME") === "ANIME",
		);

		const total = computeTotalEpisodes();
		const synopsis = escapeHtml(stripHtml(anime.description));

		ctx.root.innerHTML = `
			<div class="page-stack">
				<section class="detail-hero">
					${banner ? `<img class="detail-banner" src="${banner}" alt="" />` : `<div class="detail-banner" style="background:var(--theme-surface-variant);"></div>`}
					<div class="detail-banner-overlay"></div>
					<div class="detail-header-content">
						<img class="detail-poster" src="${poster}" alt="${escapeHtml(title)}" />
						<div style="display:flex;flex-direction:column;gap:12px;min-width:0;">
							${airingBadge}
							<div>
								<h2 style="margin:0;font-family:var(--font-headline);font-size:28px;line-height:1.15;">${escapeHtml(title)}</h2>
								${nativeTitle ? `<div style="color:var(--theme-on-surface-variant);font-size:13px;margin-top:4px;">${nativeTitle}</div>` : ""}
							</div>
							<div style="display:flex;align-items:center;flex-wrap:wrap;gap:10px;">
								<span class="score-pill">${icon("star")} ${anime.averageScore ?? "N/A"}%</span>
								<span style="color:var(--theme-outline);">•</span>
								<span class="badge-soft">${escapeHtml(anime.format || "TV")}</span>
								<span class="badge-soft">${anime.episodes ?? (total || "?")} Episodes</span>
								${anime.status ? `<span class="badge-primary">${escapeHtml(anime.status.replace(/_/g, " "))}</span>` : ""}
							</div>
							<div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:4px;">
								<button type="button" class="btn btn-primary" data-nav="/watch/${animeId}/${targetWatchEp}">
									${icon("play")} ${resumeEpisode ? `Resume Ep ${resumeEpisode}` : "Watch Ep 1"}
								</button>
								<button type="button" id="detail-watchlist-btn" class="btn ${watchlistEntry ? "btn-secondary" : "btn-surface"}">
									${watchlistEntry ? icon("bookmarkFill") : icon("bookmark")}
									${watchlistEntry ? escapeHtml(watchlistEntry.status_label) : "Add to List"}
								</button>
							</div>
						</div>
					</div>
				</section>

				${
					anime.genres?.length
						? `
							<div class="chip-strip">
								${anime.genres
									.map(
										(g) =>
											`<button type="button" class="chip" data-nav="/search?genre=${encodeURIComponent(g)}">${escapeHtml(g)}</button>`,
									)
									.join("")}
							</div>
						`
						: ""
				}

				<section class="specs-grid">
					<div>
						<div class="spec-label">Studio</div>
						<div class="spec-val">${studio}</div>
					</div>
					<div>
						<div class="spec-label">Season</div>
						<div class="spec-val">${seasonText}</div>
					</div>
					<div>
						<div class="spec-label">Duration</div>
						<div class="spec-val">${escapeHtml(durationText)}</div>
					</div>
				</section>

				${
					synopsis
						? `
							<section class="surface-card">
								<h3 style="margin:0 0 8px;font-size:16px;">Synopsis</h3>
								<p style="margin:0;color:var(--theme-on-surface-variant);line-height:1.65;">${synopsis}</p>
							</section>
						`
						: ""
				}

				${
					relations.length > 0
						? `
							<section class="section-block">
								<h2 class="section-title">Related &amp; Seasons</h2>
								<div class="rail-scroll">
									${relations
										.slice(0, 12)
										.map((rel) => {
											const node = rel.node || {};
											const relTitle = escapeHtml(getAnimeTitle(node));
											const relCover = escapeHtml(getAnimeCover(node));
											const relType = escapeHtml(
												String(rel.relationType || "RELATED").replace(/_/g, " "),
											);
											return `
												<article class="anime-card" style="width:146px;" data-nav="/anime/${node.id}">
													<div class="anime-card-thumb">
														${relCover ? `<img src="${relCover}" alt="${relTitle}" loading="lazy" />` : ""}
													</div>
													<div style="font-size:10.5px;font-weight:800;color:var(--theme-primary);">${relType}</div>
													<h3 class="anime-card-title">${relTitle}</h3>
												</article>
											`;
										})
										.join("")}
								</div>
							</section>
						`
						: ""
				}

				<section class="detail-ep-panel">
					<div class="section-header" style="flex-wrap:wrap;gap:12px;">
						<div style="display:flex;align-items:center;gap:10px;">
							<h2 class="section-title">Episodes</h2>
							<span id="detail-ep-total-badge" style="font-size:12.5px;color:var(--theme-on-surface-variant);font-weight:600;">
								${total > 0 ? `${total} total` : ""}
							</span>
							${isLoadingEpisodes ? `<span class="badge-soft">Loading AniZip metadata...</span>` : ""}
						</div>
						<div style="width:260px;max-width:100%;">
							<input
								id="detail-ep-search"
								class="input-control"
								style="padding:8px 12px;font-size:13px;"
								type="search"
								placeholder="Filter by episode # or title..."
								value="${escapeHtml(searchQuery)}"
							/>
						</div>
					</div>
					<div id="detail-ep-list-wrap" style="display:flex;flex-direction:column;gap:12px;"></div>
				</section>
			</div>
		`;

		ctx.root
			.querySelector("#detail-watchlist-btn")
			?.addEventListener("click", openStatusModal);

		const epSearchInput = ctx.root.querySelector("#detail-ep-search");
		let epTimer = null;
		epSearchInput?.addEventListener("input", () => {
			searchQuery = epSearchInput.value;
			if (epTimer) clearTimeout(epTimer);
			epTimer = setTimeout(() => renderEpisodeList(), 150);
		});

		renderEpisodeList();
	}

	async function loadEpisodes() {
		isLoadingEpisodes = true;
		if (anime) {
			renderEpisodeList();
		}
		try {
			const list = await api.getEpisodes(animeId);
			if (ctx.isActive()) {
				episodes = list || [];
			}
		} catch (err) {
			console.warn("[Detail] AniZip episodes failed:", err);
		} finally {
			isLoadingEpisodes = false;
			if (ctx.isActive()) {
				paint();
			}
		}
	}

	async function loadDetails() {
		isLoadingDetails = true;
		paint();
		try {
			const details = await api.getAnimeDetails(animeId);
			if (!ctx.isActive()) return;
			if (details) {
				anime = details;
			}
		} finally {
			isLoadingDetails = false;
			paint();
			if (anime && episodes.length === 0) {
				void loadEpisodes();
			}
		}
	}

	paint();

	const [cachedDetails, wl, resume] = await Promise.all([
		api.getCachedDetails(animeId).catch(() => null),
		api.getWatchlistEntry(animeId).catch(() => null),
		api.getEpisodeResume(animeId).catch(() => null),
	]);

	watchlistEntry = wl;
	resumeEpisode = resume?.episode || null;
	if (resumeEpisode && resumeEpisode > 1) {
		selectedRangeIndex = Math.floor((resumeEpisode - 1) / EPISODES_PER_RANGE);
	}

	if (cachedDetails) {
		anime = cachedDetails;
		isLoadingDetails = false;
		paint();
		void loadEpisodes();
		if (!("relations" in cachedDetails)) {
			void loadDetails();
		}
	} else {
		await loadDetails();
	}

	return null;
}


