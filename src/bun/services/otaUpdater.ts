import {
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { OtaPhase, OtaUpdateState } from "../../shared/rpc";

export interface NativeUpdaterAdapter {
	onStatusChange(
		listener:
			| ((entry: {
					status: string;
					message: string;
					timestamp: number;
					details?: {
						progress?: number;
						bytesDownloaded?: number;
						totalBytes?: number;
						errorMessage?: string;
					};
			  }) => void)
			| null,
	): void;
	checkForUpdate(): Promise<{
		version: string;
		hash: string;
		updateAvailable: boolean;
		updateReady: boolean;
		error: string;
	}>;
	downloadUpdate(): Promise<void>;
	applyUpdate(): Promise<void>;
	getLocalInfo(): Promise<{
		version: string;
		hash: string;
		baseUrl: string;
		channel: string;
	}>;
}

export interface OtaManifestJson {
	schemaVersion?: number;
	identifier?: string;
	channel?: string;
	version: string;
	hash?: string;
	platform?: string;
	arch?: string;
	notes?: string;
	releaseNotes?: string;
	publishedAt?: string;
	artifact?: {
		file: string;
		size?: number;
	};
}

export interface OtaUpdaterServiceOptions {
	appRootDir: string;
	stagingDir: string;
	isPortable: boolean;
	defaultVersion?: string;
	getFeedUrl: () => string;
	getAutoDownload: () => boolean;
	getAutoApplyOnClose: () => boolean;
	nativeUpdater?: NativeUpdaterAdapter | null;
	onStateChange?: (state: OtaUpdateState) => void;
	onQuitAndRestart?: () => void;
}

export function compareSemver(a: string, b: string): number {
	const cleanA = String(a || "0.0.0").replace(/^v/i, "").trim();
	const cleanB = String(b || "0.0.0").replace(/^v/i, "").trim();
	const partsA = cleanA.split(/[.-]/).map((p) => (Number.isNaN(Number(p)) ? p : Number(p)));
	const partsB = cleanB.split(/[.-]/).map((p) => (Number.isNaN(Number(p)) ? p : Number(p)));
	const len = Math.max(partsA.length, partsB.length);
	for (let i = 0; i < len; i++) {
		const va = partsA[i] ?? 0;
		const vb = partsB[i] ?? 0;
		if (typeof va === "number" && typeof vb === "number") {
			if (va > vb) return 1;
			if (va < vb) return -1;
		} else {
			const sa = String(va);
			const sb = String(vb);
			if (sa > sb) return 1;
			if (sa < sb) return -1;
		}
	}
	return 0;
}

export class OtaUpdaterService {
	private readonly options: OtaUpdaterServiceOptions;
	private state: OtaUpdateState;
	private downloadedBundlePath: string | null = null;
	private remoteArtifactUrl: string | null = null;
	private isSimulatingDemo = false;

	constructor(options: OtaUpdaterServiceOptions) {
		this.options = options;

		const localMeta = this.readLocalVersionJson();
		this.state = {
			phase: "idle",
			currentVersion: localMeta.version,
			currentHash: localMeta.hash,
			channel: localMeta.channel,
			feedUrl: options.getFeedUrl() || localMeta.baseUrl,
			usingNativeUpdater: Boolean(options.nativeUpdater && localMeta.baseUrl),
			isPortable: options.isPortable,
			availableVersion: null,
			availableHash: null,
			releaseNotes: null,
			publishedAt: null,
			downloadProgress: 0,
			bytesDownloaded: 0,
			totalBytes: 0,
			statusMessage: "Up to date",
			errorMessage: null,
			deferredToExit: options.getAutoApplyOnClose(),
			lastCheckedAt: null,
		};

		this.bindNativeUpdaterEvents();
	}

	private readLocalVersionJson(): {
		version: string;
		hash: string;
		channel: string;
		baseUrl: string;
	} {
		const candidates = [
			join(this.options.appRootDir, "Resources", "version.json"),
			join(dirname(process.execPath), "..", "Resources", "version.json"),
		];
		for (const candidate of candidates) {
			try {
				if (existsSync(candidate)) {
					const parsed = JSON.parse(readFileSync(candidate, "utf-8")) as {
						version?: string;
						hash?: string;
						channel?: string;
						baseUrl?: string;
					};
					return {
						version: parsed.version || this.options.defaultVersion || "1.0.0",
						hash: parsed.hash || "local-dev",
						channel: parsed.channel || "stable",
						baseUrl: parsed.baseUrl || "",
					};
				}
			} catch {
				// ignore malformed local version.json
			}
		}
		return {
			version: this.options.defaultVersion || "1.0.0",
			hash: "dev-build",
			channel: "stable",
			baseUrl: "",
		};
	}

	private bindNativeUpdaterEvents(): void {
		const native = this.options.nativeUpdater;
		if (!native) return;

		try {
			native.onStatusChange((entry) => {
				if (this.isSimulatingDemo) return;
				const d = entry.details || {};

				if (entry.status === "checking") {
					this.patchState({
						phase: "checking",
						statusMessage: entry.message || "Checking for updates...",
						errorMessage: null,
					});
				} else if (entry.status === "no-update") {
					this.patchState({
						phase: "up-to-date",
						statusMessage: "AnimeCinema is up to date.",
						lastCheckedAt: new Date().toISOString(),
					});
				} else if (entry.status === "update-available") {
					this.patchState({
						phase: "available",
						statusMessage: entry.message || "A new update is available.",
						lastCheckedAt: new Date().toISOString(),
					});
				} else if (
					entry.status === "downloading" ||
					entry.status === "download-starting" ||
					entry.status === "downloading-patch" ||
					entry.status === "downloading-full-bundle" ||
					entry.status === "download-progress"
				) {
					const pct =
						typeof d.progress === "number"
							? Math.min(99, Math.max(1, Math.round(d.progress)))
							: d.totalBytes && d.bytesDownloaded
								? Math.min(99, Math.max(1, Math.round((d.bytesDownloaded / d.totalBytes) * 100)))
								: Math.min(95, this.state.downloadProgress + 5);
					this.patchState({
						phase: "downloading",
						downloadProgress: pct,
						bytesDownloaded: d.bytesDownloaded ?? this.state.bytesDownloaded,
						totalBytes: d.totalBytes ?? this.state.totalBytes,
						statusMessage: entry.message || `Downloading update (${pct}%)...`,
					});
				} else if (entry.status === "decompressing" || entry.status === "applying-patch") {
					this.patchState({
						phase: "downloading",
						downloadProgress: 98,
						statusMessage: entry.message || "Verifying & unpacking update...",
					});
				} else if (entry.status === "download-complete" || entry.status === "complete") {
					this.patchState({
						phase: "ready",
						downloadProgress: 100,
						statusMessage: "Update downloaded and ready to install.",
					});
				} else if (
					entry.status === "applying" ||
					entry.status === "replacing-app" ||
					entry.status === "launching-new-version"
				) {
					this.patchState({
						phase: "applying",
						statusMessage: entry.message || "Applying update and restarting...",
					});
				} else if (entry.status === "error") {
					this.patchState({
						phase: "error",
						errorMessage: d.errorMessage || entry.message || "Update error",
						statusMessage: d.errorMessage || entry.message || "Update failed",
					});
				}
			});
		} catch {
			// Native updater unavailable in dev/test mode
		}
	}

	private patchState(partial: Partial<OtaUpdateState>): OtaUpdateState {
		this.state = {
			...this.state,
			...partial,
			feedUrl: this.options.getFeedUrl() || this.state.feedUrl,
		};
		this.options.onStateChange?.(this.state);
		return this.state;
	}

	getState(): OtaUpdateState {
		return {
			...this.state,
			feedUrl: this.options.getFeedUrl() || this.state.feedUrl,
		};
	}

	setDeferredToExit(defer: boolean): OtaUpdateState {
		return this.patchState({
			deferredToExit: defer,
			statusMessage: defer
				? `v${this.state.availableVersion || "next"} will install automatically when AnimeCinema closes.`
				: `v${this.state.availableVersion || "next"} is ready to install.`,
		});
	}

	async checkForUpdate(options?: {
		manual?: boolean;
		simulateDemo?: boolean;
	}): Promise<OtaUpdateState> {
		if (this.state.phase === "downloading" || this.state.phase === "applying") {
			return this.getState();
		}

		if (options?.simulateDemo) {
			this.isSimulatingDemo = true;
			this.patchState({
				phase: "checking",
				statusMessage: "Checking release feed for updates...",
				errorMessage: null,
			});
			await new Promise((r) => setTimeout(r, 450));

			const [maj, min, pat] = this.state.currentVersion
				.split(".")
				.map((n) => Number(n) || 0);
			const nextVer = `${maj}.${min + 1}.${pat}`;

			this.patchState({
				phase: "available",
				availableVersion: nextVer,
				availableHash: "ota-demo-9f82c1",
				releaseNotes:
					"• Faster HLS stream pre-buffering & multi-frame ad-shield rules\n• Smooth background OTA delta patching\n• 14 studio-grade anime themes & custom titlebar polish",
				publishedAt: new Date().toISOString(),
				downloadProgress: 0,
				bytesDownloaded: 0,
				totalBytes: 47_000_058,
				statusMessage: `AnimeCinema v${nextVer} is available!`,
				errorMessage: null,
				lastCheckedAt: new Date().toISOString(),
			});

			if (this.options.getAutoDownload()) {
				void this.downloadUpdate();
			}
			return this.getState();
		}

		this.isSimulatingDemo = false;
		const customFeedUrl = this.options.getFeedUrl().trim();
		const localMeta = this.readLocalVersionJson();
		const activeBaseUrl = (customFeedUrl || localMeta.baseUrl || "").replace(/\/+$/, "");

		this.patchState({
			phase: "checking",
			statusMessage: "Checking for updates...",
			errorMessage: null,
		});

		// 1. If a custom HTTP feed URL or release.baseUrl is configured, fetch `<baseUrl>/stable-win-x64-update.json`
		if (activeBaseUrl) {
			try {
				const platform = process.platform === "win32" ? "win" : process.platform;
				const arch = process.arch === "arm64" ? "arm64" : "x64";
				const channel = localMeta.channel || "stable";
				const manifestUrl = activeBaseUrl.endsWith(".json")
					? activeBaseUrl
					: `${activeBaseUrl}/${channel}-${platform}-${arch}-update.json`;
				const baseFolderUrl = manifestUrl.substring(0, manifestUrl.lastIndexOf("/"));

				const res = await fetch(`${manifestUrl}?cache=${Date.now()}`, {
					headers: { Accept: "application/json" },
				});

				// Reconcile HTTP 404 on GitHub Releases when a release was published in normal
				// 'release' mode (without *-update.json) or when no OTA release has been published yet.
				if (res.status === 404) {
					const ghReconciled = await this.reconcileGitHubReleaseWithoutManifest(
						activeBaseUrl,
						channel,
						platform,
						arch,
					);
					if (ghReconciled) {
						return ghReconciled;
					}
					return this.patchState({
						phase: "up-to-date",
						availableVersion: null,
						availableHash: null,
						statusMessage: `You are running the latest version (v${this.state.currentVersion}).`,
						errorMessage: null,
						lastCheckedAt: new Date().toISOString(),
					});
				}

				if (!res.ok) {
					throw new Error(`Update server returned HTTP ${res.status}`);
				}
				const manifest = (await res.json()) as OtaManifestJson;
				const remoteVersion = String(manifest.version || "").trim();
				const remoteHash = String(manifest.hash || "").trim();

				const isNewerVersion =
					remoteVersion !== "" &&
					compareSemver(remoteVersion, this.state.currentVersion) > 0;

				if (isNewerVersion) {
					const artifactFile =
						manifest.artifact?.file ||
						`${channel}-${platform}-${arch}-AnimeCinema.tar.zst`;
					this.remoteArtifactUrl = `${baseFolderUrl}/${artifactFile}`;

					this.patchState({
						phase: "available",
						availableVersion: remoteVersion || this.state.currentVersion,
						availableHash: remoteHash || null,
						releaseNotes:
							manifest.releaseNotes ||
							manifest.notes ||
							`New ${channel} release (v${remoteVersion}) is ready to download.`,
						publishedAt: manifest.publishedAt || null,
						downloadProgress: 0,
						bytesDownloaded: 0,
						totalBytes: manifest.artifact?.size || 0,
						statusMessage: `Version ${remoteVersion} is available!`,
						errorMessage: null,
						lastCheckedAt: new Date().toISOString(),
					});

					if (this.options.getAutoDownload()) {
						void this.downloadUpdate();
					}
					return this.getState();
				}

				return this.patchState({
					phase: "up-to-date",
					availableVersion: null,
					availableHash: null,
					statusMessage: `You are running the latest version (v${this.state.currentVersion}).`,
					errorMessage: null,
					lastCheckedAt: new Date().toISOString(),
				});
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				return this.patchState({
					phase: "error",
					errorMessage: `Update check failed: ${msg}`,
					statusMessage: `Could not reach update feed (${msg})`,
					lastCheckedAt: new Date().toISOString(),
				});
			}
		}

		// 2. If native Electrobun Updater has a configured baseUrl, delegate to it
		if (this.options.nativeUpdater && localMeta.baseUrl) {
			try {
				const info = await this.options.nativeUpdater.checkForUpdate();
				if (info.error) {
					return this.patchState({
						phase: "error",
						errorMessage: info.error,
						statusMessage: info.error,
						lastCheckedAt: new Date().toISOString(),
					});
				}
				if (info.updateAvailable) {
					this.patchState({
						phase: "available",
						usingNativeUpdater: true,
						availableVersion: info.version || this.state.currentVersion,
						availableHash: info.hash || null,
						statusMessage: `Version ${info.version} is available!`,
						lastCheckedAt: new Date().toISOString(),
					});
					if (this.options.getAutoDownload()) {
						void this.downloadUpdate();
					}
					return this.getState();
				}
				return this.patchState({
					phase: "up-to-date",
					statusMessage: `You are running the latest version (v${this.state.currentVersion}).`,
					lastCheckedAt: new Date().toISOString(),
				});
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				return this.patchState({
					phase: "error",
					errorMessage: msg,
					statusMessage: msg,
					lastCheckedAt: new Date().toISOString(),
				});
			}
		}

		// 3. No remote feed URL configured yet
		return this.patchState({
			phase: "up-to-date",
			statusMessage: options?.manual
				? `v${this.state.currentVersion} is up to date (set an OTA Release Feed URL in Settings or use Simulate OTA to test).`
				: `Running v${this.state.currentVersion}`,
			errorMessage: null,
			lastCheckedAt: new Date().toISOString(),
		});
	}

	private async reconcileGitHubReleaseWithoutManifest(
		feedBaseUrl: string,
		channel: string,
		platform: string,
		arch: string,
	): Promise<OtaUpdateState | null> {
		const ghMatch = feedBaseUrl.match(
			/github\.com\/([^/]+)\/([^/]+)\/releases/i,
		);
		if (!ghMatch) return null;

		const owner = ghMatch[1];
		const repo = ghMatch[2]?.replace(/\.git$/i, "");
		if (!owner || !repo) return null;

		try {
			const apiRes = await fetch(
				`https://api.github.com/repos/${owner}/${repo}/releases/latest`,
				{
					headers: {
						Accept: "application/vnd.github+json",
						"User-Agent": "AnimeCinema-Desktop-OTA",
					},
				},
			);

			if (apiRes.status === 404) {
				return this.patchState({
					phase: "up-to-date",
					availableVersion: null,
					availableHash: null,
					statusMessage: `You are running the latest version (v${this.state.currentVersion}).`,
					errorMessage: null,
					lastCheckedAt: new Date().toISOString(),
				});
			}
			if (!apiRes.ok) return null;

			const rel = (await apiRes.json()) as {
				tag_name?: string;
				name?: string;
				body?: string;
				published_at?: string;
				assets?: Array<{
					name?: string;
					size?: number;
					browser_download_url?: string;
				}>;
			};

			const remoteVer = String(rel.tag_name || "")
				.replace(/^v/i, "")
				.trim();

			if (!remoteVer || compareSemver(remoteVer, this.state.currentVersion) <= 0) {
				return this.patchState({
					phase: "up-to-date",
					availableVersion: null,
					availableHash: null,
					statusMessage: `You are running the latest version (v${this.state.currentVersion}).`,
					errorMessage: null,
					lastCheckedAt: new Date().toISOString(),
				});
			}

			// A newer GitHub Release exists! Check if it has a .tar.zst OTA bundle attached
			const expectedTar = `${channel}-${platform}-${arch}-AnimeCinema.tar.zst`;
			const tarAsset = (rel.assets || []).find(
				(a) =>
					a.name === expectedTar ||
					(a.name?.endsWith(".tar.zst") && a.name.includes(platform)),
			);

			if (tarAsset?.browser_download_url) {
				this.remoteArtifactUrl = tarAsset.browser_download_url;
				this.patchState({
					phase: "available",
					availableVersion: remoteVer,
					availableHash: null,
					releaseNotes:
						rel.body ||
						`New release v${remoteVer} is available on GitHub Releases.`,
					publishedAt: rel.published_at || null,
					downloadProgress: 0,
					bytesDownloaded: 0,
					totalBytes: tarAsset.size || 0,
					statusMessage: `Version ${remoteVer} is available!`,
					errorMessage: null,
					lastCheckedAt: new Date().toISOString(),
				});

				if (this.options.getAutoDownload()) {
					void this.downloadUpdate();
				}
				return this.getState();
			}

			// Newer release was published as a normal installer-only release (no OTA .tar.zst)
			return this.patchState({
				phase: "up-to-date",
				availableVersion: null,
				availableHash: null,
				statusMessage: `v${remoteVer} is available as a manual installer on GitHub Releases (current: v${this.state.currentVersion}).`,
				errorMessage: null,
				lastCheckedAt: new Date().toISOString(),
			});
		} catch {
			return null;
		}
	}

	async downloadUpdate(): Promise<OtaUpdateState> {
		if (this.state.phase === "downloading" || this.state.phase === "applying") {
			return this.getState();
		}
		if (this.state.phase !== "available" && this.state.phase !== "error") {
			return this.getState();
		}

		// Simulated Interactive Demo Flow (streams realistic progress in background while user navigates pages)
		if (this.isSimulatingDemo) {
			const total = this.state.totalBytes || 47_000_058;
			this.patchState({
				phase: "downloading",
				downloadProgress: 2,
				bytesDownloaded: Math.round(total * 0.02),
				totalBytes: total,
				statusMessage: `Downloading v${this.state.availableVersion} (2%)...`,
				errorMessage: null,
			});

			const steps = [12, 26, 41, 58, 73, 86, 94, 100];
			for (const pct of steps) {
				await new Promise((r) => setTimeout(r, 320));
				if (pct < 100) {
					this.patchState({
						phase: "downloading",
						downloadProgress: pct,
						bytesDownloaded: Math.round((pct / 100) * total),
						totalBytes: total,
						statusMessage:
							pct >= 90
								? `Verifying & staging v${this.state.availableVersion} (${pct}%)...`
								: `Downloading v${this.state.availableVersion} (${pct}%)...`,
					});
				}
			}

			return this.patchState({
				phase: "ready",
				downloadProgress: 100,
				bytesDownloaded: total,
				totalBytes: total,
				deferredToExit: this.options.getAutoApplyOnClose(),
				statusMessage: `v${this.state.availableVersion} is ready to install!`,
			});
		}

		// Native Electrobun Updater download
		if (this.state.usingNativeUpdater && this.options.nativeUpdater && !this.remoteArtifactUrl) {
			try {
				this.patchState({
					phase: "downloading",
					downloadProgress: 5,
					statusMessage: "Starting background update download...",
					errorMessage: null,
				});
				await this.options.nativeUpdater.downloadUpdate();
				return this.patchState({
					phase: "ready",
					downloadProgress: 100,
					deferredToExit: this.options.getAutoApplyOnClose(),
					statusMessage: `v${this.state.availableVersion} is ready to install!`,
				});
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				return this.patchState({
					phase: "error",
					errorMessage: msg,
					statusMessage: `Download failed: ${msg}`,
				});
			}
		}

		// Custom HTTP stream download of `.tar.zst` bundle into staging directory
		if (this.remoteArtifactUrl) {
			try {
				mkdirSync(this.options.stagingDir, { recursive: true });
				const bundleDest = join(
					this.options.stagingDir,
					`update-${this.state.availableVersion || "next"}.tar.zst`,
				);

				this.patchState({
					phase: "downloading",
					downloadProgress: 1,
					bytesDownloaded: 0,
					statusMessage: `Connecting to release server...`,
					errorMessage: null,
				});

				const res = await fetch(this.remoteArtifactUrl);
				if (!res.ok || !res.body) {
					throw new Error(`Download failed with HTTP ${res.status}`);
				}

				const contentLength = Number(res.headers.get("content-length") || 0);
				const totalBytes = contentLength > 0 ? contentLength : this.state.totalBytes;
				const chunks: Uint8Array[] = [];
				let received = 0;
				let lastEmitMs = 0;

				const reader = res.body.getReader();
				while (true) {
					const { done, value } = await reader.read();
					if (done) break;
					if (value) {
						chunks.push(value);
						received += value.byteLength;
						const now = Date.now();
						if (now - lastEmitMs >= 120) {
							lastEmitMs = now;
							const pct =
								totalBytes > 0
									? Math.min(95, Math.max(1, Math.round((received / totalBytes) * 95)))
									: Math.min(90, this.state.downloadProgress + 5);
							this.patchState({
								phase: "downloading",
								downloadProgress: pct,
								bytesDownloaded: received,
								totalBytes,
								statusMessage: `Downloading v${this.state.availableVersion} (${pct}%)...`,
							});
						}
					}
				}

				this.patchState({
					phase: "downloading",
					downloadProgress: 97,
					bytesDownloaded: received,
					totalBytes: totalBytes || received,
					statusMessage: "Unpacking & staging update in background...",
				});

				const fullBuffer = Buffer.concat(chunks);
				writeFileSync(bundleDest, fullBuffer);

				// Pre-extract the `.tar.zst` payload into `<stagingDir>/extracted` in the background
				// so applying on restart or close is instantaneous!
				const extractDir = join(this.options.stagingDir, "extracted");
				rmSync(extractDir, { recursive: true, force: true });
				mkdirSync(extractDir, { recursive: true });

				if (process.platform === "win32") {
					const untar = Bun.spawnSync(
						["tar.exe", "-xf", bundleDest, "-C", extractDir],
						{ stdout: "ignore", stderr: "pipe" },
					);
					if (untar.exitCode !== 0) {
						throw new Error(
							`Failed to unpack update archive: ${untar.stderr.toString().trim()}`,
						);
					}
				}

				this.downloadedBundlePath = extractDir;

				return this.patchState({
					phase: "ready",
					downloadProgress: 100,
					bytesDownloaded: received,
					totalBytes: totalBytes || received,
					deferredToExit: this.options.getAutoApplyOnClose(),
					statusMessage: `v${this.state.availableVersion} is unpacked and ready to apply!`,
				});
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				return this.patchState({
					phase: "error",
					errorMessage: msg,
					statusMessage: `Update download failed: ${msg}`,
				});
			}
		}

		return this.getState();
	}

	async applyUpdateNow(): Promise<{ ok: boolean; error?: string }> {
		if (this.state.phase !== "ready") {
			return { ok: false, error: "Update is not in the ready state." };
		}

		this.patchState({
			phase: "applying",
			statusMessage: `Applying v${this.state.availableVersion} and restarting AnimeCinema...`,
		});

		if (this.isSimulatingDemo) {
			await new Promise((r) => setTimeout(r, 900));
			const upgradedVersion = this.state.availableVersion || this.state.currentVersion;
			this.isSimulatingDemo = false;
			this.patchState({
				phase: "up-to-date",
				currentVersion: upgradedVersion,
				currentHash: this.state.availableHash || this.state.currentHash,
				availableVersion: null,
				availableHash: null,
				releaseNotes: null,
				downloadProgress: 0,
				statusMessage: `Successfully updated to v${upgradedVersion}!`,
				errorMessage: null,
			});
			return { ok: true };
		}

		if (this.state.usingNativeUpdater && this.options.nativeUpdater && !this.downloadedBundlePath) {
			try {
				await this.options.nativeUpdater.applyUpdate();
				return { ok: true };
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				this.patchState({
					phase: "error",
					errorMessage: msg,
					statusMessage: `Failed to apply update: ${msg}`,
				});
				return { ok: false, error: msg };
			}
		}

		// Custom staged swap for custom/portable installations
		const spawned = this.spawnStagedSwapOnExit(true);
		if (spawned) {
			setTimeout(() => {
				this.options.onQuitAndRestart?.();
			}, 250);
			return { ok: true };
		}

		return {
			ok: false,
			error: "Staged update folder was not found.",
		};
	}

	/**
	 * Called when the app is closing (`before-quit`).
	 * If an update is downloaded (`phase === "ready"`) and `deferredToExit` is true,
	 * spawns a detached background script that waits 2 seconds for AnimeCinema to close
	 * and swaps the staged files in-place without interrupting the user's session.
	 */
	applyStagedUpdateOnCloseIfReady(): boolean {
		if (this.state.phase !== "ready" || !this.state.deferredToExit) {
			return false;
		}
		if (this.isSimulatingDemo) {
			return false;
		}
		return this.spawnStagedSwapOnExit(false);
	}

	private spawnStagedSwapOnExit(relaunchAfter: boolean): boolean {
		if (!this.downloadedBundlePath || !existsSync(this.downloadedBundlePath)) {
			return false;
		}
		if (process.platform !== "win32") {
			return false;
		}

		const sourceAppDir = join(this.downloadedBundlePath, "AnimeCinema");
		const effectiveSource = existsSync(sourceAppDir)
			? sourceAppDir
			: this.downloadedBundlePath;
		const targetRoot = resolve(this.options.appRootDir);
		const exeToLaunch = existsSync(join(targetRoot, "bin", "AnimeCinema.exe"))
			? join(targetRoot, "bin", "AnimeCinema.exe")
			: join(targetRoot, "bin", "launcher.exe");

		const scriptPath = join(this.options.stagingDir, "apply-ota-update.cmd");
		const relaunchCmd = relaunchAfter
			? `start "" "${exeToLaunch}"`
			: "rem Deferred install on close complete";

		const cmdContent = [
			"@echo off",
			"ping 127.0.0.1 -n 3 > nul",
			`xcopy /E /Y /I /Q "${effectiveSource}\\*" "${targetRoot}\\" > nul 2>&1`,
			relaunchCmd,
		].join("\r\n");

		try {
			writeFileSync(scriptPath, cmdContent);
			Bun.spawn(["cmd.exe", "/C", scriptPath], {
				cwd: this.options.stagingDir,
				detached: true,
				stdout: "ignore",
				stderr: "ignore",
			});
			return true;
		} catch {
			return false;
		}
	}
}

