import { api, closeModal, escapeHtml, openModal, showToast } from "../rpc.js";
import { icon } from "../icons.js";

export async function renderCatalogView(ctx) {
	ctx.setTitle("My Catalog");

	const statuses = ctx.constants?.watchlistStatuses || {
		watching: "Watching",
		plan_to_watch: "Plan to Watch",
		completed: "Completed",
		on_hold: "On Hold",
		dropped: "Dropped",
	};

	const initialTab = ctx.route.query.get("tab");
	let activeTab = initialTab === "history" ? "history" : "watchlist";
	let statusFilter = "all";
	let watchlists = [];
	let histories = [];

	async function loadData() {
		const [wl, hist] = await Promise.all([
			api.getWatchlist(statusFilter),
			api.getWatchHistory(100),
		]);
		watchlists = wl || [];
		histories = hist || [];
		paint();
	}

	function confirmClearHistory() {
		openModal(
			`
				<h3 style="margin:0;font-size:17px;">Clear Watch History?</h3>
				<p style="margin:0;color:var(--theme-on-surface-variant);font-size:13px;">
					This will permanently remove all saved episode playback positions on this device.
				</p>
				<div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px;">
					<button id="cancel-clear-hist" class="btn btn-surface">Cancel</button>
					<button id="confirm-clear-hist" class="btn btn-danger">Clear All</button>
				</div>
			`,
			(card) => {
				card.querySelector("#cancel-clear-hist")?.addEventListener("click", closeModal);
				card.querySelector("#confirm-clear-hist")?.addEventListener("click", async () => {
					await api.clearWatchHistory();
					closeModal();
					showToast("Watch history cleared");
					await loadData();
				});
			},
		);
	}

	function paint() {
		if (!ctx.isActive()) return;

		let contentHtml = "";

		if (activeTab === "watchlist") {
			const filterStrip = `
				<div class="chip-scroll">
					<button class="chip ${statusFilter === "all" ? "active" : ""}" data-status-filter="all">All</button>
					${Object.entries(statuses)
						.map(
							([key, label]) =>
								`<button class="chip ${statusFilter === key ? "active" : ""}" data-status-filter="${escapeHtml(key)}">${escapeHtml(label)}</button>`,
						)
						.join("")}
				</div>
			`;

			if (watchlists.length === 0) {
				contentHtml = `
					${filterStrip}
					<div class="empty-state">
						<strong>Your watchlist is empty</strong>
						<span>Anime you save will appear here so you can organize what to watch next.</span>
						<button class="btn btn-primary btn-sm" data-nav="/search">Discover Anime</button>
					</div>
				`;
			} else {
				contentHtml = `
					${filterStrip}
					<div class="catalog-list">
						${watchlists
							.map((item) => {
								const title = escapeHtml(item.title);
								const cover = escapeHtml(item.cover_image || "");
								return `
									<div class="catalog-row">
										${
											cover
												? `<img class="catalog-thumb" src="${cover}" alt="${title}" data-nav="/anime/${item.anime_id}" />`
												: `<div class="catalog-thumb" data-nav="/anime/${item.anime_id}"></div>`
										}
										<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px;">
											<strong style="font-size:15px;cursor:pointer;" data-nav="/anime/${item.anime_id}">${title}</strong>
											<div>
												<span class="badge-soft" style="color:var(--theme-primary);">${escapeHtml(item.status_label)}</span>
											</div>
										</div>
										<button class="btn btn-surface btn-sm" data-nav="/anime/${item.anime_id}">Open</button>
										<button class="icon-btn" title="Remove from watchlist" data-remove-wl="${item.anime_id}">
											${icon("trash")}
										</button>
									</div>
								`;
							})
							.join("")}
					</div>
				`;
			}
		} else {
			if (histories.length === 0) {
				contentHtml = `
					<div class="empty-state">
						<strong>No watch history yet</strong>
						<span>Episodes you stream will automatically sync their playback progress here.</span>
					</div>
				`;
			} else {
				contentHtml = `
					<div class="section-header">
						<span class="spec-label">Recently Watched</span>
						<button id="catalog-clear-history" class="btn btn-danger btn-sm">Clear All</button>
					</div>
					<div class="catalog-list">
						${histories
							.map((h) => {
								const title = escapeHtml(h.title || `Anime #${h.anime_id}`);
								const cover = escapeHtml(h.cover_image || "");
								const pct = Math.min(100, Math.max(1, Number(h.progress_pct || 5)));
								return `
									<div class="catalog-row">
										${
											cover
												? `<img class="catalog-thumb" src="${cover}" alt="${title}" data-nav="/watch/${h.anime_id}/${h.episode}" />`
												: `<div class="catalog-thumb" style="display:flex;align-items:center;justify-content:center;color:var(--theme-primary);" data-nav="/watch/${h.anime_id}/${h.episode}">${icon("play")}</div>`
										}
										<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px;">
											<strong style="font-size:15px;cursor:pointer;" data-nav="/watch/${h.anime_id}/${h.episode}">${title}</strong>
											<div style="display:flex;align-items:center;gap:8px;font-size:12px;color:var(--theme-on-surface-variant);">
												<span style="color:var(--theme-primary);font-weight:700;">Episode ${h.episode}</span>
												<span>• ${pct}% viewed</span>
												<span>• ${escapeHtml((h.provider || "").toUpperCase())} (${escapeHtml((h.track || "dub").toUpperCase())})</span>
											</div>
											<div class="progress-track">
												<div class="progress-fill" style="width:${pct}%"></div>
											</div>
										</div>
										<button class="btn btn-primary btn-sm" data-nav="/watch/${h.anime_id}/${h.episode}">${icon("play")} Resume</button>
										<button class="icon-btn" title="Remove history item" data-remove-hist="${h.id}">
											${icon("trash")}
										</button>
									</div>
								`;
							})
							.join("")}
					</div>
				`;
			}
		}

		ctx.root.innerHTML = `
			<div class="page-stack" style="gap: 18px;">
				<div class="segmented-full">
					<button class="seg-btn ${activeTab === "watchlist" ? "active" : ""}" data-tab="watchlist">
						Watchlist (${watchlists.length})
					</button>
					<button class="seg-btn ${activeTab === "history" ? "active" : ""}" data-tab="history">
						History (${histories.length})
					</button>
				</div>
				${contentHtml}
			</div>
		`;

		ctx.root.querySelectorAll("[data-tab]").forEach((btn) => {
			btn.addEventListener("click", () => {
				activeTab = btn.getAttribute("data-tab") || "watchlist";
				paint();
			});
		});

		ctx.root.querySelectorAll("[data-status-filter]").forEach((btn) => {
			btn.addEventListener("click", () => {
				statusFilter = btn.getAttribute("data-status-filter") || "all";
				void loadData();
			});
		});

		ctx.root.querySelectorAll("[data-remove-wl]").forEach((btn) => {
			btn.addEventListener("click", async () => {
				const id = Number(btn.getAttribute("data-remove-wl"));
				await api.removeWatchlistItem(id);
				await ctx.refreshBadges();
				showToast("Removed from Watchlist");
				await loadData();
			});
		});

		ctx.root.querySelectorAll("[data-remove-hist]").forEach((btn) => {
			btn.addEventListener("click", async () => {
				const id = Number(btn.getAttribute("data-remove-hist"));
				await api.removeHistoryItem(id);
				showToast("History entry removed");
				await loadData();
			});
		});

		ctx.root
			.querySelector("#catalog-clear-history")
			?.addEventListener("click", confirmClearHistory);
	}

	await loadData();
	return null;
}

