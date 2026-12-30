import { type Choice, desk, type Disposable, type Log, notices, settings } from '#host';
import * as vscode from 'vscode';
import { availableFirmware, firmwareThumbnailUrl, HARDWARE_FM1_PROFILES, type HubFirmware } from '../shared/firmware';
import type { ScreenFirmware } from '../shared/screen';
import type { BrowserView } from './browser';
import type { FirmwareLibrary } from './firmware';
import { HubCatalog } from './hub';
import { FirmwarePreviews, type PreviewJob, previewKey } from './previews';

/**
 * The marketplace of FM-1 Synths: the firmwares installed in the project (FirmwareLibrary), the hub's list (HubCatalog),
 * the picture of each one (FirmwarePreviews), and installing one. Keeps the Library's items current when any of them
 * changes. See "FM-1 Synths" in doc/ARCHITECTURE.md.
 */
export class FirmwareMarket implements Disposable {
	readonly hub: HubCatalog;
	readonly previews: FirmwarePreviews;
	private readonly disposables: Disposable[] = [];
	private wanted = false;
	/** Installs done in this session, for the integration test. */
	readonly installed: string[] = [];

	constructor(
		context: vscode.ExtensionContext,
		private readonly library: FirmwareLibrary,
		private readonly browser: BrowserView,
		private readonly output: Log,
	) {
		// Says who reads, as the hub asks of apps. No user data in it.
		const agent = `strdltn/${context.extension.packageJSON.version} (VS Code extension; +https://github.com/alienmind/strdltn)`;
		this.hub = new HubCatalog(context, output, agent);
		this.previews = new FirmwarePreviews(context, output, agent);
		this.disposables.push(
			this.hub,
			this.previews,
			library.onDidChange(() => this.changed()),
			this.hub.onDidChange(() => this.changed()),
			this.previews.onDidChange(() => this.push()),
		);
	}

	/**
	 * FM-1 Synths came into sight: read the hub's list (at most once a day) and make the pictures that are missing.
	 * Not before: the pictures of the hub's firmwares mean downloading each one, about 1 MB each.
	 */
	want(): void {
		if (this.wanted) return;
		this.wanted = true;
		void this.hub.load();
		void this.requestPictures();
	}

	/**
	 * Empties the global firmware cache (FirmwarePreviews.clear) and, while FM-1 Synths was seen, asks for the pictures
	 * again. `after` is read before that: the new pictures are not what the clear left.
	 */
	async clearCache(): Promise<{ kept: string[]; after: { files: number; bytes: number } }> {
		const { kept } = await this.previews.clear();
		const after = await this.previews.usage();
		this.push();
		if (this.wanted) void this.requestPictures();
		return { kept, after };
	}

	private changed(): void {
		this.push();
		if (this.wanted) void this.requestPictures();
	}

	private push(): void {
		this.browser.setFirmware(this.library.all(), this.hub.all(), this.previews.all());
	}

	private async requestPictures(): Promise<void> {
		const jobs: PreviewJob[] = [];
		const hubImage = new Map(this.hub.all().flatMap((fw) => (fw.imageUrl ? [[fw.id, fw.imageUrl] as const] : [])));
		for (const fw of this.library.all()) {
			const imageUrl = hubImage.get(fw.id) ?? firmwareThumbnailUrl(fw.id, fw.runtime);
			if (fw.runtime === 'fwsc') {
				if (imageUrl) jobs.push({ itemId: `firmware:${fw.id}`, key: previewKey(`thumb:${imageUrl}`), imageUrl });
				continue;
			}
			const stamp = await this.library.stamp(fw.id);
			const file = this.library.file(fw.id);
			if (!stamp || !file) continue;
			jobs.push({
				itemId: `firmware:${fw.id}`,
				key: imageUrl ? previewKey(`thumb:${imageUrl}`) : previewKey(stamp),
				imageUrl,
				bytes: () => Promise.resolve(vscode.workspace.fs.readFile(file)),
			});
		}
		for (const profile of HARDWARE_FM1_PROFILES) {
			const imageUrl = firmwareThumbnailUrl(profile.id, 'hardware');
			if (imageUrl) jobs.push({ itemId: `firmware:${profile.id}`, key: previewKey(`thumb:${imageUrl}`), imageUrl });
		}
		for (const fw of this.available()) {
			const imageUrl = fw.imageUrl ?? firmwareThumbnailUrl(fw.id, fw.runtime);
			if (fw.runtime === 'fwsc') {
				if (imageUrl) jobs.push({ itemId: `firmware:${fw.id}`, key: previewKey(`thumb:${imageUrl}`), imageUrl });
				continue;
			}
			jobs.push({
				itemId: `firmware:${fw.id}`,
				key: imageUrl ? previewKey(`thumb:${imageUrl}`) : previewKey(fw.url),
				imageUrl,
				bytes: async () => vscode.workspace.fs.readFile(await this.previews.hubFile(fw.url)),
			});
		}
		await this.previews.want(jobs);
	}

