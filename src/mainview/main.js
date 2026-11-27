import { api, closeModal } from "./js/rpc.js";
import { hydrateDomIcons, icon } from "./js/icons.js";
import { initTheme, toggleColorScheme } from "./js/theme.js";
import {
	back,
	forward,
	getCurrentRoute,
	navigate,
	reloadRoute,
	setRouteRenderer,
	setTopbarTitle,
} from "./js/router.js";
import { renderBrowseView } from "./js/views/browse.js";
import { renderSearchView } from "./js/views/search.js";
import { renderDetailView } from "./js/views/detail.js";
import { renderWatchView } from "./js/views/watch.js";
import { renderCatalogView } from "./js/views/catalog.js";
import { renderProfileView } from "./js/views/profile.js";
import { initOtaUpdaterUi } from "./js/ota.js";

const appContext = {
	constants: null,
	async refreshSidebarBadges() {
		try {
			const stats = await api.getLibraryStats();
			const badge = document.getElementById("sidebar-watchlist-badge");
			if (badge) {
				const total = Number(stats.watchlistCount || 0);
				badge.textContent = String(total);
				badge.classList.toggle("hidden", total <= 0);
			}
		} catch {
			// ignore stats refresh failures
		}
	},
};

function setupChrome() {
	hydrateDomIcons();

	const backBtn = document.getElementById("nav-back-btn");
	const fwdBtn = document.getElementById("nav-fwd-btn");
	const refreshBtn = document.getElementById("topbar-refresh-btn");
	const schemeBtn = document.getElementById("scheme-toggle-btn");
	const quickForm = document.getElementById("quick-search-form");
	const quickInput = document.getElementById("quick-search-input");
	const topbar = document.getElementById("topbar");
	const winMinBtn = document.getElementById("win-min-btn");
	const winMaxBtn = document.getElementById("win-max-btn");
	const winCloseBtn = document.getElementById("win-close-btn");

	if (backBtn) {
		backBtn.innerHTML = icon("chevronLeft");
		backBtn.addEventListener("click", () => back());
	}
	if (fwdBtn) {
		fwdBtn.innerHTML = icon("chevronRight");
		fwdBtn.addEventListener("click", () => forward());
	}
	if (refreshBtn) {
		refreshBtn.innerHTML = icon("refresh");
		refreshBtn.addEventListener("click", () => reloadRoute());
	}
	if (schemeBtn) {
		schemeBtn.addEventListener("click", () => toggleColorScheme());
	}

	const syncMaxIcon = (isMaximized) => {
		if (!winMaxBtn) return;
		winMaxBtn.innerHTML = isMaximized ? icon("winRestore") : icon("winMaximize");
		winMaxBtn.title = isMaximized ? "Restore" : "Maximize";
	};

	if (winMinBtn) {
		winMinBtn.innerHTML = icon("winMinimize");
		winMinBtn.addEventListener("click", () => {
			void api.windowControl("minimize");
		});
	}
	if (winMaxBtn) {
		syncMaxIcon(false);
		winMaxBtn.addEventListener("click", async () => {
			const state = await api.windowControl("maximize").catch(() => null);
			if (state) syncMaxIcon(Boolean(state.isMaximized));
		});
	}
	if (winCloseBtn) {
		winCloseBtn.innerHTML = icon("winClose");
		winCloseBtn.addEventListener("click", () => {
			void api.windowControl("close");
		});
	}
	if (topbar) {
		topbar.addEventListener("dblclick", async (e) => {
			if (e.target.closest(".electrobun-webkit-app-region-no-drag")) return;
			const state = await api.windowControl("maximize").catch(() => null);
			if (state) syncMaxIcon(Boolean(state.isMaximized));
		});
	}
	void api
		.windowControl("getState")
		.then((state) => {
			if (state) syncMaxIcon(Boolean(state.isMaximized));
		})
		.catch(() => {});

	document.addEventListener("click", (e) => {
		const navTarget = e.target.closest("[data-nav]");
		if (navTarget) {
			const target = navTarget.getAttribute("data-nav");
			if (target) {
				navigate(target);
			}
		}
	});

	if (quickForm && quickInput) {
		quickForm.addEventListener("submit", (e) => {
			e.preventDefault();
			const q = quickInput.value.trim();
			if (q) {
				navigate(`/search?q=${encodeURIComponent(q)}`);
			} else {
				navigate("/search");
			}
		});
	}

	window.addEventListener("keydown", (e) => {
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
			e.preventDefault();
			quickInput?.focus();
			quickInput?.select();
		} else if (e.key === "Escape") {
			closeModal();
		} else if (e.altKey && e.key === "ArrowLeft") {
			e.preventDefault();
			back();
		} else if (e.altKey && e.key === "ArrowRight") {
			e.preventDefault();
			forward();
		}
	});
}

async function boot() {
	setupChrome();

	const [constants] = await Promise.all([
		api.getCatalogConstants(),
		initTheme(),
		appContext.refreshSidebarBadges(),
		initOtaUpdaterUi(),
	]);
	appContext.constants = constants;

	setRouteRenderer(async (route) => {
		const viewRoot = document.getElementById("view-root");
		if (!viewRoot) return null;

		const ctx = {
			root: viewRoot,
			route,
			constants: appContext.constants,
			refreshBadges: () => appContext.refreshSidebarBadges(),
			setTitle: setTopbarTitle,
			isActive: () => getCurrentRoute().name === route.name,
		};

		switch (route.name) {
			case "browse":
				return renderBrowseView(ctx);
			case "search":
				return renderSearchView(ctx);
			case "detail":
				return renderDetailView(ctx);
			case "watch":
				return renderWatchView(ctx);
			case "catalog":
				return renderCatalogView(ctx);
			case "profile":
				return renderProfileView(ctx);
			default:
				return renderBrowseView(ctx);
		}
	});

	await navigate("/browse");
}

boot().catch((err) => {
	console.error("[AnimeCinema] Failed to boot:", err);
	const viewRoot = document.getElementById("view-root");
	if (viewRoot) {
		viewRoot.innerHTML = `
			<div class="empty-state">
				<strong>Failed to start AnimeCinema</strong>
				<span>${String(err?.message || err)}</span>
			</div>
		`;
	}
});

