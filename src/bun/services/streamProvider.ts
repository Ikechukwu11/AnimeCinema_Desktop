import type {
	AudioTrack,
	ProviderMeta,
	StreamEmbedResult,
	StreamProviderKey,
} from "../../shared/rpc";

export const STREAM_PROVIDERS: Record<StreamProviderKey, ProviderMeta> = {
	aniembed: {
		key: "aniembed",
		label: "AniEmbed",
		badge: "Default • Multi-Audio",
		host: "aniembed.se",
		description: "Fast AniList stream with timestamp resume, next/prev sync & multi-provider switch",
	},
	megabuzz: {
		key: "megabuzz",
		label: "MegaBuzz",
		badge: "HD • Auto-Sync",
		host: "megaplay.buzz",
		description: "Fast HLS stream with timestamp resume & multi-quality selector",
	},
	animeembed: {
		key: "animeembed",
		label: "AnimeEmbed",
		badge: "Auto-Skip • Multi-Track",
		host: "animeembed.com",
		description: "Native intro/outro auto-skip, caption styling & postMessage sync",
	},
	tryembed: {
		key: "tryembed",
		label: "TryEmbed",
		badge: "Silicon • Fast",
		host: "tryembed.us.cc",
		description: "High-availability TryEmbed player with auto-skip, skinning & resume",
	},
	vidnest: {
		key: "vidnest",
		label: "Vidnest",
		badge: "Multi-Server",
		host: "vidnest.fun",
		description: "Multi-server AniList player with MEDIA_DATA & PLAYER_EVENT sync",
	},
};

export const ALLOWED_STREAM_HOSTS: string[] = [
	"aniembed.se",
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
	"vidsrc.cc",
];

export const AD_KEYWORDS: string[] = [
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
	"abscloud.org",
	"statlytic.net",
	"tsyndicate.com",
	"realsrv.com",
	"exosrv.com",
	"betteradsystem.com",
	"dtscout.com",
	"tzegilo.com",
	"auesk.com",
	"bvtpk.com",
	"izcle.com",
];

export function isAllowedStreamUrl(rawUrl: string): boolean {
	try {
		const parsed = new URL(rawUrl);
		if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
			return false;
		}
		const host = parsed.hostname.toLowerCase();
		return ALLOWED_STREAM_HOSTS.some(
			(allowed) => host === allowed || host.endsWith(`.${allowed}`),
		);
	} catch {
		return false;
	}
}

export function normalizeProvider(provider?: string | null): StreamProviderKey {
	const key = String(provider ?? "").trim().toLowerCase();
	if (key === "megaplay") {
		return "megabuzz";
	}
	if (key in STREAM_PROVIDERS) {
		return key as StreamProviderKey;
	}
	return "aniembed";
}

export function normalizeTrack(track?: string | null): AudioTrack {
	return String(track ?? "").trim().toLowerCase() === "sub" ? "sub" : "dub";
}

export function buildNavigationRules(playerOrigin?: string): string[] {
	const rules = [
		"*",
		"^intent:*",
		"^market:*",
		"^mailto:*",
		"^tel:*",
		...AD_KEYWORDS.map((kw) => `^*://*${kw}*`),
	];
	if (playerOrigin) {
		rules.push(`${playerOrigin}/*`);
	}
	return rules;
}

export interface BuildStreamEmbedInput {
	animeId: number;
	episode: number;
	provider?: string | null;
	track?: string | null;
	resumeSeconds?: number;
	autoSkip?: boolean;
	autoNext?: boolean;
	forceReloadToken?: number;
}

export function buildStreamEmbed(input: BuildStreamEmbedInput): StreamEmbedResult {
	const providerKey = normalizeProvider(input.provider);
	const trackKey = normalizeTrack(input.track);
	const episodeNum = Math.max(1, Math.trunc(input.episode));
	const seconds = Math.max(0, Math.trunc(input.resumeSeconds ?? 0));
	const autoSkip = input.autoSkip === false ? 0 : 1;
	const autoNext = input.autoNext === false ? 0 : 1;

	let url: string;
	if (providerKey === "aniembed") {
		const params = new URLSearchParams({
			lang: trackKey,
			autoplay: "1",
			hasPrev: episodeNum > 1 ? "1" : "0",
			hasNext: "1",
		});
		if (seconds > 0) params.set("t", String(seconds));
		url = `https://aniembed.se/e/${input.animeId}/${episodeNum}?${params.toString()}`;
	} else if (providerKey === "animeembed") {
		const params = new URLSearchParams({
			track: trackKey,
			autoPlay: "1",
			autoSkip: String(autoSkip),
			autoNext: String(autoNext),
			accent: "E50914",
			captionBg: "1",
		});
		if (seconds > 0) params.set("start", String(seconds));
		url = `https://animeembed.com/embed/ani/${input.animeId}/${episodeNum}?${params.toString()}`;
	} else if (providerKey === "tryembed") {
		const params = new URLSearchParams({
			autoplay: "true",
			autoSkip: autoSkip ? "true" : "false",
			autoNext: autoNext ? "true" : "false",
			skin: "silicon",
		});
		if (seconds > 0) params.set("startAt", String(seconds));
		url = `https://tryembed.us.cc/embed/anime/${input.animeId}/${episodeNum}/${trackKey}?${params.toString()}`;
	} else if (providerKey === "vidnest") {
		url = `https://vidnest.fun/anime/${input.animeId}/${episodeNum}/${trackKey}`;
		if (seconds > 0) {
			url += `?startAt=${seconds}`;
		}
	} else {
		const params = new URLSearchParams({
			autoPlay: "true",
			q: "720",
		});
		if (seconds > 0) {
			params.set("oa", String(seconds));
			params.set("progress", String(seconds));
			params.set("time", String(seconds));
		}
		url = `https://megaplay.buzz/stream/ani/${input.animeId}/${episodeNum}/${trackKey}?${params.toString()}`;
	}

	if (input.forceReloadToken && input.forceReloadToken > 0) {
		url += `${url.includes("?") ? "&" : "?"}_r=${Math.trunc(input.forceReloadToken)}`;
	}

	const parsed = new URL(url);
	const meta = STREAM_PROVIDERS[providerKey];

	return {
		url,
		player_url: "",
		preload_script: "",
		base_url: `${parsed.protocol}//${parsed.host}`,
		provider: providerKey,
		track: trackKey,
		label: meta.label,
		resume_seconds: seconds,
		allowed_hosts: ALLOWED_STREAM_HOSTS,
		navigation_rules: buildNavigationRules(),
	};
}
