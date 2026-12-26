// Native desktop FM-1 emulation via Joakim Eriksson's `fm1-live` (MIT, native JIT at 240 MHz).
// Lets SHRUB (.fwsc) and any other real FM-1 firmware run smoothly in real time without WebAssembly dropouts.
// The binary is not shipped: the user downloads it on request (ensureBinary).
// @credits Joakim Eriksson
import { spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, unzipSync } from 'fflate';
import * as vscode from 'vscode';
import { SHRUB_FWSC_URL } from '../shared/firmware';
import { findZipBinaryEntry, FM1_NATIVE_VERSION, isShrubFileName, nativeFm1Args, type NativeFm1Target, nativeTargetFor } from '../shared/nativeFm1';
import { readTar } from '../shared/tar';
import { askAndDownload } from './download';
import type { FirmwareLibrary } from './firmware';
import type { FirmwareMarket } from './market';

const SHRUB_PATH_KEY = 'strdltn.shrub.fwscPath';

export class NativeFm1Host implements vscode.Disposable {
	private readonly running = new Map<string, ChildProcess>();
	private readonly changed = new vscode.EventEmitter<string[]>();
	readonly onDidChange = this.changed.event;

	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly library: FirmwareLibrary,
		private readonly market: FirmwareMarket,
		private readonly output: vscode.OutputChannel,
	) {}

	/** Ids of firmwares currently running in native `fm1-live`. */
	runningIds(): string[] {
		return [...this.running.keys()];
	}

	/** Starts native `fm1-live` for `id` (or stops it if already running). */
	async toggle(id: string): Promise<'started' | 'stopped' | 'cancelled'> {
		if (this.running.has(id)) {
			this.stop(id);
			return 'stopped';
		}
		return this.start(id);
	}

	/** Launches `fm1-live` natively with JIT for SHRUB or any `.fwsc` firmware. */
	async start(id: string): Promise<'started' | 'cancelled'> {
		if (vscode.env.remoteName) {
			void vscode.window.showWarningMessage('strdltn: native fm1-live emulation runs on desktop VS Code only.');
			return 'cancelled';
		}
		if (this.running.has(id)) return 'started';

		const fwscPath = await this.resolveFwsc(id);
		if (!fwscPath) return 'cancelled';

		const binary = await this.ensureBinary();
		if (!binary) return 'cancelled';

		const flashDir = join(this.context.globalStorageUri.fsPath, 'firmware', 'flash');
		mkdirSync(flashDir, { recursive: true });
		const safeId = id.replace(/[^a-z0-9._-]/gi, '_');
		const flashPath = join(flashDir, `${safeId}.bin`);
		const target = nativeTargetFor(process.platform, process.arch);
		const args = nativeFm1Args(fwscPath, { flashPath, usb: target?.usbMidi ?? process.platform !== 'win32' });

		this.output.appendLine(`[fm1-native] launching ${binary} ${args.join(' ')}`);
		const child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'] });
		this.running.set(id, child);
		this.changed.fire(this.runningIds());

		child.stdout?.on('data', (chunk: Buffer) => {
			for (const line of chunk.toString('utf8').split(/\r?\n/)) {
				if (line.trim()) this.output.appendLine(`[fm1-native:${id}] ${line}`);
			}
		});
		child.stderr?.on('data', (chunk: Buffer) => {
			for (const line of chunk.toString('utf8').split(/\r?\n/)) {
				if (line.trim()) this.output.appendLine(`[fm1-native:${id}] ${line}`);
			}
		});
		child.on('error', (error) => {
			this.output.appendLine(`[fm1-native:${id}] error: ${error.message}`);
			this.running.delete(id);
			this.changed.fire(this.runningIds());
			void vscode.window.showErrorMessage(`strdltn: could not start native fm1-live for ${id}: ${error.message}`);
		});
		child.on('exit', (code, signal) => {
			this.output.appendLine(`[fm1-native:${id}] exited (code=${code ?? 'none'}, signal=${signal ?? 'none'})`);
			this.running.delete(id);
			this.changed.fire(this.runningIds());
		});

		const midiHint =
			process.platform === 'win32'
				? 'Listen via Windows MIDI inputs (e.g. loopMIDI or a MIDI controller).'
				: 'Virtual USB-MIDI port enabled (--usb): target it with .midi(...) in Strudel.';
		void vscode.window.showInformationMessage(`strdltn: ${id} running natively in fm1-live (240 MHz JIT). ${midiHint}`, 'Stop').then((choice) => {
			if (choice === 'Stop') this.stop(id);
		});
		return 'started';
	}

	stop(id: string): void {
		const child = this.running.get(id);
		if (!child) return;
		this.running.delete(id);
		try {
			child.kill();
		} catch {
			// Already exited.
		}
		this.changed.fire(this.runningIds());
	}

	stopAll(): void {
		for (const id of [...this.running.keys()]) this.stop(id);
	}

	/** Finds or downloads the `.fwsc` package to run natively (falls back to a file picker offline). */
	private async resolveFwsc(id: string): Promise<string | undefined> {
		if (id === 'shrub' || id === 'shrub-midi') {
			const installed = this.library.all().find((fw) => fw.runtime === 'fwsc' && (fw.id.includes('shrub') || isShrubFileName(fw.path)));
			if (installed) {
				const uri = this.library.file(installed.id);
				if (uri && existsSync(uri.fsPath)) return uri.fsPath;
			}
			const configured = vscode.workspace.getConfiguration('strdltn').get<string>('shrub.fwscPath', '').trim();
			if (configured && existsSync(configured)) return configured;
			const remembered = this.context.globalState.get<string>(SHRUB_PATH_KEY);
			if (remembered && existsSync(remembered)) return remembered;
			// Download SHRUB.fwsc directly from shrub.audio (into firmware/ if a workspace is open, else global cache).
			try {
				if (vscode.workspace.workspaceFolders?.length) {
					await this.market.install('shrub');
					const after = this.library.file('shrub');
					if (after && existsSync(after.fsPath)) return after.fsPath;
				}
				const cached = await vscode.window.withProgress(
					{ location: vscode.ProgressLocation.Notification, title: 'Downloading SHRUB.fwsc from shrub.audio...' },
					() => this.market.previews.hubFile(SHRUB_FWSC_URL),
				);
				if (existsSync(cached.fsPath)) return cached.fsPath;
			} catch (error) {
				this.output.appendLine(`[fm1-native] direct SHRUB.fwsc download failed (${(error as Error).message}); falling back to file picker`);
			}
			const picked = await vscode.window.showOpenDialog({
				canSelectMany: false,
				openLabel: 'Run SHRUB .fwsc natively',
				title: 'Select your SHRUB .fwsc firmware file (e.g. SHRUB.fwsc)',
				filters: { 'FM-1 Firmware (.fwsc)': ['fwsc'] },
			});
			const chosen = picked?.[0]?.fsPath;
			if (!chosen) return undefined;
			await this.context.globalState.update(SHRUB_PATH_KEY, chosen);
			return chosen;
		}
		const source = await this.market.screenSource(id);
		if (source?.file && source.file.fsPath.toLowerCase().endsWith('.fwsc')) return source.file.fsPath;
		void vscode.window.showWarningMessage(`strdltn: ${id} does not have a .fwsc firmware package for native fm1-live.`);
		return undefined;
	}

	/**
	 * Resolves `fm1-live`: the custom setting, or the copy downloaded earlier into global storage, or a download
	 * from the official fm1-emu GitHub release after the warning of download.ts. The extension ships no binary.
	 */
	private async ensureBinary(): Promise<string | undefined> {
		const custom = vscode.workspace.getConfiguration('strdltn').get<string>('fm1.nativeBinary', '').trim();
		if (custom) {
			if (existsSync(custom)) return custom;
			void vscode.window.showErrorMessage(`strdltn: configured strdltn.fm1.nativeBinary was not found: ${custom}`);
			return undefined;
		}

		const target = nativeTargetFor(process.platform, process.arch);
		if (!target) {
			void vscode.window.showErrorMessage(
				`strdltn: no prebuilt fm1-live binary for ${process.platform}-${process.arch}. Build fm1-live from github.com/joakimeriksson/fm1-emu and set strdltn.fm1.nativeBinary.`,
			);
			return undefined;
		}

		const cacheDir = join(this.context.globalStorageUri.fsPath, 'firmware', 'native', `v${FM1_NATIVE_VERSION}`, target.key);
		const cached = join(cacheDir, target.binary);
		if (existsSync(cached)) return cached;

		const offer = { what: `the native FM-1 emulator (fm1-live ${FM1_NATIVE_VERSION})`, origin: 'Joakim Eriksson (fm1-emu), MIT license', url: target.url, storeDir: cacheDir, integrity: target.integrity };
		const bytes = await askAndDownload(offer, this.output);
		if (!bytes) return undefined;
		try {
			mkdirSync(cacheDir, { recursive: true });
			extractBinary(target, bytes, cached);
		} catch (error) {
			this.output.appendLine(`[fm1-native] extracting ${target.asset} failed: ${(error as Error).message}`);
			void vscode.window.showErrorMessage(`strdltn: fm1-live was not installed: ${(error as Error).message}`);
			return undefined;
		}
		this.output.appendLine(`[fm1-native] downloaded ${target.asset} -> ${cached}`);
		return cached;
	}

	dispose(): void {
		this.stopAll();
		this.changed.dispose();
	}
}

/** Writes the binary of a downloaded fm1-emu release archive (a zip, or a gzipped tar) to `cached`. */
function extractBinary(target: NativeFm1Target, bytes: Uint8Array, cached: string): void {
	const entries = target.archive === 'zip' ? unzipSync(bytes) : Object.fromEntries(readTar(gunzipSync(bytes)));
	const match = findZipBinaryEntry(entries, target.binary);
	if (!match) throw new Error(`${target.binary} not found inside ${target.asset}`);
	writeFileSync(cached, match[1]);
	if (process.platform !== 'win32') chmodSync(cached, 0o755);
}
