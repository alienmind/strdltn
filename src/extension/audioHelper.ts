// The audio helper: Koffi's Windows binary, which src/extension/windowsThreads.ts needs to set thread priorities.
// The extension does not ship it: the user downloads it on request, after the warning of download.ts, from the npm
// tarball of the version pnpm-lock.yaml pins, and it is kept in global storage. Offered on the Welcome tab, next to
// MIDI support, and by the command `strdltn.audioHelper.download`.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'fflate';
import * as vscode from 'vscode';
import { audioHelperKey, audioHelperStoreParts, audioHelperTarballUrl, audioHelperTarEntry } from '../shared/audioThread';
import { readTar } from '../shared/tar';
import type { HelperState } from '../shared/welcome';
import { askAndDownload } from './download';

/** Set by scripts/build.mjs from pnpm-lock.yaml: the version of Koffi's platform packages and their integrity. */
declare const __AUDIO_HELPER_VERSION__: string;
declare const __AUDIO_HELPER_INTEGRITY__: Record<string, string>;

export class AudioHelper implements vscode.Disposable {
	private readonly key = audioHelperKey(process.platform, process.arch);
	private readonly installed = new vscode.EventEmitter<void>();
	/** The binary was just installed: the next song that plays gets its threads raised, without a reload. */
	readonly onInstalled = this.installed.event;

	constructor(
		private readonly storage: string,
		private readonly output: vscode.OutputChannel,
	) {}

	/** Whether the helper can work here: Windows on x64 or arm64, not in a remote window. */
	get available(): boolean {
		return !!this.key && !vscode.env.remoteName;
	}

	private target(): string | undefined {
		return this.key ? join(this.storage, ...audioHelperStoreParts(__AUDIO_HELPER_VERSION__, this.key)) : undefined;
	}

	/** Whether the helper is installed, missing, or cannot work here. For the Welcome tab. */
	state(): HelperState {
		if (!this.available) return 'unavailable';
		return this.binary() ? 'installed' : 'missing';
	}

	/** The binary's path when the helper is installed on this machine. */
	binary(): string | undefined {
		if (!this.available) return undefined;
		const file = this.target();
		return file && existsSync(file) ? file : undefined;
	}

	/** Asks, downloads, checks and keeps the binary. True when the helper is there after it. */
	async install(): Promise<boolean> {
		const file = this.target();
		if (!this.available || !file || !this.key) {
			void vscode.window.showInformationMessage('strdltn: the audio helper is for desktop VS Code on Windows. Other systems do not let an extension raise the audio thread.');
			return false;
		}
		if (existsSync(file)) {
			void vscode.window.showInformationMessage('strdltn: the audio helper is already installed.');
			return true;
		}
		const offer = {
			what: `the audio helper (Koffi ${__AUDIO_HELPER_VERSION__} for ${this.key})`,
			origin: 'Niels Martignene, MIT license. It lets strdltn give a playing song the audio priority a browser tab has',
			url: audioHelperTarballUrl(__AUDIO_HELPER_VERSION__, this.key),
			storeDir: dirname(file),
			integrity: __AUDIO_HELPER_INTEGRITY__[this.key],
		};
		const tarball = await askAndDownload(offer, this.output);
		if (!tarball) return false;
		try {
			const binary = readTar(gunzipSync(tarball)).get(audioHelperTarEntry(this.key));
			if (!binary?.length) throw new Error(`${audioHelperTarEntry(this.key)} is not in the package`);
			mkdirSync(dirname(file), { recursive: true });
			writeFileSync(file, binary);
		} catch (error) {
			this.output.appendLine(`[audio helper] install failed: ${(error as Error).message}`);
			void vscode.window.showErrorMessage(`strdltn: the audio helper was not installed: ${(error as Error).message}`);
			return false;
		}
		this.output.appendLine(`[audio helper] installed ${file}`);
		this.installed.fire();
		void vscode.window.showInformationMessage('strdltn: the audio helper is installed. It works from the next Play.');
		return true;
	}

	/**
	 * For the integration test only: the binary from the repo's own node_modules, which a packaged extension does not
	 * have. True when the helper is there after it.
	 */
	installForTest(repo: string): boolean {
		const file = this.target();
		if (!file || !this.key || !this.available) return false;
		const source = join(repo, 'node_modules', '@koromix', `koffi-${this.key}`, this.key.replace('-', '_'), 'koffi.node');
		if (!existsSync(file)) {
			if (!existsSync(source)) return false;
			mkdirSync(dirname(file), { recursive: true });
			copyFileSync(source, file);
			this.installed.fire();
		}
		return true;
	}

	commands(): vscode.Disposable[] {
		return [vscode.commands.registerCommand('strdltn.audioHelper.download', () => this.install())];
	}

	dispose(): void {
		this.installed.dispose();
	}
}
