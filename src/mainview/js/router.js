const historyStack = [];
let historyIndex = -1;
let currentCleanup = null;
let routeRenderer = null;

export function parseRoute(rawPath) {
	const clean = String(rawPath || "/browse").trim() || "/browse";
	const [pathPart, queryPart = ""] = clean.split("?");
	const path = pathPart.startsWith("/") ? pathPart : `/${pathPart}`;
	const query = new URLSearchParams(queryPart);
	const segments = path.split("/").filter(Boolean);

	if (segments.length === 0 || segments[0] === "browse") {
		return { name: "browse", path: "/browse", fullPath: clean, params: {}, query };
	}
	if (segments[0] === "search") {
		return { name: "search", path: "/search", fullPath: clean, params: {}, query };
	}
	if (segments[0] === "catalog") {
		return { name: "catalog", path: "/catalog", fullPath: clean, params: {}, query };
	}
	if (segments[0] === "profile") {
		return { name: "profile", path: "/profile", fullPath: clean, params: {}, query };
	}
	if (segments[0] === "anime" && segments[1]) {
		return {
			name: "detail",
			path: `/anime/${segments[1]}`,
			fullPath: clean,
			params: { id: Number(segments[1]) },
			query,
		};
	}
	if (segments[0] === "watch" && segments[1]) {
		const ep = Math.max(1, Number(segments[2] || 1));
		return {
			name: "watch",
			path: `/watch/${segments[1]}/${ep}`,
			fullPath: clean,
			params: { id: Number(segments[1]), episode: ep },
			query,
		};
	}

	return { name: "browse", path: "/browse", fullPath: "/browse", params: {}, query };
}

function updateNavChrome(route) {
	const backBtn = document.getElementById("nav-back-btn");
	const fwdBtn = document.getElementById("nav-fwd-btn");
	if (backBtn) backBtn.disabled = historyIndex <= 0;
	if (fwdBtn) fwdBtn.disabled = historyIndex >= historyStack.length - 1;

	document.querySelectorAll(".nav-item[data-route]").forEach((btn) => {
		const target = btn.getAttribute("data-route");
		btn.classList.toggle("active", target === route.name);
	});

	const viewRoot = document.getElementById("view-root");
	if (viewRoot) {
		viewRoot.classList.toggle("view-watch-mode", route.name === "watch");
		if (route.name !== "watch") {
			viewRoot.scrollTop = 0;
		}
	}
}

async function mountCurrentRoute() {
	const fullPath = historyStack[historyIndex] || "/browse";
	const route = parseRoute(fullPath);

	if (typeof currentCleanup === "function") {
		try {
			currentCleanup();
		} catch {
			// ignore cleanup errors
		}
		currentCleanup = null;
	}

	updateNavChrome(route);

	if (typeof routeRenderer === "function") {
		const cleanup = await routeRenderer(route);
		if (typeof cleanup === "function") {
			currentCleanup = cleanup;
		}
	}
}

export function setRouteRenderer(fn) {
	routeRenderer = fn;
}

export function getCurrentRoute() {
	return parseRoute(historyStack[historyIndex] || "/browse");
}

export function updateCurrentRoutePath(fullPath) {
	if (historyIndex >= 0) {
		historyStack[historyIndex] = fullPath;
	}
}

export async function navigate(fullPath, { replace = false } = {}) {
	if (replace && historyIndex >= 0) {
		historyStack[historyIndex] = fullPath;
	} else {
		if (historyStack[historyIndex] === fullPath) {
			await mountCurrentRoute();
			return;
		}
		historyStack.splice(historyIndex + 1);
		historyStack.push(fullPath);
		historyIndex = historyStack.length - 1;
	}
	await mountCurrentRoute();
}

export async function back() {
	if (historyIndex > 0) {
		historyIndex--;
		await mountCurrentRoute();
	}
}

export async function forward() {
	if (historyIndex < historyStack.length - 1) {
		historyIndex++;
		await mountCurrentRoute();
	}
}

export async function reloadRoute() {
	await mountCurrentRoute();
}

export function setTopbarTitle(title) {
	const el = document.getElementById("topbar-title");
	if (el) {
		el.textContent = title;
	}
}

