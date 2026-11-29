import {
	AD_KEYWORDS,
	ALLOWED_STREAM_HOSTS,
	isAllowedStreamUrl,
} from "./services/streamProvider";

export interface PlayerProgressPayload {
	animeId: number;
	episode: number;
	provider: string;
	track: string;
	currentTime: number;
	duration: number;
	eventType: string;
}

export interface PlayerUrlParams {
	src: string;
	animeId: number;
	episode: number;
	provider: string;
	track: string;
}

export interface PlayerServerInstance {
	port: number;
	baseUrl: string;
	sessionToken: string;
	preloadScript: string;
	buildPlayerUrl(params: PlayerUrlParams): string;
	queueCommand(command: string): void;
	stop(): void;
}

function escapeHtmlAttr(str: string): string {
	return str
		.replace(/&/g, "&amp;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

export function buildPreloadScript(): string {
	const adKeywordsJson = JSON.stringify([
		...AD_KEYWORDS,
		"mc.yandex.ru",
	]);
	const allowedHostsJson = JSON.stringify(ALLOWED_STREAM_HOSTS);

	return `(function () {
	if (window.__animePlayerAdBlockInstalled) return;
	window.__animePlayerAdBlockInstalled = true;

	var AD_KEYWORDS = ${adKeywordsJson};
	var ALLOWED_STREAM_HOSTS = ${allowedHostsJson};

	function isAdUrl(raw) {
		if (!raw) return false;
		var lower = String(raw).toLowerCase();
		for (var i = 0; i < AD_KEYWORDS.length; i++) {
			if (lower.indexOf(AD_KEYWORDS[i]) !== -1) {
				return true;
			}
		}
		return false;
	}

	function isSameOrAllowedOrigin(raw) {
		try {
			var parsed = new URL(String(raw), window.location.href);
			if (parsed.protocol === "javascript:" || parsed.protocol === "blob:") return true;
			if (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") return true;
			if (parsed.hostname.toLowerCase() === window.location.hostname.toLowerCase()) return true;
			return false;
		} catch (_e) {
			return false;
		}
	}

	function notifyBlocked(reason, url) {
		try {
			if (window === window.top && typeof window.__electrobunSendToHost === "function") {
				window.__electrobunSendToHost({
					type: "ad-blocked",
					reason: reason,
					url: url || ""
				});
			} else if (window.top && window.top !== window) {
				window.top.postMessage(
					JSON.stringify({
						__animecinema_ad_blocked: true,
						reason: reason,
						url: url || ""
					}),
					"*"
				);
			}
		} catch (_e) {}
	}

	if (window === window.top) {
		window.addEventListener("message", function (event) {
			try {
				var data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
				if (data && data.__animecinema_ad_blocked) {
					notifyBlocked(data.reason || "popup", data.url || "");
				}
			} catch (_e) {}
		});
	}

	// 1. Lock down window.open on current window AND any dynamically created child iframes
	function lockWindowOpen(targetWin) {
		if (!targetWin) return;
		var blockedOpen = function (url) {
			notifyBlocked("window.open", url ? String(url) : "");
			return null;
		};
		try {
			Object.defineProperty(targetWin, "open", {
				configurable: false,
				writable: false,
				value: blockedOpen
			});
		} catch (_e) {
			try {
				targetWin.open = blockedOpen;
			} catch (_e2) {}
		}
	}

	lockWindowOpen(window);

	try {
		var iframeProto = window.HTMLIFrameElement && window.HTMLIFrameElement.prototype;
		if (iframeProto) {
			var cwDesc = Object.getOwnPropertyDescriptor(iframeProto, "contentWindow");
			if (cwDesc && typeof cwDesc.get === "function") {
				Object.defineProperty(iframeProto, "contentWindow", {
					configurable: true,
					get: function () {
						var cw = cwDesc.get.call(this);
						try {
							if (cw) lockWindowOpen(cw);
						} catch (_e) {}
						return cw;
					}
				});
			}
		}
	} catch (_e) {}

	// 2. Block programmatic anchor.click() and form.submit() popups
	function shouldBlockAnchor(anchor) {
		if (!anchor) return false;
		var href = (anchor.getAttribute && anchor.getAttribute("href")) || anchor.href || "";
		var target = ((anchor.getAttribute && anchor.getAttribute("target")) || anchor.target || "").toLowerCase();
		if (target === "_blank" || target === "_new" || isAdUrl(href)) {
			return true;
		}
		if (href && !href.startsWith("#") && !href.startsWith("javascript:") && !isSameOrAllowedOrigin(href)) {
			return true;
		}
		return false;
	}

	function neutralizeAnchor(anchor, reason) {
		var href = (anchor.getAttribute && anchor.getAttribute("href")) || anchor.href || "";
		try {
			anchor.removeAttribute("target");
			anchor.removeAttribute("href");
			anchor.style.pointerEvents = "none";
			anchor.style.display = "none";
			if (anchor.parentNode) anchor.remove();
		} catch (_e) {}
		notifyBlocked(reason || "anchor-popup", String(href));
	}

	try {
		if (window.HTMLAnchorElement && window.HTMLAnchorElement.prototype) {
			var origAnchorClick = window.HTMLAnchorElement.prototype.click;
			window.HTMLAnchorElement.prototype.click = function () {
				if (shouldBlockAnchor(this)) {
					neutralizeAnchor(this, "programmatic-a.click");
					return;
				}
				return origAnchorClick.apply(this, arguments);
			};
		}
		if (window.HTMLElement && window.HTMLElement.prototype) {
			var origElClick = window.HTMLElement.prototype.click;
			window.HTMLElement.prototype.click = function () {
				if (this && this.tagName && this.tagName.toUpperCase() === "A" && shouldBlockAnchor(this)) {
					neutralizeAnchor(this, "programmatic-el.click");
					return;
				}
				return origElClick.apply(this, arguments);
			};
		}
		if (window.HTMLFormElement && window.HTMLFormElement.prototype) {
			var origFormSubmit = window.HTMLFormElement.prototype.submit;
			window.HTMLFormElement.prototype.submit = function () {
				var target = (this.getAttribute("target") || this.target || "").toLowerCase();
				var action = this.getAttribute("action") || this.action || "";
				if (target === "_blank" || isAdUrl(action)) {
					notifyBlocked("form-popup", String(action));
					return;
				}
				return origFormSubmit.apply(this, arguments);
			};
		}
	} catch (_e) {}

	// 3. Intercept user pointer/mouse/click events on invisible ad links & overlays in capture phase
	function handlePointerOrClick(event) {
		var targetEl = event.target;
		if (!targetEl || typeof targetEl.closest !== "function") return;
		var anchor = targetEl.closest("a");
		if (anchor && shouldBlockAnchor(anchor)) {
			event.preventDefault();
			event.stopPropagation();
			event.stopImmediatePropagation();
			neutralizeAnchor(anchor, "click-hijack-anchor");
			return false;
		}
		var adFrame = targetEl.closest(".ad-frame, .ad-banner, .ad-interstitial, .ad-dialog");
		if (adFrame) {
			event.preventDefault();
			event.stopPropagation();
			event.stopImmediatePropagation();
			try { adFrame.remove(); } catch (_e) {}
			notifyBlocked("ad-overlay-click", "");
			return false;
		}
	}

	["pointerdown", "mousedown", "mouseup", "click", "auxclick", "dblclick", "touchstart", "touchend"].forEach(function (evtName) {
		window.addEventListener(evtName, handlePointerOrClick, true);
		document.addEventListener(evtName, handlePointerOrClick, true);
	});

	// 4. Filter fetch (including AnimeEmbed /internal/session ad slots), XHR, and sendBeacon
	if (typeof window.fetch === "function") {
		var origFetch = window.fetch;
		window.fetch = function (input) {
			var url = typeof input === "string" ? input : (input && input.url) || "";
			if (isAdUrl(url)) {
				notifyBlocked("fetch-ad", url);
				return Promise.resolve(new Response("", { status: 204, statusText: "Blocked" }));
			}
			if (String(url).indexOf("/internal/session") !== -1) {
				return origFetch.apply(this, arguments).then(function (resp) {
					return resp.clone().json().then(function (data) {
						if (data && typeof data === "object") {
							data.ads = [];
							data.adUrls = {};
							return new Response(JSON.stringify(data), {
								status: resp.status,
								statusText: resp.statusText,
								headers: { "Content-Type": "application/json" }
							});
						}
						return resp;
					}).catch(function () { return resp; });
				});
			}
			return origFetch.apply(this, arguments);
		};
	}

	if (window.XMLHttpRequest && window.XMLHttpRequest.prototype) {
		var origOpen = window.XMLHttpRequest.prototype.open;
		window.XMLHttpRequest.prototype.open = function (_method, url) {
			if (isAdUrl(url)) {
				this.__animeBlockedAd = true;
				notifyBlocked("xhr-ad", String(url));
				return;
			}
			this.__animeBlockedAd = false;
			return origOpen.apply(this, arguments);
		};
		var origSend = window.XMLHttpRequest.prototype.send;
		window.XMLHttpRequest.prototype.send = function () {
			if (this.__animeBlockedAd) {
				return;
			}
			return origSend.apply(this, arguments);
		};
	}

	if (navigator && typeof navigator.sendBeacon === "function") {
		var origBeacon = navigator.sendBeacon.bind(navigator);
		navigator.sendBeacon = function (url, data) {
			if (isAdUrl(url)) {
				notifyBlocked("beacon-ad", String(url));
				return false;
			}
			return origBeacon(url, data);
		};
	}

	// 5. Inject defensive CSS and MutationObserver to strip ad overlays & invisible _blank links
	function injectDefensiveCss() {
		try {
			var head = document.head || document.documentElement;
			if (!head || document.getElementById("__animecinema_adblock_css")) return;
			var style = document.createElement("style");
			style.id = "__animecinema_adblock_css";
			style.textContent = [
				".ad-frame, .ad-banner, .ad-interstitial, .ad-dialog, iframe[title='Advertisement'], a[target='_blank'] {",
				"  display: none !important;",
				"  pointer-events: none !important;",
				"  width: 0 !important;",
				"  height: 0 !important;",
				"  opacity: 0 !important;",
				"  visibility: hidden !important;",
				"  z-index: -9999 !important;",
				"}"
			].join("\\n");
			head.appendChild(style);
		} catch (_e) {}
	}

	function cleanAdNode(node) {
		if (!node || node.nodeType !== 1) return;
		var tag = node.tagName ? node.tagName.toUpperCase() : "";
		if (tag === "A" && shouldBlockAnchor(node)) {
			neutralizeAnchor(node, "dom-anchor");
			return;
		}
		if (
			node.classList &&
			(node.classList.contains("ad-frame") ||
				node.classList.contains("ad-dialog") ||
				node.classList.contains("ad-interstitial") ||
				node.classList.contains("ad-banner"))
		) {
			try { node.remove(); } catch (_e) {}
			notifyBlocked("dom-ad-frame", "");
			return;
		}
		if (tag === "SCRIPT" || tag === "IFRAME") {
			var src = (node.getAttribute && node.getAttribute("src")) || "";
			var title = (node.getAttribute && node.getAttribute("title")) || "";
			var sandbox = (node.getAttribute && node.getAttribute("sandbox")) || "";
			if (isAdUrl(src) || title === "Advertisement" || sandbox.indexOf("allow-popups") !== -1) {
				try { node.remove(); } catch (_e) {}
				notifyBlocked("dom-" + tag.toLowerCase(), src || title);
				return;
			}
		}
		if (typeof node.querySelectorAll === "function") {
			node.querySelectorAll("a[target='_blank'], .ad-frame, iframe[title='Advertisement']").forEach(function (child) {
				try { child.remove(); } catch (_e) {}
			});
		}
	}

	injectDefensiveCss();
	document.addEventListener("DOMContentLoaded", injectDefensiveCss);

	try {
		var observer = new MutationObserver(function (mutations) {
			injectDefensiveCss();
			for (var i = 0; i < mutations.length; i++) {
				var nodes = mutations[i].addedNodes;
				for (var j = 0; j < nodes.length; j++) {
					cleanAdNode(nodes[j]);
				}
			}
		});
		observer.observe(document.documentElement || document, {
			childList: true,
			subtree: true,
		});
	} catch (_e) {}
	// 6. Intercept HTML5 Fullscreen API inside player & provider iframes so the native
	// Electrobun window enters full screen cleanly on Windows WebView2
	function notifyFullscreenToggle() {
		try {
			if (window === window.top && typeof window.__electrobunSendToHost === "function") {
				window.__electrobunSendToHost({
					type: "toggle-fullscreen"
				});
			} else if (window.top && window.top !== window) {
				window.top.postMessage(
					JSON.stringify({
						__animecinema_toggle_fullscreen: true
					}),
					"*"
				);
			}
		} catch (_e) {}
	}

	if (window === window.top) {
		window.addEventListener("message", function (event) {
			try {
				var data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
				if (data && data.__animecinema_toggle_fullscreen) {
					notifyFullscreenToggle();
				} else if (data && data.__animecinema_exit_fullscreen) {
					if (typeof window.__electrobunSendToHost === "function") {
						window.__electrobunSendToHost({
							type: "exit-fullscreen"
						});
					}
				} else if (data && data.__animecinema_shortcut && data.action) {
					if (typeof window.__electrobunSendToHost === "function") {
						window.__electrobunSendToHost({
							type: "player-shortcut",
							action: String(data.action)
						});
					}
				}
			} catch (_e) {}
		});
	}

	// 7. Handle remote playback commands (Space / K / J / L) & forward global shortcuts ([ / ] / F / T / R / Esc)
	// across all nested player iframes
	function controlLocalVideo(cmd) {
		try {
			var videos = document.querySelectorAll("video");
			for (var i = 0; i < videos.length; i++) {
				var v = videos[i];
				if (!v) continue;
				if (cmd === "toggle-play") {
					if (v.paused) {
						var p = v.play();
						if (p && typeof p.catch === "function") p.catch(function () {});
					} else {
						v.pause();
					}
				} else if (cmd === "seek-forward") {
					v.currentTime = Math.min(v.duration || Infinity, (v.currentTime || 0) + 10);
				} else if (cmd === "seek-backward") {
					v.currentTime = Math.max(0, (v.currentTime || 0) - 10);
				}
			}
			var subFrames = document.querySelectorAll("iframe");
			for (var j = 0; j < subFrames.length; j++) {
				try {
					if (subFrames[j].contentWindow) {
						subFrames[j].contentWindow.postMessage(
							JSON.stringify({ __animecinema_cmd: cmd }),
							"*"
						);
						if (cmd === "toggle-play") {
							subFrames[j].contentWindow.postMessage(
								JSON.stringify({ command: "play" }),
								"*"
							);
						}
					}
				} catch (_e2) {}
			}
		} catch (_e) {}
	}

	window.addEventListener("message", function (event) {
		try {
			var data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
			if (data && data.__animecinema_cmd) {
				controlLocalVideo(String(data.__animecinema_cmd));
			}
		} catch (_e) {}
	});

	window.__animeCinemaControlVideo = controlLocalVideo;

	function notifyHostShortcut(action) {
		try {
			if (window === window.top && typeof window.__electrobunSendToHost === "function") {
				window.__electrobunSendToHost({
					type: "player-shortcut",
					action: action
				});
			} else if (window.top && window.top !== window) {
				window.top.postMessage(
					JSON.stringify({
						__animecinema_shortcut: true,
						action: action
					}),
					"*"
				);
			}
		} catch (_e) {}
	}

	try {
		var pseudoFsEl = null;
		var applyPseudoFsStyle = function (el, active) {
			if (!el || !el.style) return;
			if (active) {
				el.dataset.__acOrigStyle = el.getAttribute("style") || "";
				el.style.setProperty("position", "fixed", "important");
				el.style.setProperty("inset", "0", "important");
				el.style.setProperty("width", "100vw", "important");
				el.style.setProperty("height", "100vh", "important");
				el.style.setProperty("z-index", "2147483647", "important");
			} else if (typeof el.dataset.__acOrigStyle === "string") {
				if (el.dataset.__acOrigStyle) {
					el.setAttribute("style", el.dataset.__acOrigStyle);
				} else {
					el.removeAttribute("style");
				}
				delete el.dataset.__acOrigStyle;
			}
		};

		var interceptedRequestFs = function () {
			applyPseudoFsStyle(pseudoFsEl, false);
			pseudoFsEl = this === document.documentElement ? document.body || this : this;
			applyPseudoFsStyle(pseudoFsEl, true);
			notifyFullscreenToggle();
			try {
				document.dispatchEvent(new Event("fullscreenchange", { bubbles: true }));
				document.dispatchEvent(new Event("webkitfullscreenchange", { bubbles: true }));
			} catch (_e) {}
			return Promise.resolve();
		};

		var interceptedExitFs = function () {
			applyPseudoFsStyle(pseudoFsEl, false);
			pseudoFsEl = null;
			notifyFullscreenToggle();
			try {
				document.dispatchEvent(new Event("fullscreenchange", { bubbles: true }));
				document.dispatchEvent(new Event("webkitfullscreenchange", { bubbles: true }));
			} catch (_e) {}
			return Promise.resolve();
		};

		if (window.Element && window.Element.prototype) {
			window.Element.prototype.requestFullscreen = interceptedRequestFs;
			window.Element.prototype.webkitRequestFullscreen = interceptedRequestFs;
			window.Element.prototype.webkitRequestFullScreen = interceptedRequestFs;
			window.Element.prototype.mozRequestFullScreen = interceptedRequestFs;
			window.Element.prototype.msRequestFullscreen = interceptedRequestFs;
		}
		if (window.Document && window.Document.prototype) {
			window.Document.prototype.exitFullscreen = interceptedExitFs;
			window.Document.prototype.webkitExitFullscreen = interceptedExitFs;
			window.Document.prototype.webkitCancelFullScreen = interceptedExitFs;
			window.Document.prototype.mozCancelFullScreen = interceptedExitFs;
			window.Document.prototype.msExitFullscreen = interceptedExitFs;
			Object.defineProperty(window.Document.prototype, "fullscreenEnabled", {
				configurable: true,
				get: function () { return true; }
			});
			Object.defineProperty(window.Document.prototype, "webkitFullscreenEnabled", {
				configurable: true,
				get: function () { return true; }
			});
			Object.defineProperty(window.Document.prototype, "fullscreenElement", {
				configurable: true,
				get: function () { return pseudoFsEl; }
			});
			Object.defineProperty(window.Document.prototype, "webkitFullscreenElement", {
				configurable: true,
				get: function () { return pseudoFsEl; }
			});
		}
		window.addEventListener(
			"keydown",
			function (e) {
				if (!e) return;
				var tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : "";
				if (tag === "INPUT" || tag === "TEXTAREA" || (e.target && e.target.isContentEditable)) {
					return;
				}
				if (e.key === "Escape") {
					if (pseudoFsEl) {
						applyPseudoFsStyle(pseudoFsEl, false);
						pseudoFsEl = null;
					}
					try {
						if (window === window.top && typeof window.__electrobunSendToHost === "function") {
							window.__electrobunSendToHost({
								type: "exit-fullscreen"
							});
						} else if (window.top && window.top !== window) {
							window.top.postMessage(
								JSON.stringify({
									__animecinema_exit_fullscreen: true
								}),
								"*"
							);
						}
					} catch (_e) {}
					return;
				}
				if (e.ctrlKey || e.metaKey || e.altKey) return;

				var key = e.key;
				var lower = key.toLowerCase();
				if (key === "[") {
					e.preventDefault();
					notifyHostShortcut("prev-episode");
				} else if (key === "]") {
					e.preventDefault();
					notifyHostShortcut("next-episode");
				} else if (lower === "f") {
					e.preventDefault();
					notifyFullscreenToggle();
				} else if (lower === "t") {
					e.preventDefault();
					notifyHostShortcut("toggle-theater");
				} else if (lower === "r") {
					e.preventDefault();
					notifyHostShortcut("reload-stream");
				} else if (lower === "k") {
					e.preventDefault();
					controlLocalVideo("toggle-play");
				} else if (lower === "j") {
					e.preventDefault();
					controlLocalVideo("seek-backward");
				} else if (lower === "l") {
					e.preventDefault();
					controlLocalVideo("seek-forward");
				}
			},
			true
		);
	} catch (_e) {}
})();
`;
}

function renderErrorHtml(message: string): string {
	return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8" />
	<title>Stream Unavailable</title>
	<style>
		html, body {
			margin: 0;
			padding: 0;
			width: 100%;
			height: 100%;
			background: #0b0d10;
			color: #e5e7eb;
			font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 8px;
			text-align: center;
		}
		span { color: #9ca3af; font-size: 13px; }
	</style>
</head>
<body>
	<strong>Stream Unavailable</strong>
	<span>${escapeHtmlAttr(message)}</span>
</body>
</html>`;
}

function renderPlayerHtml(params: {
	targetSrc: string;
	animeId: number;
	episode: number;
	provider: string;
	track: string;
	sessionToken: string;
}): string {
	const safeSrcAttr = escapeHtmlAttr(params.targetSrc);
	const metaJson = JSON.stringify({
		animeId: params.animeId,
		episode: params.episode,
		provider: params.provider,
		track: params.track,
		token: params.sessionToken,
	});

	return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1.0" />
	<title>AnimeCinema Player</title>
	<script src="/preload.js"></script>
	<style>
		* { box-sizing: border-box; }
		html, body {
			margin: 0;
			padding: 0;
			width: 100%;
			height: 100%;
			background: #000;
			overflow: hidden;
			font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
			color: #f3f4f6;
		}
		#anime-embed-frame {
			position: fixed;
			inset: 0;
			width: 100%;
			height: 100%;
			border: 0;
			background: #000;
		}
		#player-loading {
			position: fixed;
			inset: 0;
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 12px;
			background: rgba(11, 13, 16, 0.88);
			z-index: 10;
			pointer-events: none;
			transition: opacity 0.2s ease, visibility 0.2s ease;
		}
		#player-loading.is-hidden {
			opacity: 0;
			visibility: hidden;
			pointer-events: none;
		}
		.spinner {
			width: 36px;
			height: 36px;
			border: 3px solid rgba(255, 255, 255, 0.14);
			border-top-color: #e50914;
			border-radius: 9999px;
			animation: spin 0.75s linear infinite;
		}
		.loading-label {
			font-size: 13px;
			font-weight: 600;
			letter-spacing: 0.02em;
			color: #d1d5db;
		}
		@keyframes spin {
			to { transform: rotate(360deg); }
		}
	</style>
</head>
<body>
	<iframe
		id="anime-embed-frame"
		src="${safeSrcAttr}"
		referrerpolicy="origin"
		allowfullscreen="true"
		webkitallowfullscreen="true"
		mozallowfullscreen="true"
		allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
	></iframe>

	<div id="player-loading">
		<div class="spinner"></div>
		<div class="loading-label">Loading Stream...</div>
	</div>

	<script>
		(function () {
			var META = ${metaJson};
			var frame = document.getElementById("anime-embed-frame");
			var loadingEl = document.getElementById("player-loading");

			function showLoading() {
				if (loadingEl) {
					loadingEl.classList.remove("is-hidden");
				}
			}

			function hideLoading() {
				if (loadingEl) {
					loadingEl.classList.add("is-hidden");
				}
			}

			if (frame) {
				frame.addEventListener("load", hideLoading);
			}
			setTimeout(hideLoading, 1500);

			window.__animeCinemaSwitchStream = function (nextConfig) {
				if (!nextConfig || typeof nextConfig !== "object") return false;
				showLoading();
				META.animeId = Number(nextConfig.animeId || META.animeId || 0);
				META.episode = Number(nextConfig.episode || META.episode || 1);
				META.provider = String(nextConfig.provider || META.provider || "aniembed");
				META.track = nextConfig.track === "sub" ? "sub" : "dub";
				lastSentEpochMs = 0;

				var oldFrame = document.getElementById("anime-embed-frame");
				var parent = oldFrame && oldFrame.parentNode ? oldFrame.parentNode : document.body;
				if (oldFrame) {
					try {
						oldFrame.src = "about:blank";
						oldFrame.remove();
					} catch (_e) {}
				}

				var freshFrame = document.createElement("iframe");
				freshFrame.id = "anime-embed-frame";
				freshFrame.setAttribute("referrerpolicy", "origin");
				freshFrame.setAttribute("allowfullscreen", "true");
				freshFrame.setAttribute("webkitallowfullscreen", "true");
				freshFrame.setAttribute("mozallowfullscreen", "true");
				freshFrame.setAttribute("allow", "autoplay; encrypted-media; fullscreen; picture-in-picture");
				freshFrame.addEventListener("load", hideLoading);
				freshFrame.src = String(nextConfig.src || "");
				parent.insertBefore(freshFrame, loadingEl || null);
				frame = freshFrame;
				setTimeout(hideLoading, 1500);
				return true;
			};

			var lastSentEpochMs = 0;

			function sendProgressToHost(currentTime, duration, eventName) {
				var now = Date.now();
				var isTerminalEvent = eventName === "ended" || eventName === "pause";
				if (!isTerminalEvent && now - lastSentEpochMs < 10000) {
					return;
				}
				if (currentTime <= 0 && !isTerminalEvent) {
					return;
				}
				lastSentEpochMs = now;

				var safeTime = Math.max(0, Math.round(currentTime));
				var safeDuration = Math.max(0, Math.round(duration));
				var safeEvent = String(eventName || "timeupdate");

				if (typeof window.__electrobunSendToHost === "function") {
					window.__electrobunSendToHost({
						type: "player-progress",
						currentTime: safeTime,
						duration: safeDuration,
						eventType: safeEvent,
					});
				}

				if (META.animeId > 0) {
					try {
						fetch("/progress", {
							method: "POST",
							headers: {
								"Content-Type": "application/json",
								"X-Player-Token": META.token,
							},
							body: JSON.stringify({
								animeId: META.animeId,
								episode: META.episode,
								provider: META.provider,
								track: META.track,
								currentTime: safeTime,
								duration: safeDuration,
								eventType: safeEvent,
							}),
						}).catch(function () {});
					} catch (_e) {}
				}
			}

			window.addEventListener("message", function (event) {
				hideLoading();
				try {
					var payload = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
					if (!payload || typeof payload !== "object") return;

					var currentTime = 0;
					var duration = 0;
					var eventName = "timeupdate";

					if (payload.source === "aniembed") {
						var aniEvent = String(payload.name || payload.event || "");
						if (aniEvent === "next") {
							if (typeof window.__electrobunSendToHost === "function") {
								window.__electrobunSendToHost({
									type: "player-shortcut",
									action: "next-episode"
								});
							}
							return;
						}
						if (aniEvent === "previous" || aniEvent === "prev") {
							if (typeof window.__electrobunSendToHost === "function") {
								window.__electrobunSendToHost({
									type: "player-shortcut",
									action: "prev-episode"
								});
							}
							return;
						}
						eventName = aniEvent || "progress";
						var ad = payload.data || {};
						currentTime = Number(ad.currentTime || ad.time || ad.timestamp || ad.watched || 0);
						duration = Number(ad.duration || 0);
					} else if (payload.channel === "animeembed" || payload.channel === "tryembed") {
						eventName = payload.event || "progress";
						var d = payload.data || {};
						currentTime = Number(d.currentTime || d.time || 0);
						duration = Number(d.duration || 0);
					} else if (payload.channel === "megacloud") {
						eventName = payload.event || (payload.data && payload.data.event) || "timeupdate";
						var md = payload.data || payload;
						currentTime = Number(md.currentTime || md.time || 0);
						duration = Number(md.duration || 0);
					} else if (payload.type === "watching-log") {
						eventName = payload.event || "timeupdate";
						currentTime = Number(payload.currentTime || payload.time || 0);
						duration = Number(payload.duration || 0);
					} else if (payload.type === "PLAYER_EVENT" && payload.data) {
						eventName = payload.data.event || "timeupdate";
						currentTime = Number(
							payload.data.currentTime || payload.data.timestamp || payload.data.time || 0
						);
						duration = Number(payload.data.duration || 0);
					} else if (payload.type === "MEDIA_DATA" && payload.data && payload.data.progress) {
						eventName = "progress";
						currentTime = Number(payload.data.progress.watched || 0);
						duration = Number(payload.data.progress.duration || 0);
					} else if (payload.event || payload.currentTime || payload.time) {
						eventName = payload.event || "timeupdate";
						currentTime = Number(
							payload.currentTime ||
								payload.time ||
								(payload.data && (payload.data.currentTime || payload.data.time)) ||
								0
						);
						duration = Number(
							payload.duration || (payload.data && payload.data.duration) || 0
						);
					}

					// Normalize MegaPlay / MegaCloud "complete" event to "ended" so Auto-Next fires across all 4 servers
					if (eventName === "complete" || eventName === "completed" || eventName === "finish") {
						eventName = "ended";
					}

					// Also detect near-end completion on watching-log / time events when duration is known
					if (
						eventName !== "ended" &&
						duration >= 60 &&
						currentTime > 0 &&
						duration - currentTime <= 1.5
					) {
						eventName = "ended";
					}

					if (currentTime > 0 || eventName === "ended" || eventName === "pause") {
						sendProgressToHost(currentTime, duration, eventName);
					}
				} catch (_err) {}
			});

			// Poll local player server for remote keyboard commands when focus is in the outer app shell
			setInterval(function () {
				fetch("/poll-command", {
					headers: { "X-Player-Token": META.token }
				})
					.then(function (r) { return r.ok ? r.json() : null; })
					.then(function (res) {
						if (res && res.command && typeof window.__animeCinemaControlVideo === "function") {
							window.__animeCinemaControlVideo(res.command);
						}
					})
					.catch(function () {});
			}, 250);
		})();
	</script>
</body>
</html>`;
}

export function startPlayerServer(options?: {
	onProgress?: (payload: PlayerProgressPayload) => void;
}): PlayerServerInstance {
	const sessionToken = crypto.randomUUID();
	const preloadBody = buildPreloadScript();
	const commandQueue: string[] = [];

	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		async fetch(req) {
			const url = new URL(req.url);

			if (req.method === "GET" && url.pathname === "/poll-command") {
				const tokenHeader = req.headers.get("X-Player-Token");
				if (tokenHeader !== sessionToken) {
					return Response.json({ command: null }, { status: 403 });
				}
				const nextCmd = commandQueue.shift() ?? null;
				return Response.json(
					{ command: nextCmd },
					{ headers: { "Cache-Control": "no-store" } },
				);
			}

			if (req.method === "GET" && url.pathname === "/preload.js") {
				return new Response(preloadBody, {
					status: 200,
					headers: {
						"Content-Type": "application/javascript; charset=utf-8",
						"Cache-Control": "no-store",
					},
				});
			}

			if (req.method === "GET" && url.pathname === "/player") {
				const targetSrc = url.searchParams.get("src") || "";
				if (!targetSrc || !isAllowedStreamUrl(targetSrc)) {
					return new Response(
						renderErrorHtml("This stream host is not in the trusted provider allowlist."),
						{
							status: 403,
							headers: {
								"Content-Type": "text/html; charset=utf-8",
								"Cache-Control": "no-store",
							},
						},
					);
				}

				const animeId = Math.max(0, Math.trunc(Number(url.searchParams.get("animeId") || 0)));
				const episode = Math.max(1, Math.trunc(Number(url.searchParams.get("episode") || 1)));
				const provider = url.searchParams.get("provider") || "aniembed";
				const track = url.searchParams.get("track") === "sub" ? "sub" : "dub";

				return new Response(
					renderPlayerHtml({
						targetSrc,
						animeId,
						episode,
						provider,
						track,
						sessionToken,
					}),
					{
						status: 200,
						headers: {
							"Content-Type": "text/html; charset=utf-8",
							"Cache-Control": "no-store",
						},
					},
				);
			}

			if (req.method === "POST" && url.pathname === "/progress") {
				const tokenHeader = req.headers.get("X-Player-Token");
				if (tokenHeader !== sessionToken) {
					return Response.json({ ok: false, error: "Forbidden" }, { status: 403 });
				}

				try {
					const body = (await req.json()) as Partial<PlayerProgressPayload>;
					const animeId = Math.trunc(Number(body.animeId || 0));
					const episode = Math.max(1, Math.trunc(Number(body.episode || 1)));
					if (!Number.isFinite(animeId) || animeId <= 0) {
						return Response.json({ ok: false, error: "Invalid animeId" }, { status: 400 });
					}

					options?.onProgress?.({
						animeId,
						episode,
						provider: String(body.provider || "aniembed"),
						track: body.track === "sub" ? "sub" : "dub",
						currentTime: Math.max(0, Math.round(Number(body.currentTime || 0))),
						duration: Math.max(0, Math.round(Number(body.duration || 0))),
						eventType: String(body.eventType || "timeupdate"),
					});

					return Response.json({ ok: true });
				} catch {
					return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
				}
			}

			return new Response("Not Found", { status: 404 });
		},
	});

	const port = server.port ?? 0;
	const baseUrl = `http://127.0.0.1:${port}`;

	return {
		port,
		baseUrl,
		sessionToken,
		preloadScript: preloadBody,
		buildPlayerUrl(params: PlayerUrlParams): string {
			const query = new URLSearchParams({
				src: params.src,
				animeId: String(params.animeId),
				episode: String(params.episode),
				provider: params.provider,
				track: params.track,
			});
			return `${baseUrl}/player?${query.toString()}`;
		},
		queueCommand(command: string) {
			commandQueue.push(command);
			if (commandQueue.length > 10) {
				commandQueue.shift();
			}
		},
		stop() {
			server.stop(true);
		},
	};
}

