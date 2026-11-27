import { api, escapeHtml, onOtaStateChanged, showToast } from "./rpc.js";
import { icon } from "./icons.js";

let latestOtaState = null;
let dockDismissedForPhase = null;

function formatMegabytes(bytes) {
	if (!bytes || bytes <= 0) return "";
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getLatestOtaState() {
	return latestOtaState;
}

export function showOtaDock() {
	dockDismissedForPhase = null;
	if (latestOtaState) {
		renderOtaWidgets(latestOtaState);
	}
}

function renderOtaWidgets(state) {
	latestOtaState = state;
	const pill = document.getElementById("topbar-ota-pill");
	const dock = document.getElementById("ota-dock-root");

	// 1. Update Topbar OTA Pill (always visible when an update is available, downloading, or ready)
	if (pill) {
		if (state.phase === "available") {
			pill.className = "ota-topbar-pill is-available";
			pill.innerHTML = `${icon("download")} <span>Update v${escapeHtml(state.availableVersion || "")}</span>`;
		} else if (state.phase === "downloading") {
			pill.className = "ota-topbar-pill is-downloading";
			pill.innerHTML = `${icon("refresh")} <span>Downloading ${state.downloadProgress}%</span>`;
		} else if (state.phase === "ready") {
			pill.className = "ota-topbar-pill is-ready";
			pill.innerHTML = `${icon("sparkles")} <span>${state.deferredToExit ? `v${escapeHtml(state.availableVersion || "")} (On Close)` : `Restart to Update`}</span>`;
		} else if (state.phase === "applying") {
			pill.className = "ota-topbar-pill is-ready";
			pill.innerHTML = `${icon("refresh")} <span>Applying...</span>`;
		} else {
			pill.className = "ota-topbar-pill hidden";
			pill.innerHTML = "";
		}
	}

	// 2. Update Floating Non-Blocking OTA Dock (persists while navigating between pages)
	if (!dock) return;

	const shouldShowDock =
		(state.phase === "available" ||
			state.phase === "downloading" ||
			state.phase === "ready" ||
			state.phase === "applying") &&
		dockDismissedForPhase !== `${state.phase}:${state.availableVersion || ""}`;

	if (!shouldShowDock) {
		dock.classList.add("hidden");
		dock.innerHTML = "";
		return;
	}

	dock.classList.remove("hidden");

	const ver = escapeHtml(state.availableVersion || "next");
	const notes = state.releaseNotes
		? `<div class="ota-dock-notes">${escapeHtml(state.releaseNotes)}</div>`
		: "";

	if (state.phase === "available") {
		const sizeText = formatMegabytes(state.totalBytes);
		dock.innerHTML = `
			<div class="ota-dock-card">
				<div class="ota-dock-header">
					<div class="ota-dock-title">
						<span class="ota-badge-dot"></span>
						<strong>Update Available • v${ver}</strong>
						${sizeText ? `<span class="badge-soft" style="font-size:10.5px;padding:2px 7px;">${escapeHtml(sizeText)}</span>` : ""}
					</div>
					<button type="button" class="icon-btn-sm" data-ota-action="dismiss" title="Hide banner">✕</button>
				</div>
				<div class="ota-dock-sub">${escapeHtml(state.statusMessage)}</div>
				${notes}
				<div class="ota-dock-actions">
					<button type="button" class="btn btn-primary btn-sm" data-ota-action="download">
						${icon("download")} Download in Background
					</button>
					<button type="button" class="btn btn-surface btn-sm" data-ota-action="dismiss">
						Later
					</button>
				</div>
			</div>
		`;
	} else if (state.phase === "downloading") {
		const pct = Math.max(0, Math.min(100, Number(state.downloadProgress || 0)));
		const progressBytes =
			state.totalBytes > 0
				? `${formatMegabytes(state.bytesDownloaded)} / ${formatMegabytes(state.totalBytes)}`
				: `${pct}%`;
		dock.innerHTML = `
			<div class="ota-dock-card">
				<div class="ota-dock-header">
					<div class="ota-dock-title">
						<span class="ota-badge-dot is-pulse"></span>
						<strong>Downloading v${ver}</strong>
					</div>
					<button type="button" class="icon-btn-sm" data-ota-action="dismiss" title="Minimize to topbar">✕</button>
				</div>
				<div class="ota-dock-sub">
					You can keep browsing &amp; watching — downloading in background (${escapeHtml(progressBytes)})
				</div>
				<div class="progress-track" style="height:7px;margin-top:2px;">
					<div class="progress-fill" style="width:${pct}%;transition:width 180ms ease;"></div>
				</div>
			</div>
		`;
	} else if (state.phase === "ready") {
		dock.innerHTML = `
			<div class="ota-dock-card is-ready">
				<div class="ota-dock-header">
					<div class="ota-dock-title">
						<span class="ota-badge-dot is-ready"></span>
						<strong>Update v${ver} Ready to Install</strong>
					</div>
					<button type="button" class="icon-btn-sm" data-ota-action="dismiss" title="Minimize to topbar">✕</button>
				</div>
				<div class="ota-dock-sub">
					${
						state.deferredToExit
							? "Staged in background — scheduled to install automatically when you close AnimeCinema, or apply now:"
							: "Unpacked in background. Would you like to restart now or install when you close the app?"
					}
				</div>
				<div class="ota-dock-actions">
					<button type="button" class="btn btn-primary btn-sm" data-ota-action="apply-now">
						${icon("sparkles")} Apply &amp; Restart Now
					</button>
					<button type="button" class="btn ${state.deferredToExit ? "btn-secondary" : "btn-surface"} btn-sm" data-ota-action="defer-close">
						${state.deferredToExit ? icon("check") : icon("clock")}
						${state.deferredToExit ? "Scheduled on App Close" : "Apply on Close / Restart"}
					</button>
				</div>
			</div>
		`;
	} else if (state.phase === "applying") {
		dock.innerHTML = `
			<div class="ota-dock-card is-ready">
				<div class="ota-dock-header">
					<div class="ota-dock-title">
						<span class="ota-badge-dot is-pulse"></span>
						<strong>Applying Update v${ver}...</strong>
					</div>
				</div>
				<div class="ota-dock-sub">${escapeHtml(state.statusMessage)}</div>
			</div>
		`;
	}
}

export async function initOtaUpdaterUi() {
	const pill = document.getElementById("topbar-ota-pill");
	const dock = document.getElementById("ota-dock-root");

	pill?.addEventListener("click", () => {
		showOtaDock();
	});

	dock?.addEventListener("click", async (e) => {
		const btn = e.target.closest("[data-ota-action]");
		if (!btn) return;
		const action = btn.getAttribute("data-ota-action");

		if (action === "dismiss") {
			if (latestOtaState) {
				dockDismissedForPhase = `${latestOtaState.phase}:${latestOtaState.availableVersion || ""}`;
				renderOtaWidgets(latestOtaState);
			}
			return;
		}

		if (action === "download") {
			dockDismissedForPhase = null;
			await api.downloadOtaUpdate();
			return;
		}

		if (action === "apply-now") {
			const res = await api.applyOtaUpdateNow();
			if (res?.ok) {
				showToast("Update applied!");
			} else if (res?.error) {
				showToast(`Update failed: ${res.error}`);
			}
			return;
		}

		if (action === "defer-close") {
			const nextDefer = true;
			const nextState = await api.deferOtaUpdateToClose(nextDefer);
			await api.setPreference("autoApplyOnClose", true).catch(() => {});
			showToast(
				`Update v${nextState.availableVersion || ""} will install automatically when you close AnimeCinema.`,
			);
			dockDismissedForPhase = `${nextState.phase}:${nextState.availableVersion || ""}`;
			renderOtaWidgets(nextState);
		}
	});

	onOtaStateChanged((state) => {
		// Re-open dock automatically when transitioning from downloading -> ready
		if (
			latestOtaState &&
			latestOtaState.phase === "downloading" &&
			state.phase === "ready"
		) {
			dockDismissedForPhase = null;
		}
		renderOtaWidgets(state);
	});

	try {
		const initial = await api.getOtaState();
		if (initial) {
			renderOtaWidgets(initial);
		}
	} catch {
		// ignore startup ota fetch error
	}
}

