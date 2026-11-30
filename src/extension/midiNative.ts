// MIDI support is the native binary of @julusian/midi, which the extension does not ship. The user downloads it
// on request, after the warning of download.ts, from the npm tarball of the version bundled in the workers, and
// it is kept in global storage. The workers load it from the path in MIDI_BINARY_ENV (src/extension/midiLoader.ts).
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'fflate';
import * as vscode from 'vscode';
import { MIDI_BINARY, midiPrebuildKey, midiStoreParts, midiTarballUrl, midiTarEntry, songUsesMidi } from '../shared/midiNative';
import { readTar } from '../shared/tar';
import { askAndDownload } from './download';
import { MidiBridge } from './midi';

/** Set by scripts/build.mjs from node_modules/@julusian/midi/package.json and pnpm-lock.yaml. */
declare const __MIDI_VERSION__: string;
declare const __MIDI_INTEGRITY__: string;

const DOWNLOAD = 'Download MIDI support...';

function isMusl(): boolean {
	if (process.platform !== 'linux') return false;
	const report = process.report?.getReport() as unknown as { header?: { glibcVersionRuntime?: string } } | undefined;
	return !report?.header?.glibcVersionRuntime;
}

export class MidiNative implements vscode.Disposable {
	private readonly key = midiPrebuildKey(process.platform, process.arch, isMusl());
	/** The song-triggered offer is shown once per window; a click on a MIDI control offers it every time. */
	private offered = false;
	private readonly installed = new vscode.EventEmitter<void>();
	/** The binary was just installed: MIDI starts without a reload. */
	readonly onInstalled = this.installed.event;

	constructor(
		private readonly storage: string,
		private readonly output: vscode.OutputChannel,
	) {}

	private target(): string | undefined {
		return this.key ? join(this.storage, ...midiStoreParts(__MIDI_VERSION__, this.key)) : undefined;
	}

	/** The binary's path when MIDI support is installed on this machine. Never in a remote window. */
	binary(): string | undefined {
		if (vscode.env.remoteName) return undefined;
		const file = this.target();
		return file && existsSync(file) ? file : undefined;
	}

	/** Says that MIDI support is missing and offers the download. Silent in a remote window or when installed. */
	offer(always: boolean): void {
		if (vscode.env.remoteName || this.binary() || (this.offered && !always)) return;
		this.offered = true;
		const text = 'strdltn: MIDI support is not installed. It is a native module that is downloaded only when you ask for it.';
		void vscode.window.showInformationMessage(text, DOWNLOAD).then((choice) => {
			if (choice === DOWNLOAD) void this.install();
		});
	}

	/** The download command: asks, downloads, checks and keeps the binary. True when MIDI support is there after it. */
	async install(): Promise<boolean> {
		if (vscode.env.remoteName) {
			void vscode.window.showWarningMessage('strdltn: hardware MIDI needs desktop VS Code. In a remote window the extension runs on another machine.');
			return false;
		}
		const file = this.target();
		if (!file || !this.key) {
			void vscode.window.showErrorMessage(`strdltn: @julusian/midi has no prebuilt binary for ${process.platform}-${process.arch}, so MIDI is not available here.`);
			return false;
		}
		if (existsSync(file)) {
			void vscode.window.showInformationMessage('strdltn: MIDI support is already installed.');
			return true;
		}
		const url = midiTarballUrl(__MIDI_VERSION__);
		const offer = { what: `MIDI support (@julusian/midi ${__MIDI_VERSION__})`, origin: 'Julian Waller and contributors, MIT license', url, storeDir: dirname(file), integrity: __MIDI_INTEGRITY__ };
		const tarball = await askAndDownload(offer, this.output);
		if (!tarball) return false;
		try {
			const binary = readTar(gunzipSync(tarball)).get(midiTarEntry(this.key));
			if (!binary?.length) throw new Error(`${midiTarEntry(this.key)} is not in the package`);
			mkdirSync(dirname(file), { recursive: true });
			writeFileSync(file, binary);
		} catch (error) {
			this.output.appendLine(`[midi] install failed: ${(error as Error).message}`);
			void vscode.window.showErrorMessage(`strdltn: MIDI support was not installed: ${(error as Error).message}`);
			return false;
		}
		this.output.appendLine(`[midi] installed ${file}`);
		this.installed.fire();
		void vscode.window.showInformationMessage('strdltn: MIDI support is installed.');
		return true;
	}

	/**
	 * For the integration test only: the binary from the repo's own node_modules, which a packaged extension does
	 * not have (.vscodeignore leaves node_modules out). True when MIDI support is there after it.
	 */
	installForTest(repo: string): boolean {
		const file = this.target();
		if (!file || !this.key || vscode.env.remoteName) return false;
		const source = join(repo, 'node_modules', '@julusian', 'midi', 'prebuilds', `midi-${this.key}`, MIDI_BINARY);
		if (!existsSync(file)) {
			if (!existsSync(source)) return false;
			mkdirSync(dirname(file), { recursive: true });
			copyFileSync(source, file);
			this.installed.fire();
		}
		return true;
	}

	/** A song that uses MIDI hardware was opened: offer the download once, when it is missing. */
	songOpened(document: vscode.TextDocument): void {
		if (document.languageId === 'strudel' && !this.offered && songUsesMidi(document.getText())) this.offer(false);
	}

	dispose(): void {
		this.installed.dispose();
	}
}

/** The MIDI bridge, with the download command and the offer when a song that uses MIDI is opened. */
export function createMidi(context: vscode.ExtensionContext, output: vscode.OutputChannel): MidiBridge {
	const native = new MidiNative(context.globalStorageUri.fsPath, output);
	context.subscriptions.push(
		native,
		vscode.commands.registerCommand('strdltn.midi.download', () => native.install()),
		vscode.workspace.onDidOpenTextDocument((document) => native.songOpened(document)),
	);
	for (const document of vscode.workspace.textDocuments) native.songOpened(document);
	return new MidiBridge(context.asAbsolutePath('dist'), output, native);
}
