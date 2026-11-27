import { api, closeModal, escapeHtml, onOtaStateChanged, openModal, showToast } from "../rpc.js";
import { icon } from "../icons.js";
import { applyThemeTokens, getCurrentThemeState, setThemeMode, toggleColorScheme } from "../theme.js";
import { showOtaDock } from "../ota.js";

export async function renderProfileView(ctx) {
	ctx.setTitle("Profile & Settings");

	const providers = ctx.constants?.providers || {};
	const themePresets = ctx.constants?.themePresets || {};

	let prefs = await api.getPreferences();
	let stats = await api.getLibraryStats();
	let themeState = getCurrentThemeState() || (await api.getThemeState());
	let otaState = await api.getOtaState().catch(() => null);

	function confirmClearHistory() {
		openModal(
			`
				<h3 style="margin:0;font-size:17px;">Clear Watch History?</h3>
				<p style="margin:0;color:var(--theme-on-surface-variant);font-size:13px;">
					Removes all saved episode progress from this device. Your Watchlist and Preferences will remain intact.
				</p>
				<div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px;">
					<button id="prof-cancel-clear" class="btn btn-surface">Cancel</button>
					<button id="prof-confirm-clear" class="btn btn-danger">Clear History</button>
				</div>
			`,
			(card) => {
				card.querySelector("#prof-cancel-clear")?.addEventListener("click", closeModal);
				card.querySelector("#prof-confirm-clear")?.addEventListener("click", async () => {
					await api.clearWatchHistory();
					closeModal();
					stats = await api.getLibraryStats();
					showToast("Watch history cleared");
					paint();
				});
			},
		);
	}

	function paint() {
		if (!ctx.isActive()) return;

		const activeScheme = themeState?.scheme || prefs.colorScheme || "dark";
		const activeThemeMode = prefs.themeMode || "crimson_noir";

		ctx.root.innerHTML = `
			<div class="page-stack" style="gap: 20px;">
				<section class="surface-card" style="display:flex;align-items:center;justify-content:space-between;gap:16px;">
					<div style="display:flex;align-items:center;gap:16px;">
						<div class="brand-mark" style="width:56px;height:56px;border-radius:9999px;background:transparent;padding:0;overflow:hidden;">
							<img src="views://mainview/assets/logo.png" alt="AnimeCinema" style="width:100%;height:100%;object-fit:cover;" />
						</div>
						<div>
							<h2 style="margin:0;font-family:var(--font-headline);font-size:20px;">AnimeCinema Member</h2>
							<div style="font-size:12.5px;color:var(--theme-on-surface-variant);">
								Local Desktop Library &amp; Stream Preferences (SQLite)
							</div>
						</div>
					</div>
					<span class="badge-soft">Cloud Sync • Coming Soon</span>
				</section>

				<section class="stats-grid">
					<div class="stat-card" data-nav="/catalog?tab=watchlist">
						<div class="stat-num" style="color:var(--theme-primary);">${stats.watchlistCount}</div>
						<div style="font-size:12.5px;font-weight:600;color:var(--theme-on-surface-variant);">Saved in Watchlist</div>
					</div>
					<div class="stat-card" data-nav="/catalog?tab=history">
						<div class="stat-num" style="color:var(--theme-accent);">${stats.historyCount}</div>
						<div style="font-size:12.5px;font-weight:600;color:var(--theme-on-surface-variant);">Episodes Watched</div>
					</div>
				</section>

				<section class="surface-card" style="display:flex;flex-direction:column;gap:14px;">
					<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
						<div>
							<h3 style="margin:0;font-size:16px;">Accent Theme</h3>
							<div style="font-size:12.5px;color:var(--theme-on-surface-variant);">
								Switch between Dynamic RGB, Live RGB Cycle, or ${Object.keys(themePresets).length} studio-grade anime palettes.
							</div>
						</div>
						<div class="segmented">
							<button type="button" id="prof-scheme-dark" class="seg-btn ${activeScheme === "dark" ? "active" : ""}">Dark</button>
							<button type="button" id="prof-scheme-light" class="seg-btn ${activeScheme === "light" ? "active" : ""}">Light</button>
						</div>
					</div>

					<div class="theme-preset-grid">
						<button type="button" class="theme-preset-btn ${activeThemeMode === "random" ? "active" : ""}" data-theme-mode="random">
							<span class="swatch-pair">
								<span class="swatch-dot" style="background:#0B0C0E;"></span>
								<span class="swatch-dot" style="background:#E5192E;"></span>
								<span class="swatch-dot" style="background:#8B5CF6;"></span>
							</span>
							<span>Dynamic RGB</span>
						</button>
						<button type="button" class="theme-preset-btn ${activeThemeMode === "rgb_cycle" ? "active" : ""}" data-theme-mode="rgb_cycle">
							<span class="swatch-pair">
								<span class="swatch-dot" style="background:#0A0F11;"></span>
								<span class="swatch-dot" style="background:#14B8A6;"></span>
								<span class="swatch-dot" style="background:#EC4899;"></span>
							</span>
							<span>Live RGB Cycle</span>
						</button>
						${Object.values(themePresets)
				.map((preset) => {
					const palette = activeScheme === "light" ? preset.light : preset.dark;
					const isSelected = activeThemeMode === preset.key;
					return `
									<button type="button" class="theme-preset-btn ${isSelected ? "active" : ""}" data-theme-mode="${escapeHtml(preset.key)}">
										<span class="swatch-pair">
											<span class="swatch-dot" style="background:${escapeHtml(palette.surface)};border-color:${escapeHtml(palette.outline)};"></span>
											<span class="swatch-dot" style="background:${escapeHtml(palette.primary)};"></span>
											<span class="swatch-dot" style="background:${escapeHtml(palette.accent)};"></span>
										</span>
										<span>${escapeHtml(preset.label)}</span>
									</button>
								`;
				})
				.join("")}
					</div>
				</section>

				<section class="surface-card" style="display:flex;flex-direction:column;gap:12px;">
					<div>
						<h3 style="margin:0;font-size:16px;">Default Stream Server</h3>
						<div style="font-size:12.5px;color:var(--theme-on-surface-variant);">
							Choose which embed server opens first when you start an episode.
						</div>
					</div>
					<div class="server-grid">
						${Object.entries(providers)
				.map(([key, meta]) => {
					const isActive = prefs.defaultProvider === key;
					return `
									<button class="server-btn ${isActive ? "active" : ""}" data-default-provider="${escapeHtml(key)}">
										<div style="display:flex;align-items:center;justify-content:space-between;width:100%;">
											<span class="server-btn-label">${escapeHtml(meta.label)}</span>
											<span class="server-btn-badge">${escapeHtml(meta.badge)}</span>
										</div>
										<span style="font-size:11.5px;opacity:0.8;">${escapeHtml(meta.description)}</span>
									</button>
								`;
				})
				.join("")}
					</div>
				</section>

				<section class="surface-card">
					<h3 style="margin:0 0 6px;font-size:16px;">Playback Preferences</h3>

					<div class="pref-row">
						<div>
							<strong style="font-size:14px;">Default Audio Track</strong>
							<div style="font-size:12px;color:var(--theme-on-surface-variant);">Preferred language track on episode load</div>
						</div>
						<div class="segmented">
							<button class="seg-btn ${prefs.defaultTrack === "dub" ? "active" : ""}" data-default-track="dub">DUB</button>
							<button class="seg-btn ${prefs.defaultTrack === "sub" ? "active" : ""}" data-default-track="sub">SUB</button>
						</div>
					</div>

					<div class="pref-row">
						<div>
							<strong style="font-size:14px;">Auto-Advance Next Episode</strong>
							<div style="font-size:12px;color:var(--theme-on-surface-variant);">Automatically load the next episode when playback ends</div>
						</div>
						<button id="prof-toggle-autonext" class="toggle-btn ${prefs.autoNext ? "is-on" : ""}">
							${prefs.autoNext ? "ON" : "OFF"}
						</button>
					</div>

					<div class="pref-row">
						<div>
							<strong style="font-size:14px;">Auto-Skip Intro / Outro</strong>
							<div style="font-size:12px;color:var(--theme-on-surface-variant);">Supported on AnimeEmbed &amp; TryEmbed servers</div>
						</div>
						<button id="prof-toggle-autoskip" class="toggle-btn ${prefs.autoSkip ? "is-on" : ""}">
							${prefs.autoSkip ? "ON" : "OFF"}
						</button>
					</div>
				</section>

				<section class="surface-card" style="display:flex;flex-direction:column;gap:12px;">
					<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
						<div>
							<div style="display:flex;align-items:center;gap:8px;">
								<h3 style="margin:0;font-size:16px;">Software Updates (OTA)</h3>
								<span class="badge-soft">v${escapeHtml(otaState?.currentVersion || "1.0.0")} • ${escapeHtml(otaState?.channel || "stable")}${otaState?.isPortable ? " (Portable)" : ""}</span>
							</div>
							<div style="font-size:12.5px;color:var(--theme-on-surface-variant);margin-top:2px;">
								${escapeHtml(otaState?.statusMessage || "Check for new releases or configure automatic background updates.")}
							</div>
						</div>
						<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
							${
								otaState?.phase === "available"
									? `<button type="button" id="prof-ota-download" class="btn btn-primary btn-sm">${icon("download")} Download v${escapeHtml(otaState.availableVersion || "")}</button>`
									: ""
							}
							${
								otaState?.phase === "ready"
									? `
										<button type="button" id="prof-ota-apply-now" class="btn btn-primary btn-sm">${icon("sparkles")} Apply &amp; Restart Now</button>
										<button type="button" id="prof-ota-defer-close" class="btn ${otaState.deferredToExit ? "btn-secondary" : "btn-surface"} btn-sm">
											${otaState.deferredToExit ? icon("check") : icon("clock")}
											${otaState.deferredToExit ? "Scheduled on Close" : "Apply on Close"}
										</button>
									`
									: ""
							}
							<button type="button" id="prof-ota-check" class="btn btn-surface btn-sm" ${otaState?.phase === "checking" || otaState?.phase === "downloading" ? "disabled" : ""}>
								${icon("refresh")} ${otaState?.phase === "checking" ? "Checking..." : "Check for Updates"}
							</button>
							<button type="button" id="prof-ota-simulate" class="btn btn-surface btn-sm" title="Test the interactive background OTA download & apply flow">
								${icon("sparkles")} Simulate OTA
							</button>
						</div>
					</div>

					${
						otaState?.phase === "downloading"
							? `
								<div style="display:flex;flex-direction:column;gap:6px;padding:10px 12px;border-radius:var(--radius-md);background:var(--theme-surface-variant);">
									<div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;">
										<span>${escapeHtml(otaState.statusMessage)}</span>
										<span>${otaState.downloadProgress}%</span>
									</div>
									<div class="progress-track" style="height:6px;">
										<div class="progress-fill" style="width:${otaState.downloadProgress}%;"></div>
									</div>
								</div>
							`
							: ""
					}

					<div class="pref-row">
						<div>
							<strong style="font-size:14px;">Auto-Check for Updates on Launch</strong>
							<div style="font-size:12px;color:var(--theme-on-surface-variant);">Check your release feed automatically in the background when AnimeCinema starts</div>
						</div>
						<button type="button" id="prof-toggle-autocheck-ota" class="toggle-btn ${prefs.autoCheckUpdates ? "is-on" : ""}">
							${prefs.autoCheckUpdates ? "ON" : "OFF"}
						</button>
					</div>

					<div class="pref-row">
						<div>
							<strong style="font-size:14px;">Auto-Download Updates in Background</strong>
							<div style="font-size:12px;color:var(--theme-on-surface-variant);">Automatically download &amp; stage new updates while you browse and watch</div>
						</div>
						<button type="button" id="prof-toggle-autodownload-ota" class="toggle-btn ${prefs.autoDownloadUpdates ? "is-on" : ""}">
							${prefs.autoDownloadUpdates ? "ON" : "OFF"}
						</button>
					</div>

					<div class="pref-row">
						<div>
							<strong style="font-size:14px;">Auto-Apply Staged Updates When App Closes</strong>
							<div style="font-size:12px;color:var(--theme-on-surface-variant);">Install downloaded updates seamlessly on exit if you choose not to restart immediately</div>
						</div>
						<button type="button" id="prof-toggle-autoapply-ota" class="toggle-btn ${prefs.autoApplyOnClose ? "is-on" : ""}">
							${prefs.autoApplyOnClose ? "ON" : "OFF"}
						</button>
					</div>

					<div class="pref-row" style="flex-direction:column;align-items:stretch;gap:8px;">
						<div style="display:flex;align-items:center;justify-content:space-between;">
							<div>
								<strong style="font-size:14px;">OTA Release Feed URL</strong>
								<div style="font-size:12px;color:var(--theme-on-surface-variant);">
									Base URL serving <code>stable-win-x64-update.json</code> &amp; <code>.tar.zst</code> (e.g. GitHub Releases / Cloudflare R2 / S3)
								</div>
							</div>
						</div>
						<div style="display:flex;gap:8px;">
							<input
								id="prof-ota-feed-input"
								class="input-control"
								style="padding:8px 12px;font-size:13px;"
								type="url"
								placeholder="https://github.com/Ikechukwu11/AnimeCinema_Desktop/releases/latest/download"
								value="${escapeHtml(prefs.otaFeedUrl || "")}"
							/>
							<button type="button" id="prof-ota-feed-save" class="btn btn-surface btn-sm">Save Feed URL</button>
						</div>
					</div>
				</section>

				<section class="surface-card">
					<h3 style="margin:0 0 6px;font-size:16px;">Data &amp; Cache Management</h3>

					<div class="pref-row">
						<div>
							<strong style="font-size:14px;">Refresh API Metadata Cache</strong>
							<div style="font-size:12px;color:var(--theme-on-surface-variant);">
								Clears cached AniList &amp; AniZip responses while keeping your Watchlist, History, and Preferences
							</div>
						</div>
						<button id="prof-clear-cache" class="btn btn-surface btn-sm">${icon("refresh")} Refresh Cache</button>
					</div>

					<div class="pref-row">
						<div>
							<strong style="font-size:14px;">Clear Watch History</strong>
							<div style="font-size:12px;color:var(--theme-on-surface-variant);">
								Removes all saved episode progress from this device
							</div>
						</div>
						<button id="prof-clear-history" class="btn btn-danger btn-sm">${icon("trash")} Clear History</button>
					</div>
				</section>
			</div>
		`;

		ctx.root.querySelector("#prof-scheme-dark")?.addEventListener("click", async () => {
			if (activeScheme === "dark") return;
			themeState = await toggleColorScheme();
			prefs = await api.getPreferences();
			paint();
		});

		ctx.root.querySelector("#prof-scheme-light")?.addEventListener("click", async () => {
			if (activeScheme === "light") return;
			themeState = await toggleColorScheme();
			prefs = await api.getPreferences();
			paint();
		});

		ctx.root.querySelectorAll("[data-theme-mode]").forEach((btn) => {
			btn.addEventListener("click", async () => {
				const mode = btn.getAttribute("data-theme-mode");
				if (!mode) return;
				themeState = await setThemeMode(mode);
				applyThemeTokens(themeState);
				prefs.themeMode = mode;
				showToast(
					mode === "random"
						? `Dynamic RGB active (${themeState.label})`
						: `Theme switched to ${themeState.label}`,
				);
				paint();
			});
		});

		ctx.root.querySelectorAll("[data-default-provider]").forEach((btn) => {
			btn.addEventListener("click", async () => {
				const next = btn.getAttribute("data-default-provider");
				if (!next) return;
				prefs = await api.setPreference("defaultProvider", next);
				showToast(`Default stream server set to ${providers[next]?.label || next}`);
				paint();
			});
		});

		ctx.root.querySelectorAll("[data-default-track]").forEach((btn) => {
			btn.addEventListener("click", async () => {
				const next = btn.getAttribute("data-default-track");
				if (!next) return;
				prefs = await api.setPreference("defaultTrack", next);
				showToast(`Default audio track set to ${next.toUpperCase()}`);
				paint();
			});
		});

		ctx.root.querySelector("#prof-toggle-autonext")?.addEventListener("click", async () => {
			prefs = await api.setPreference("autoNext", !prefs.autoNext);
			showToast(`Auto-advance next episode ${prefs.autoNext ? "enabled" : "disabled"}`);
			paint();
		});

		ctx.root.querySelector("#prof-toggle-autoskip")?.addEventListener("click", async () => {
			prefs = await api.setPreference("autoSkip", !prefs.autoSkip);
			showToast(`Intro/outro auto-skip ${prefs.autoSkip ? "enabled" : "disabled"}`);
			paint();
		});

		ctx.root.querySelector("#prof-ota-check")?.addEventListener("click", async () => {
			otaState = await api.checkForOtaUpdate({ manual: true });
			showOtaDock();
			showToast(otaState.statusMessage);
			paint();
		});

		ctx.root.querySelector("#prof-ota-simulate")?.addEventListener("click", async () => {
			otaState = await api.checkForOtaUpdate({ manual: true, simulateDemo: true });
			showOtaDock();
			showToast(`Simulated update v${otaState.availableVersion || ""} detected!`);
			paint();
		});

		ctx.root.querySelector("#prof-ota-download")?.addEventListener("click", async () => {
			showOtaDock();
			void api.downloadOtaUpdate();
		});

		ctx.root.querySelector("#prof-ota-apply-now")?.addEventListener("click", async () => {
			const res = await api.applyOtaUpdateNow();
			if (res?.ok) {
				showToast("Update applied!");
			} else if (res?.error) {
				showToast(`Failed to apply: ${res.error}`);
			}
		});

		ctx.root.querySelector("#prof-ota-defer-close")?.addEventListener("click", async () => {
			const nextDefer = !otaState?.deferredToExit;
			otaState = await api.deferOtaUpdateToClose(nextDefer);
			prefs = await api.setPreference("autoApplyOnClose", nextDefer);
			showToast(
				nextDefer
					? `v${otaState.availableVersion || ""} scheduled to apply when you close AnimeCinema`
					: "Deferred auto-install on close disabled",
			);
			paint();
		});

		ctx.root.querySelector("#prof-toggle-autocheck-ota")?.addEventListener("click", async () => {
			prefs = await api.setPreference("autoCheckUpdates", !prefs.autoCheckUpdates);
			showToast(`Auto-check for updates on launch ${prefs.autoCheckUpdates ? "enabled" : "disabled"}`);
			paint();
		});

		ctx.root.querySelector("#prof-toggle-autodownload-ota")?.addEventListener("click", async () => {
			prefs = await api.setPreference("autoDownloadUpdates", !prefs.autoDownloadUpdates);
			showToast(`Background auto-download ${prefs.autoDownloadUpdates ? "enabled" : "disabled"}`);
			paint();
		});

		ctx.root.querySelector("#prof-toggle-autoapply-ota")?.addEventListener("click", async () => {
			prefs = await api.setPreference("autoApplyOnClose", !prefs.autoApplyOnClose);
			otaState = await api.deferOtaUpdateToClose(prefs.autoApplyOnClose);
			showToast(`Auto-apply updates on app close ${prefs.autoApplyOnClose ? "enabled" : "disabled"}`);
			paint();
		});

		ctx.root.querySelector("#prof-ota-feed-save")?.addEventListener("click", async () => {
			const input = ctx.root.querySelector("#prof-ota-feed-input");
			const nextUrl = (input?.value || "").trim();
			prefs = await api.setPreference("otaFeedUrl", nextUrl);
			showToast(nextUrl ? "Saved OTA Release Feed URL" : "Cleared custom OTA Release Feed URL");
			paint();
		});

		ctx.root.querySelector("#prof-clear-cache")?.addEventListener("click", async () => {
			await api.clearApiCache();
			showToast("AniList & AniZip metadata cache cleared");
		});

		ctx.root
			.querySelector("#prof-clear-history")
			?.addEventListener("click", confirmClearHistory);
	}

	const unsubscribeOta = onOtaStateChanged((nextState) => {
		otaState = nextState;
		if (!ctx.isActive()) return;
		// Avoid wiping the feed URL input if the user is actively typing in it
		const activeEl = document.activeElement;
		if (activeEl && activeEl.id === "prof-ota-feed-input") return;
		paint();
	});

	paint();
	return () => {
		unsubscribeOta();
	};
}

