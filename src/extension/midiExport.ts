// Render to .mid (strdltn.renderMidi): asks the song's engine for the haps of its parts over [0, cycles), turns them
// into a format 1 Standard MIDI File (src/shared/midiRender.ts, src/shared/smf.ts) and writes it next to the song as
// `<song>.mid`, or `<song>.<part>.mid` for one part. See "MIDI files" in doc/ARCHITECTURE.md.
import * as vscode from 'vscode';
import { songBars, songSections } from '../shared/arrangement';
import { parseArrangement } from '../shared/controls';
import { audibleParts, midiFileName, partName, renderMidiFile } from '../shared/midiRender';
import type { FromWebview } from '../shared/protocol';
import { lf } from '../shared/sync';
import type { Session } from './session';

type Answer = Extract<FromWebview, { type: 'midiHaps' }>;

export interface MidiRenderOptions {
	/** One part, by its engine label (`$bass`, `$#0`); the whole song when undefined. */
	part?: string;
	/** Cycles from the start; asked with a quick pick when undefined. */
	cycles?: number;
	/** Replace a file that is there without asking. For the test API. */
	overwrite?: boolean;
	/** No message at the end. For the test API. */
	quiet?: boolean;
}

export interface MidiRenderResult {
	file?: string;
	cycles?: number;
	bpm?: number;
	tracks?: { name: string; notes: number }[];
	skipped?: number;
	bytes?: number;
	error?: string;
	cancelled?: boolean;
}

/** The default length without a song length: 8 bars. */
const DEFAULT_CYCLES = 8;

/** The song's length in cycles: `// @length` or the sum of its `arrange()` sections. Undefined for a song without either. */
export function songLength(text: string): number | undefined {
	const arrangement = parseArrangement(text);
	if (arrangement.lengthCycles) return arrangement.lengthCycles;
	const sections = songSections(arrangement.sections);
	return sections.length ? songBars(sections) : undefined;
}

export class MidiExport {
	private readonly answers = new Map<number, (answer: Answer) => void>();
	private id = 0;

	constructor(
		private readonly output: vscode.OutputChannel,
		/** The engine of a song, opened if no tab has it yet; undefined when none gets ready. */
		private readonly session: (document: vscode.TextDocument) => Promise<Session | undefined>,
	) {}

	/** An engine answered `midiQuery`. */
	answer(answer: Answer): void {
		this.answers.get(answer.id)?.(answer);
	}

	/** The quick pick of the length: 4, 8, 16, 32 bars and the song's length, the song's length first when it has one. */
	async askCycles(text: string): Promise<number | undefined> {
		const length = songLength(text);
		const order = length ? [length, ...[4, 8, 16, 32].filter((n) => n !== length)] : [DEFAULT_CYCLES, 4, 16, 32];
		const items = order.map((cycles, i) => ({ label: `${cycles} bars`, description: i === 0 ? (length ? 'the song length' : 'default') : undefined, cycles }));
		const pick = await vscode.window.showQuickPick(items, { title: 'strdltn: Render to .mid', placeHolder: 'How many bars from the start (one bar is one cycle)' });
		return pick?.cycles;
	}

	async render(document: vscode.TextDocument, options: MidiRenderOptions = {}): Promise<MidiRenderResult> {
		const text = lf(document.getText());
		const cycles = options.cycles ?? (await this.askCycles(text));
		if (!cycles) return { cancelled: true };
		const session = await this.session(document);
		if (!session) return this.fail(options, 'the song has no engine: open it in the Strudel editor first');
		const answer = await this.query(session, options.part ? [options.part] : undefined, cycles);
		if (!answer) return this.fail(options, 'the engine did not answer');
		if (answer.error || !answer.parts) return this.fail(options, answer.error ?? 'the engine has no parts');
		let parts = answer.parts;
		if (!options.part) {
			const keep = new Set(audibleParts(parts.map((p) => p.chain)));
			parts = parts.filter((p) => keep.has(p.chain));
		}
		if (!parts.length) return this.fail(options, options.part ? `the engine has no part ${options.part}: play the song once` : 'no part plays');
		const songName = document.uri.path.split('/').pop() ?? 'song.strudel';
		const file = renderMidiFile(songName.replace(/\.strudel$/i, ''), answer.cps, cycles, parts.map((p) => ({ label: p.chain, haps: p.haps })));
		const target = document.uri.with({ path: midiFileName(document.uri.path, options.part ? partName(options.part) : undefined) });
		if (!options.overwrite && (await exists(target))) {
			const choice = await vscode.window.showWarningMessage(`${target.path.split('/').pop()} is there already. Replace it?`, { modal: true }, 'Replace');
			if (choice !== 'Replace') return { cancelled: true };
		}
		await vscode.workspace.fs.writeFile(target, file.bytes);
		const bpm = Math.round(answer.cps * 240 * 100) / 100;
		const name = vscode.workspace.asRelativePath(target);
		const notes = file.tracks.reduce((n, t) => n + t.notes, 0);
		this.output.appendLine(`midi file: ${name}: ${cycles} bars at ${bpm} BPM, ${file.tracks.map((t) => `${t.name} ${t.notes}`).join(', ')}${file.skipped ? `; ${file.skipped} haps without a pitch or a drum sound left out` : ''}`);
		if (!options.quiet) {
			void vscode.window.showInformationMessage(`strdltn: wrote ${target.path.split('/').pop()}: ${file.tracks.length} track${file.tracks.length === 1 ? '' : 's'}, ${notes} notes, ${cycles} bars at ${bpm} BPM`, 'Reveal').then((choice) => {
				if (choice === 'Reveal') void vscode.commands.executeCommand('revealInExplorer', target);
			});
		}
		return { file: target.toString(), cycles, bpm, tracks: file.tracks, skipped: file.skipped, bytes: file.bytes.length };
	}

	private fail(options: MidiRenderOptions, error: string): MidiRenderResult {
		this.output.appendLine(`midi file: not written: ${error}`);
		if (!options.quiet) void vscode.window.showErrorMessage(`strdltn: no .mid written: ${error}`);
		return { error };
	}

	private query(session: Session, chains: string[] | undefined, cycles: number): Promise<Answer | undefined> {
		const id = ++this.id;
		if (!session.midiQuery(id, chains, cycles)) return Promise.resolve(undefined);
		return new Promise((resolve) => {
			// A stopped song is evaluated first, which waits for the sound packs on a first run.
			const timer = setTimeout(() => {
				this.answers.delete(id);
				resolve(undefined);
			}, 30000);
			this.answers.set(id, (answer) => {
				clearTimeout(timer);
				this.answers.delete(id);
				resolve(answer);
			});
		});
	}
}

async function exists(uri: vscode.Uri): Promise<boolean> {
	try {
		await vscode.workspace.fs.stat(uri);
		return true;
	} catch {
		return false;
	}
}
