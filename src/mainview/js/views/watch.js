import { api, escapeHtml, getAnimeCover, getAnimeTitle, showToast } from "../rpc.js";
import { icon } from "../icons.js";
import { updateCurrentRoutePath } from "../router.js";

const EPISODES_PER_RANGE = 50;

export async function renderWatchView(ctx) {
	const animeId = Number(ctx.route.params.id);
	let currentEpisode = Math.max(1, Number(ctx.route.params.episode || 1));

	const providers = ctx.constants?.providers || {};
	const prefs = await api.getPreferences();

	let provider = prefs.defaultProvider || "aniembed";
	let track = prefs.defaultTrack || "dub";
	let autoNext = prefs.autoNext !== false;
	let anime = await api.getCachedDetails(animeId).catch(() => null);
	let aniZipEpisodes = [];
	let searchQuery = "";
	let selectedRangeIndex = Math.floor((currentEpisode - 1) / EPISODES_PER_RANGE);
	let reloadCounter = 0;
	let theaterMode = false;
	let isPlayerFullscreen = false;
	let adsBlockedCount = 0;
	let resizeObserver = null;

	// Fetch stream embed URL BEFORE mounting <electrobun-webview> so initial src is valid
	let embedData = await api.buildStreamEmbed({
		animeId,
		episode: currentEpisode,
		provider,
		track,
		forceReloadToken: reloadCounter,
	});

	if (!ctx.isActive()) return null;

	function computeTotalEpisodes() {
		let total = Number(anime?.episodes || 0);
		if (total <= 0 && anime?.nextAiringEpisode?.episode) {
			total = Math.max(1, Number(anime.nextAiringEpisode.episode) - 1);
		}
		for (const ep of aniZipEpisodes) {
			const num = Number(ep.episode_number || ep.mal_id || 0);
			if (num > total) {
				total = num;
			}
		}
		if (aniZipEpisodes.length > total) {
			total = aniZipEpisodes.length;
		}
		return Math.max(1, total, currentEpisode);
	}

	function computeRanges(total) {
		const numRanges = Math.ceil(total / EPISODES_PER_RANGE);
		const ranges = [];
		for (let i = 0; i < numRanges; i++) {
			const start = i * EPISODES_PER_RANGE + 1;
			const end = Math.min(total, (i + 1) * EPISODES_PER_RANGE);
			ranges.push({ index: i, label: `${start}–${end}`, start, end });
		}
		return ranges;
	}

	function getEpisodeTitleMap() {
		const map = new Map();
		for (const ep of aniZipEpisodes) {
			const num = Number(ep.episode_number || ep.mal_id || 0);
			if (num > 0 && ep.title) {
				map.set(num, ep.title);
			}
		}
		return map;
	}

	function updateShieldBadge() {
		const el = ctx.root.querySelector("#wp-shield-count");
		if (el) {
			el.textContent = adsBlockedCount > 0 ? `${adsBlockedCount} blocked` : "Ad-Shield ON";
		}
	}

	function updateTransportState() {
		const total = computeTotalEpisodes();
		const prevBtn = ctx.root.querySelector("#wp-prev-btn");
		const nextBtn = ctx.root.querySelector("#wp-next-btn");
		if (prevBtn) prevBtn.disabled = currentEpisode <= 1;
		if (nextBtn) nextBtn.disabled = currentEpisode >= total;

		ctx.root.querySelector("#wp-dub-btn")?.classList.toggle("active", track === "dub");
		ctx.root.querySelector("#wp-sub-btn")?.classList.toggle("active", track === "sub");
		updateShieldBadge();
	}

	function syncPlayerBounds() {
		const wv = ctx.root.querySelector("#anime-player-webview");
		if (!wv) return;
		requestAnimationFrame(() => wv.syncDimensions?.(true));
		setTimeout(() => wv.syncDimensions?.(true), 60);
		setTimeout(() => wv.syncDimensions?.(true), 180);
	}

	function toggleTheaterMode() {
		theaterMode = !theaterMode;
		const layout = ctx.root.querySelector("#watch-layout");
		layout?.classList.toggle("theater-mode", theaterMode);
		syncPlayerBounds();
	}

	async function setPlayerFullscreen(targetState) {
		const nextState =
			typeof targetState === "boolean" ? targetState : !isPlayerFullscreen;
		try {
			const res = await api.toggleFullscreen(nextState);
			isPlayerFullscreen =
				typeof res?.isFullScreen === "boolean" ? res.isFullScreen : nextState;
		} catch (err) {
			isPlayerFullscreen = nextState;
			console.warn("[Watch] toggleFullscreen failed:", err);
		}
		document
			.getElementById("app-shell")
			?.classList.toggle("player-fullscreen", isPlayerFullscreen);
		syncPlayerBounds();
	}

	async function toggleWindowFullscreen() {
		await setPlayerFullscreen(!isPlayerFullscreen);
	}

	function mountPlayerWebview() {
		const wrap = ctx.root.querySelector("#watch-player-wrap");
		if (!wrap) return;

		// Replace innerHTML so the previous <electrobun-webview> runs disconnectedCallback()
		// (destroying the old native BrowserView) and a fresh <electrobun-webview> mounts
		// with the new initial src URL (the exact path that works on initial page load & topbar refresh).
		wrap.innerHTML = `
			<electrobun-webview
				id="anime-player-webview"
				sandbox
				partition="persist:animeplayer"
				preload="${escapeHtml(embedData.preload_script || "")}"
				src="${escapeHtml(embedData.player_url)}"
			></electrobun-webview>
		`;

		const wv = wrap.querySelector("#anime-player-webview");
		if (!wv) return;

		wv.on("dom-ready", () => {
			wv.syncDimensions?.(true);
		});

		wv.on("new-window-open", () => {
			adsBlockedCount++;
			updateShieldBadge();
		});

		wv.on("host-message", async (event) => {
			const raw = event?.detail;
			let payload = raw;
			if (typeof raw === "string") {
				try {
					payload = JSON.parse(raw);
				} catch {
					return;
				}
			}
			if (!payload || typeof payload !== "object") return;

			if (payload.type === "ad-blocked") {
				adsBlockedCount++;
				updateShieldBadge();
				return;
			}

			if (payload.type === "toggle-fullscreen") {
				await toggleWindowFullscreen();
				return;
			}

			if (payload.type === "exit-fullscreen") {
				if (isPlayerFullscreen) {
					await setPlayerFullscreen(false);
				}
				return;
			}

			if (payload.type === "player-shortcut") {
				const act = String(payload.action || "");
				if (act === "prev-episode" && currentEpisode > 1) {
					await switchEpisode(currentEpisode - 1);
				} else if (act === "next-episode" && currentEpisode < computeTotalEpisodes()) {
					await switchEpisode(currentEpisode + 1);
				} else if (act === "toggle-theater") {
					toggleTheaterMode();
				} else if (act === "reload-stream") {
					await reloadCurrentStream();
				}
				return;
			}

			if (payload.type === "player-progress") {
				const currentTime = Math.max(0, Math.round(Number(payload.currentTime || 0)));
				const duration = Math.max(0, Math.round(Number(payload.duration || 0)));
				const eventType = String(payload.eventType || "timeupdate");

				try {
					await api.recordWatchProgress({
						animeId,
						episode: currentEpisode,
						currentTime,
						duration,
						provider,
						track,
						title: anime ? getAnimeTitle(anime) : null,
						coverImage: anime ? getAnimeCover(anime) : null,
					});
				} catch {
					// Ignore background sync failures
				}

				if (eventType === "ended" && autoNext && currentEpisode < computeTotalEpisodes()) {
					showToast(`Episode ${currentEpisode} finished — loading Episode ${currentEpisode + 1}`);
					await switchEpisode(currentEpisode + 1);
				}
			}
		});

		syncPlayerBounds();
	}

	function renderShell() {
		const title = getAnimeTitle(anime) || `Anime #${animeId}`;
		ctx.setTitle(`Ep ${currentEpisode} • ${title}`);

		ctx.root.innerHTML = `
			<div id="watch-layout" class="watch-layout ${theaterMode ? "theater-mode" : ""}">
				<div class="watch-stage">
					<div id="watch-player-wrap" class="watch-player-wrap"></div>

					<div class="watch-transport">
						<div style="display:flex;align-items:center;gap:8px;">
							<button type="button" id="wp-prev-btn" class="icon-btn" title="Previous Episode ([)">${icon("chevronLeft")}</button>
							<button type="button" id="wp-next-btn" class="icon-btn" title="Next Episode (])">${icon("chevronRight")}</button>
							<span id="wp-shield-pill" class="shield-pill" title="Popups, redirects & ad scripts blocked">
								${icon("shield")} <span id="wp-shield-count">Ad-Shield ON</span>
							</span>
						</div>

						<div class="segmented">
							<button type="button" id="wp-dub-btn" class="seg-btn ${track === "dub" ? "active" : ""}">DUB</button>
							<button type="button" id="wp-sub-btn" class="seg-btn ${track === "sub" ? "active" : ""}">SUB</button>
						</div>

						<div style="display:flex;align-items:center;gap:8px;">
							<button type="button" id="wp-reload-btn" class="icon-btn" title="Reload Stream (R)">${icon("refresh")}</button>
							<button type="button" id="wp-theater-btn" class="icon-btn" title="Toggle Theater Mode (T)">${icon("theater")}</button>
							<button type="button" id="wp-fullscreen-btn" class="icon-btn" title="Toggle Fullscreen (F / Esc)">${icon("expand")}</button>
						</div>
					</div>

					<div class="watch-shortcuts-bar" aria-label="Keyboard shortcuts">
						<span class="shortcut-hint"><kbd>Space</kbd> / <kbd>K</kbd> Play &amp; Pause</span>
						<span class="shortcut-hint"><kbd>J</kbd> / <kbd>L</kbd> Seek ±10s</span>
						<span class="shortcut-hint"><kbd>[</kbd> / <kbd>]</kbd> Prev / Next Ep</span>
						<span class="shortcut-hint"><kbd>F</kbd> / <kbd>Esc</kbd> Fullscreen / Normal</span>
						<span class="shortcut-hint"><kbd>T</kbd> Theater</span>
						<span class="shortcut-hint"><kbd>R</kbd> Reload</span>
					</div>
				</div>

				<aside class="watch-sidebar" id="watch-sidebar"></aside>
			</div>
		`;

		const wrap = ctx.root.querySelector("#watch-player-wrap");
		if (wrap && typeof ResizeObserver === "function") {
			resizeObserver = new ResizeObserver(() => {
				const wv = wrap.querySelector("#anime-player-webview");
				wv?.syncDimensions?.(true);
			});
			resizeObserver.observe(wrap);
		}

		mountPlayerWebview();

		// Use delegated click handling on ctx.root so transport & sidebar controls
		// always fire reliably even after sidebar or episode list re-renders.
		ctx.root.addEventListener("click", (e) => {
			const target = e.target;
			if (!target || typeof target.closest !== "function") return;

			if (target.closest("#wp-prev-btn")) {
				if (currentEpisode > 1) {
					void switchEpisode(currentEpisode - 1);
				}
				return;
			}
			if (target.closest("#wp-next-btn")) {
				if (currentEpisode < computeTotalEpisodes()) {
					void switchEpisode(currentEpisode + 1);
				}
				return;
			}
			if (target.closest("#wp-dub-btn")) {
				void switchTrack("dub");
				return;
			}
			if (target.closest("#wp-sub-btn")) {
				void switchTrack("sub");
				return;
			}
			if (target.closest("#wp-reload-btn")) {
				void reloadCurrentStream();
				return;
			}
			if (target.closest("#wp-theater-btn")) {
				toggleTheaterMode();
				return;
			}
			if (target.closest("#wp-fullscreen-btn")) {
				void toggleWindowFullscreen();
				return;
			}

			const providerBtn = target.closest("[data-provider]");
			if (providerBtn) {
				const nextProv = providerBtn.getAttribute("data-provider");
				if (nextProv) {
					void switchProvider(nextProv);
				}
				return;
			}

			const rangeBtn = target.closest("[data-range]");
			if (rangeBtn) {
				selectedRangeIndex = Number(rangeBtn.getAttribute("data-range") || 0);
				renderEpisodeList();
				return;
			}

			const epRow = target.closest("[data-ep]");
			if (epRow) {
				const ep = Number(epRow.getAttribute("data-ep") || 1);
				void switchEpisode(ep);
			}
		});
	}

	function renderEpisodeList() {
		const wrap = ctx.root.querySelector("#watch-ep-list-wrap");
		if (!wrap) return;

		const total = computeTotalEpisodes();
		const ranges = computeRanges(total);
		if (selectedRangeIndex >= ranges.length) selectedRangeIndex = 0;

		const epMap = getEpisodeTitleMap();
		const activeMeta = providers[provider] || Object.values(providers)[0] || {};
		const q = searchQuery.trim().toLowerCase();

		const episodes = [];
		if (q) {
			for (let ep = 1; ep <= total; ep++) {
				const epTitle = String(epMap.get(ep) || `Episode ${ep}`).toLowerCase();
				if (String(ep).includes(q) || epTitle.includes(q)) {
					episodes.push(ep);
					if (episodes.length >= EPISODES_PER_RANGE) break;
				}
			}
		} else {
			const activeRange = ranges[selectedRangeIndex] || { start: 1, end: total };
			for (let ep = activeRange.start; ep <= activeRange.end; ep++) {
				episodes.push(ep);
			}
		}

		wrap.innerHTML = `
			${
				ranges.length > 1 && !q
					? `
						<div class="chip-scroll" style="flex-shrink:0;">
							${ranges
								.map(
									(r) =>
										`<button type="button" class="chip ${selectedRangeIndex === r.index ? "active-secondary" : ""}" data-range="${r.index}">${r.label}</button>`,
								)
								.join("")}
						</div>
					`
					: ""
			}
			<div class="watch-ep-scroll">
				<div class="episode-list">
					${
						episodes.length > 0
							? episodes
									.map((ep) => {
										const isActive = ep === currentEpisode;
										const epTitle = escapeHtml(epMap.get(ep) || `Episode ${ep}`);
										return `
											<div class="episode-row ${isActive ? "active" : ""}" data-ep="${ep}">
												<div class="episode-num-box" style="width:34px;height:34px;font-size:13px;">${ep}</div>
												<div class="episode-info">
													<div class="episode-title" style="font-size:13px;">${epTitle}</div>
													${
														isActive
															? `<div class="episode-sub" style="color:var(--theme-primary);font-weight:700;">Playing on ${escapeHtml(activeMeta.label || provider)} (${track.toUpperCase()})</div>`
															: ""
													}
												</div>
											</div>
										`;
									})
									.join("")
							: `<div class="empty-state" style="padding:20px;"><span>No matching episodes.</span></div>`
					}
				</div>
			</div>
		`;

		const activeEl = wrap.querySelector(".episode-row.active");
		if (activeEl && !q) {
			activeEl.scrollIntoView({ block: "nearest" });
		}
	}

	function renderSidebar() {
		const sidebar = ctx.root.querySelector("#watch-sidebar");
		if (!sidebar) return;

		const title = escapeHtml(getAnimeTitle(anime) || `Anime #${animeId}`);
		const total = computeTotalEpisodes();
		const activeMeta = providers[provider] || Object.values(providers)[0] || {};

		sidebar.innerHTML = `
			<div class="surface-card" style="padding:14px;display:flex;flex-direction:column;gap:10px;">
				<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
					<span style="font-size:11.5px;font-weight:800;letter-spacing:0.05em;color:var(--theme-primary);">STREAMING SERVER</span>
					<span style="font-size:11px;color:var(--theme-on-surface-variant);">${escapeHtml(activeMeta.badge || "")}</span>
				</div>
				<div class="server-grid">
					${Object.entries(providers)
						.map(([key, meta]) => {
							const active = provider === key;
							return `
								<button type="button" class="server-btn ${active ? "active" : ""}" data-provider="${escapeHtml(key)}">
									<span class="server-btn-label">${escapeHtml(meta.label)}</span>
									<span class="server-btn-badge">${escapeHtml(meta.badge)}</span>
								</button>
							`;
						})
						.join("")}
				</div>
				<div style="font-size:11.5px;color:var(--theme-on-surface-variant);">
					${escapeHtml(activeMeta.description || "")}
				</div>
			</div>

			<div style="display:flex;flex-direction:column;gap:4px;">
				<div style="display:flex;align-items:center;justify-content:space-between;">
					<span style="font-size:11.5px;font-weight:800;color:var(--theme-primary);">
						EPISODE ${currentEpisode} OF ${total} • ${track.toUpperCase()}
					</span>
					<button type="button" class="btn btn-surface btn-sm" data-nav="/anime/${animeId}">Details</button>
				</div>
				<h2 style="margin:0;font-family:var(--font-headline);font-size:18px;line-height:1.25;">${title}</h2>
			</div>

			<div class="watch-ep-panel">
				<div style="display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">
					<strong style="font-size:15px;">Episodes</strong>
					<span style="font-size:12px;color:var(--theme-on-surface-variant);">${total} total</span>
				</div>
				<input
					id="watch-ep-search"
					class="input-control"
					style="padding:9px 12px;font-size:13px;flex-shrink:0;"
					type="search"
					placeholder="Filter by episode # or title..."
					value="${escapeHtml(searchQuery)}"
				/>
				<div id="watch-ep-list-wrap" class="watch-ep-list-wrap"></div>
			</div>
		`;

		const epSearchInput = sidebar.querySelector("#watch-ep-search");
		let epTimer = null;
		epSearchInput?.addEventListener("input", () => {
			searchQuery = epSearchInput.value;
			if (epTimer) clearTimeout(epTimer);
			epTimer = setTimeout(() => renderEpisodeList(), 150);
		});

		renderEpisodeList();
	}

	async function recordInitialHistory() {
		try {
			await api.recordWatchProgress({
				animeId,
				episode: currentEpisode,
				currentTime: embedData.resume_seconds || 0,
				duration: 0,
				provider: embedData.provider,
				track: embedData.track,
				title: anime ? getAnimeTitle(anime) : null,
				coverImage: anime ? getAnimeCover(anime) : null,
			});
		} catch {
			// Ignore transient DB errors
		}
	}

	async function loadStream() {
		if (!ctx.isActive()) return;
		embedData = await api.buildStreamEmbed({
			animeId,
			episode: currentEpisode,
			provider,
			track,
			forceReloadToken: reloadCounter,
		});
		if (!ctx.isActive()) return;

		await recordInitialHistory();

		const title = getAnimeTitle(anime) || `Anime #${animeId}`;
		ctx.setTitle(`Ep ${currentEpisode} • ${title}`);
		updateCurrentRoutePath(`/watch/${animeId}/${currentEpisode}`);

		mountPlayerWebview();
		updateTransportState();
	}

	async function reloadCurrentStream() {
		reloadCounter++;
		showToast(`Reloading Episode ${currentEpisode}...`);
		await loadStream();
	}

	async function switchProvider(nextProv) {
		reloadCounter++;
		const changed = nextProv !== provider;
		provider = nextProv;
		if (changed) {
			await api.setPreference("defaultProvider", provider).catch(() => {});
		}
		const activeMeta = providers[provider] || {};
		showToast(`Switching to ${activeMeta.label || provider} (${track.toUpperCase()})`);
		renderSidebar();
		updateTransportState();
		await loadStream();
	}

	async function switchEpisode(ep) {
		const nextEp = Math.max(1, Number(ep || 1));
		reloadCounter++;
		currentEpisode = nextEp;
		selectedRangeIndex = Math.floor((currentEpisode - 1) / EPISODES_PER_RANGE);
		renderSidebar();
		updateTransportState();
		showToast(`Loading Episode ${currentEpisode} (${track.toUpperCase()})`);
		await loadStream();
	}

	async function switchTrack(nextTrack) {
		const normalized = nextTrack === "sub" ? "sub" : "dub";
		reloadCounter++;
		const changed = track !== normalized;
		track = normalized;
		if (changed) {
			await api.setPreference("defaultTrack", track).catch(() => {});
		}
		updateTransportState();
		renderSidebar();
		showToast(`Switched audio track to ${track.toUpperCase()}`);
		await loadStream();
	}

	renderShell();
	renderSidebar();
	updateTransportState();
	void recordInitialHistory();

	// Hydrate full details & AniZip episode titles in background
	Promise.all([
		anime ? Promise.resolve(anime) : api.getAnimeDetails(animeId).catch(() => null),
		api.getEpisodes(animeId).catch(() => []),
	]).then(([fetchedAnime, fetchedEpisodes]) => {
		if (!ctx.isActive()) return;
		if (fetchedAnime) anime = fetchedAnime;
		if (Array.isArray(fetchedEpisodes)) aniZipEpisodes = fetchedEpisodes;
		renderSidebar();
		updateTransportState();
		const title = getAnimeTitle(anime) || `Anime #${animeId}`;
		ctx.setTitle(`Ep ${currentEpisode} • ${title}`);
	});

	const onKeyDown = (e) => {
		if (e.key === "Escape" && isPlayerFullscreen) {
			e.preventDefault();
			void setPlayerFullscreen(false);
			return;
		}
		const tag = e.target?.tagName?.toUpperCase?.() || "";
		if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) {
			return;
		}
		if (e.ctrlKey || e.metaKey || e.altKey) {
			return;
		}

		const lower = e.key.toLowerCase();
		if (e.key === " " && tag !== "BUTTON") {
			e.preventDefault();
			void api.playerCommand("toggle-play");
		} else if (lower === "k") {
			e.preventDefault();
			void api.playerCommand("toggle-play");
		} else if (lower === "j") {
			e.preventDefault();
			void api.playerCommand("seek-backward");
		} else if (lower === "l") {
			e.preventDefault();
			void api.playerCommand("seek-forward");
		} else if (e.key === "[") {
			e.preventDefault();
			if (currentEpisode > 1) void switchEpisode(currentEpisode - 1);
		} else if (e.key === "]") {
			e.preventDefault();
			if (currentEpisode < computeTotalEpisodes()) void switchEpisode(currentEpisode + 1);
		} else if (lower === "t") {
			e.preventDefault();
			toggleTheaterMode();
		} else if (lower === "f") {
			e.preventDefault();
			void toggleWindowFullscreen();
		} else if (lower === "r") {
			e.preventDefault();
			void reloadCurrentStream();
		}
	};
	window.addEventListener("keydown", onKeyDown);

	return () => {
		window.removeEventListener("keydown", onKeyDown);
		document.getElementById("app-shell")?.classList.remove("player-fullscreen");
		if (resizeObserver) {
			resizeObserver.disconnect();
			resizeObserver = null;
		}
	};
}