	/** The ids under Available, in the order the Library shows them. */
	availableIds(): string[] {
		return this.available()
			.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }))
			.map((fw) => fw.id);
	}

	private available(): HubFirmware[] {
		return availableFirmware(this.hub.all(), this.library.all());
	}

	/** Installs a firmware of a repository into the project's firmware folder, or opens its external website (e.g. SHRUB). */
	async install(id: string): Promise<void> {
		const fw = this.available().find((f) => f.id === id);
		if (!fw) return;
		if (fw.externalUrl) {
			await desk.browse(fw.externalUrl);
			void notices.tell(`Opened ${fw.name} (${fw.repo ?? fw.externalUrl}). Download the .fwsc file and drop it in firmware/, or click Run Native.`);
			return;
		}
		try {
			const bytes = await notices.during({ title: `Installing ${fw.name}...` }, async () => vscode.workspace.fs.readFile(await this.previews.hubFile(fw.url)));
			const folder = await this.library.install(fw, bytes);
			this.installed.push(fw.id);
			const where = vscode.workspace.asRelativePath(folder);
			const playAs = fw.runtime === 'fwsc' ? `fm1:${fw.id}` : `vibefm1:${fw.id}`;
			this.output.line(`[firmware] ${fw.name} installed into ${where}`);
			void notices.tell(`${fw.name} is installed in ${where}. Songs play it as ${playAs}.`);
		} catch (error) {
			void notices.fail(`${fw.name} could not be installed: ${(error as Error).message}`);
		}
	}

	/** Batch-downloads and installs multiple Available firmwares (or all Available when `ids` is omitted). */
	async installAll(ids?: string[]): Promise<void> {
		if (!vscode.workspace.workspaceFolders?.length) {
			void notices.warn('strdltn: open a workspace folder first to install firmwares into firmware/.');
			return;
		}
		await this.hub.load();
		const allow = ids ? new Set(ids.map((id) => id.replace(/^firmware:/, ''))) : undefined;
		const list = this.available().filter((fw) => !fw.externalUrl && (!allow || allow.has(fw.id)));
		if (!list.length) {
			void notices.tell('strdltn: all matching FM-1 firmwares are already installed.');
			return;
		}
		if (list.length > 5 && !(await confirmInstallAll(list.length))) return;
		const CONCURRENCY = 4;
		let done = 0;
		let ok = 0;
		let failed = 0;
		let cancelled = false;
		await notices.during({ title: `Installing ${list.length} FM-1 firmwares`, cancellable: true }, async (task) => {
			let cursor = 0;
			const worker = async () => {
				while (cursor < list.length) {
					if (task.cancelled) {
						cancelled = true;
						return;
					}
					const fw = list[cursor++];
					if (!fw) return;
					task.report(`(${done + 1}/${list.length}) ${fw.name}`);
					try {
						const bytes = await vscode.workspace.fs.readFile(await this.previews.hubFile(fw.url));
						await this.library.install(fw, bytes, false);
						this.installed.push(fw.id);
						ok++;
					} catch (error) {
						failed++;
						this.output.line(`[firmware] batch install failed for ${fw.name}: ${(error as Error).message}`);
					}
					done++;
					task.report(undefined, (1 / list.length) * 100);
				}
			};
			await Promise.all(Array.from({ length: Math.min(CONCURRENCY, list.length) }, () => worker()));
		});
		await this.library.refresh();
		const parts = [`Installed ${ok} FM-1 firmware${ok === 1 ? '' : 's'}`];
		if (failed) parts.push(`${failed} failed (see Output > strdltn)`);
		if (cancelled) parts.push('cancelled early');
		this.output.line(`[firmware] batch: ${parts.join(', ')}`);
		void notices.tell(`strdltn: ${parts.join(', ')}.`);
	}

	/** What the screen popup runs: an installed firmware from the project, an Available one from its downloaded copy. */
	async screenSource(id: string): Promise<{ firmware: Omit<ScreenFirmware, 'url'>; file: vscode.Uri } | undefined> {
		const own = this.library.all().find((f) => f.id === id);
		const file = this.library.file(id);
		if (own && file) return { firmware: own, file };
		const hub = this.available().find((f) => f.id === id);
		if (!hub || hub.externalUrl) return undefined;
		return { firmware: { ...hub, available: true }, file: await this.previews.hubFile(hub.url) };
	}

	/** Cached `fm1_web.wasm` for emulating `.fwsc` firmwares inside VS Code. */
	emuWasmFile(): Promise<vscode.Uri> {
		return this.previews.emuWasmFile();
	}

	/** Opens the companion web editor URL for any firmware that declares one (e.g. SHRUB's shrub.audio/editor/). */
	openEditor(id: string): void {
		const url =
			HARDWARE_FM1_PROFILES.find((p) => p.id === id)?.editor ??
			this.library.all().find((f) => f.id === id)?.editor ??
			this.available().find((f) => f.id === id)?.editor;
		if (url) void desk.browse(url);
	}

	/** Interactive repository manager: inspect built-in repos (Firmware Hub, shrub.audio) and add/remove custom URLs. */
	async manageRepos(): Promise<void> {
		const custom = settings.get<(string | { name?: string; url: string })[]>('strdltn.firmware.repositories', []);
		const items: (Choice & { action: 'add' | 'open' | 'remove'; url?: string; index?: number })[] = [
			{ label: '$(add) Add firmware repository URL...', description: 'JSON catalog, direct .wasm/.fwsc URL, or external synth page', action: 'add' },
			...this.hub.repos().map((r) => ({
				label: `$(globe) ${r.name}`,
				description: r.id.startsWith('custom-') ? 'Custom repository (click to remove)' : 'Built-in repository (click to open)',
				detail: r.url,
				action: (r.id.startsWith('custom-') ? 'remove' : 'open') as 'open' | 'remove',
				url: r.homepage ?? r.url,
			})),
		];
		const picked = await notices.pick(items, { title: 'FM-1 Firmware Repositories', hint: 'Built-in repositories (The Firmware Hub, shrub.audio) and custom URLs' });
		if (!picked) return;
		if (picked.action === 'open' && picked.url) {
			await desk.browse(picked.url);
			return;
		}
		if (picked.action === 'add') {
			const url = await notices.line({ title: 'Add Firmware Repository URL', prompt: 'Enter a catalog JSON URL (index.json / catalog.json), a direct .wasm/.fwsc URL, or an external synth page (https://...)', hint: 'https://example.com/catalog.json', problem: (v) => (/^https?:\/\/\S+$/i.test(v.trim()) ? undefined : 'Must start with http:// or https://') });
			if (!url) return;
			const name = await notices.line({ title: 'Repository Name (optional)', prompt: 'Leave blank to use the hostname', hint: 'My FM-1 Repo' });
			const entry = name?.trim() ? { name: name.trim(), url: url.trim() } : url.trim();
			await settings.set('strdltn.firmware.repositories', [...custom, entry]);
			await this.hub.reload();
			void notices.tell(`strdltn: added firmware repository ${name?.trim() || url.trim()}.`);
			return;
		}
		if (picked.action === 'remove' && picked.detail) {
			const next = custom.filter((entry) => (typeof entry === 'string' ? entry.trim() : entry.url.trim()) !== picked.detail);
			await settings.set('strdltn.firmware.repositories', next);
			await this.hub.reload();
			void notices.tell(`strdltn: removed firmware repository ${picked.detail}.`);
		}
	}

	dispose(): void {
		this.disposables.forEach((d) => d.dispose());
	}
}

/** More than a handful of downloads: the user says yes first. */
async function confirmInstallAll(count: number): Promise<boolean> {
	const choice = await notices.confirm({ text: `Download and install ${count} FM-1 firmwares into firmware/?`, detail: 'Each firmware is saved into firmware/<id>/. You can cancel at any time.' }, `Install ${count} firmwares`);
	return !!choice;
}
