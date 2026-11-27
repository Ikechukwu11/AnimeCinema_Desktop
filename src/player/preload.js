(function () {
	if (window.__animePlayerAdBlockInstalled) return;
	window.__animePlayerAdBlockInstalled = true;

	var AD_KEYWORDS = [
		"doubleclick.net",
		"googlesyndication.com",
		"adservice.google",
		"popads.net",
		"popcash.net",
		"propellerads.com",
		"adsterra.com",
		"exoclick.com",
		"juicyads.com",
		"clickadu.com",
		"hilltopads.net",
		"trafficjunky.net",
		"histats.com",
		"acscdn.com",
		"usrpubtrk.com",
		"onclickalgo.com",
		"tsyndicate.com",
		"realsrv.com",
		"syndication.exosrv.com",
		"betteradsystem.com",
		"mc.yandex.ru"
	];

	var ALLOWED_STREAM_HOSTS = [
		"megaplay.buzz",
		"animeembed.com",
		"tryembed.com",
		"tryembed.us.cc",
		"vidnest.fun",
		"megacloud.tv",
		"megacloud.blog",
		"rapid-cloud.co",
		"vidstream.pro",
		"player.videasy.net",
		"vidsrc.cc"
	];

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

	function isAllowedExternalUrl(raw) {
		try {
			var parsed = new URL(String(raw), window.location.href);
			if (parsed.protocol === "views:") return true;
			if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
			var host = parsed.hostname.toLowerCase();
			return ALLOWED_STREAM_HOSTS.some(function (allowed) {
				return host === allowed || host.endsWith("." + allowed);
			});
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

	// 1. Neutralize popup windows (window.open)
	try {
		Object.defineProperty(window, "open", {
			configurable: true,
			writable: false,
			value: function (url) {
				notifyBlocked("window.open", url ? String(url) : "");
				return null;
			}
		});
	} catch (_e) {
		window.open = function (url) {
			notifyBlocked("window.open", url ? String(url) : "");
			return null;
		};
	}

	// 2. Block _blank / ad-domain anchor hijacks in capture phase
	window.addEventListener(
		"click",
		function (event) {
			var anchor = event.target && event.target.closest ? event.target.closest("a") : null;
			if (!anchor) return;
			var href = anchor.getAttribute("href") || "";
			var target = (anchor.getAttribute("target") || "").toLowerCase();
			if (
				target === "_blank" ||
				isAdUrl(href) ||
				(href && !href.startsWith("#") && !href.startsWith("javascript:") && !isAllowedExternalUrl(href))
			) {
				event.preventDefault();
				event.stopPropagation();
				event.stopImmediatePropagation();
				notifyBlocked("anchor-redirect", href);
			}
		},
		true
	);

	// 3. Filter fetch / XHR / sendBeacon ad network calls
	if (typeof window.fetch === "function") {
		var origFetch = window.fetch;
		window.fetch = function (input, init) {
			var url = typeof input === "string" ? input : (input && input.url) || "";
			if (isAdUrl(url)) {
				notifyBlocked("fetch-ad", url);
				return Promise.resolve(new Response("", { status: 204, statusText: "Blocked" }));
			}
			return origFetch.apply(this, arguments);
		};
	}

	if (window.XMLHttpRequest && window.XMLHttpRequest.prototype) {
		var origOpen = window.XMLHttpRequest.prototype.open;
		window.XMLHttpRequest.prototype.open = function (method, url) {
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

	// 4. Strip dynamically injected ad <script> or <iframe> elements
	try {
		var observer = new MutationObserver(function (mutations) {
			for (var i = 0; i < mutations.length; i++) {
				var nodes = mutations[i].addedNodes;
				for (var j = 0; j < nodes.length; j++) {
					var node = nodes[j];
					if (!node || node.nodeType !== 1) continue;
					var tag = node.tagName ? node.tagName.toUpperCase() : "";
					if (tag === "SCRIPT" || tag === "IFRAME") {
						var src = node.getAttribute("src") || "";
						if (isAdUrl(src)) {
							node.remove();
							notifyBlocked("dom-" + tag.toLowerCase(), src);
						}
					}
				}
			}
		});
		observer.observe(document.documentElement || document, {
			childList: true,
			subtree: true,
		});
	} catch (_e) {}
})();

