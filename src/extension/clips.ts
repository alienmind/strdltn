import * as vscode from 'vscode';
import { laneKey } from '../shared/arrangement';
import { type MixerChain, readChains } from '../shared/chains';
import { type ClipSource, readClipSource, type TextEdit } from '../shared/clip';
import type { ClipModel, FromClip, ToClip } from '../shared/clipView';
import { type ClockSnapshot } from '../shared/controls';
import { LENGTHS, melodyEdits, type PlayedNote, readMelody, readScale } from '../shared/pianoroll';
import type { ClipHap } from '../shared/protocol';
import { drumEdits, drumsOnGrid, readDrums, setSteps } from '../shared/steps';
import { lf, lineColumn } from '../shared/sync';
import { setPage } from './surface';

export interface ClipActions {
	/** What the engine of the song plays of part `label` (`$#0` for the first `$:`), or undefined when no engine has it. */
	query(document: vscode.TextDocument, label: string, from: number, cycles: number): Promise<ClipHap[] | undefined>;
	/** Evaluates the song again where it plays, so an edit is heard at once. */
	evaluate(document: vscode.TextDocument): void;
	isPlaying(document: vscode.TextDocument): boolean;
}

/** One open tab: a part of a song. */
interface ClipTab {
	panel: vscode.WebviewPanel;
	document: vscode.TextDocument;
	/** The part's label when the tab opened; found again without its mute and solo marks (`laneKey`). */
	label: string;
	from: number;
	cycles?: number;
	played?: PlayedNote[];
	/** Rows the step sequencer showed, kept while the tab is open: a row whose last hit was clicked off stays. */
	rows: string[];
	/** The step count chosen in the toolbar: the string read back is shown on it while its hits fit. */
	steps?: number;
	state?: Extract<FromClip, { type: 'state' }>;
	refused?: string;
	writes: number;
}

/**
 * strdltn::Clip, an editor tab beside the song for one part: a piano roll for a melody, a step sequencer with an Euclid
 * ring for drums. The tab reads the part's string from the text (src/shared/clip.ts) and what the engine plays of the
 * part (`clipQuery`), and every gesture comes back as the whole new clip, written into the string as one undoable
 * edit. See "Clip editors" in doc/ARCHITECTURE.md.
 */
export class ClipEditors {
	private readonly tabs = new Set<ClipTab>();
	private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
	/** One write at a time per song: each reads the text the last one left. */
	private writing: Promise<unknown> = Promise.resolve();

	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly output: vscode.OutputChannel,
		private readonly actions: ClipActions,
	) {
		context.subscriptions.push(
			vscode.workspace.onDidChangeTextDocument((event) => {
				if (!event.contentChanges.length) return;
				const uri = event.document.uri.toString();
				if (![...this.tabs].some((t) => t.document === event.document)) return;
				clearTimeout(this.timers.get(uri));
				this.timers.set(
					uri,
					setTimeout(() => {
						for (const tab of this.tabs) if (tab.document === event.document) this.send(tab);
					}, 250),
				);
			}),
			vscode.workspace.onDidCloseTextDocument((document) => {
				for (const tab of [...this.tabs]) if (tab.document === document) tab.panel.dispose();
			}),
		);
	}

	/** Opens the clip of chain `chain` (an index of `readChains`), or brings its tab to the front. `from`: the first cycle shown. */
	open(document: vscode.TextDocument, chain: number, from = 0): boolean {
		const text = lf(document.getText());
		const source = readClipSource(text, chain);
		if (!source) {
			void vscode.window.showInformationMessage('strdltn: this part plays no notes or drums a clip editor can show.');
			return false;
		}
		const key = laneKey(source.label);
		const existing = [...this.tabs].find((t) => t.document === document && laneKey(t.label) === key);
		if (existing) {
			if (from !== existing.from) {
				existing.from = from;
				void this.refresh(existing);
			}
			existing.panel.reveal(vscode.ViewColumn.Beside, true);
			return true;
		}
		const panel = vscode.window.createWebviewPanel('strdltn.clip', `strdltn::Clip ${source.label || source.name}`, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }, { enableScripts: true, retainContextWhenHidden: true });
		panel.iconPath = vscode.Uri.joinPath(this.context.extensionUri, 'media', 'strdltn.svg');
		const tab: ClipTab = { panel, document, label: source.label, from, rows: [], writes: 0 };
		this.tabs.add(tab);
		setPage(this.context, panel.webview, 'clip');
		panel.webview.onDidReceiveMessage((message: FromClip) => this.handle(tab, message));
		panel.onDidDispose(() => this.tabs.delete(tab));
		return true;
	}

	/** The part under an offset of the text: the chain whose statement holds it. */
	chainAt(document: vscode.TextDocument, offset: number): number | undefined {
		const model = readChains(lf(document.getText()));
		if ('error' in model) return undefined;
		const index = model.chains.findIndex((c) => c.from <= offset && offset <= c.to);
		return index < 0 ? undefined : index;
	}

	/** An evaluation of the song ended: ask again what each of its parts plays. */
	evaluated(document: vscode.TextDocument): void {
		for (const tab of this.tabs) if (tab.document === document) void this.refresh(tab);
	}

	setClock(document: vscode.TextDocument, clock: ClockSnapshot): void {
		for (const tab of this.tabs) if (tab.document === document) this.post(tab, { type: 'clock', ...clock });
	}

	setPlaying(document: vscode.TextDocument, on: boolean): void {
		for (const tab of this.tabs) if (tab.document === document) this.post(tab, { type: 'playing', on });
	}

	/** What the tabs show, for the integration test. */
	current(): { label: string; song: string; line?: string; model?: ClipModel; state?: Extract<FromClip, { type: 'state' }>; refused?: string; writes: number; visible: boolean }[] {
		return [...this.tabs].map((tab) => {
			const text = lf(tab.document.getText());
			const found = this.find(tab, text);
			const model = found ? this.model(tab, text, found.chain, found.source) : undefined;
			return { label: tab.label, song: vscode.workspace.asRelativePath(tab.document.uri), line: model?.line, model, state: tab.state, refused: tab.refused, writes: tab.writes, visible: tab.panel.visible };
		});
	}

	/** Brings a tab to the front and returns what its page reports after it has drawn. For the integration test. */
	async show(label: string): Promise<Extract<FromClip, { type: 'state' }> | undefined> {
		const tab = [...this.tabs].find((t) => laneKey(t.label) === laneKey(label));
		if (!tab) return undefined;
		tab.panel.reveal(undefined, true);
		tab.state = undefined;
		for (let i = 0; i < 30 && !tab.state; i++) {
			this.post(tab, { type: 'report' });
			await new Promise((resolve) => setTimeout(resolve, 200));
		}
		return tab.state;
	}

	/** A message as the page of the tab of `label` would send it, and the write it made. For the integration test. */
	async receive(label: string, message: FromClip): Promise<boolean> {
		const tab = [...this.tabs].find((t) => laneKey(t.label) === laneKey(label));
		if (!tab) return false;
		await this.handle(tab, message);
		await this.writing;
		return true;
	}

	closeAll(): void {
		for (const tab of [...this.tabs]) tab.panel.dispose();
	}

	private async handle(tab: ClipTab, message: FromClip): Promise<void> {
		switch (message.type) {
			case 'ready':
				await this.refresh(tab);
				if (this.actions.isPlaying(tab.document)) this.post(tab, { type: 'playing', on: true });
				return;
			case 'length':
				tab.cycles = message.cycles;
				await this.refresh(tab);
				return;
			case 'notes':
			case 'drums':
				this.writing = this.writing.then(() => this.write(tab, message)).catch((error) => this.output.appendLine(`clip: ${(error as Error).message}`));
				await this.writing;
				return;
			case 'state':
				tab.state = message;
				return;
			case 'log':
				this.output.appendLine(`clip: ${message.message}`);
				return;
		}
	}

	private async write(tab: ClipTab, message: Extract<FromClip, { type: 'notes' | 'drums' }>): Promise<void> {
		const document = tab.document;
		const text = lf(document.getText());
		const found = this.find(tab, text);
		if (!found) return this.refuse(tab, 'the part is gone from the code');
		const { source } = found;
		let result: { edits: TextEdit[] } | { refused: string };
		if (message.type === 'notes') {
			const cycles = this.cyclesOf(tab, source);
			const melody = readMelody(source, cycles, tab.from);
			if ('error' in melody) return this.refuse(tab, melody.error);
			result = melodyEdits(text, source, message.notes, cycles, { style: melody.style, flats: melody.flats, velocity: message.velocity, from: tab.from });
		} else {
			tab.rows = [...new Set([...tab.rows, ...message.drums.rows.map((r) => r.sound)])];
			tab.steps = message.drums.steps;
			result = drumEdits(text, source, message.drums);
		}
		if ('refused' in result) return this.refuse(tab, result.refused);
		// The same text again (a step count that loses nothing) is no edit: no undo step, no evaluation.
		const changes = result.edits.filter((e) => text.slice(e.from, e.to) !== e.insert);
		tab.refused = undefined;
		if (!changes.length) return this.send(tab);
		const edit = new vscode.WorkspaceEdit();
		for (const change of changes) {
			const from = lineColumn(text, change.from);
			const to = lineColumn(text, change.to);
			edit.replace(document.uri, new vscode.Range(from.line, from.character, to.line, to.character), change.insert);
		}
		if (!(await vscode.workspace.applyEdit(edit))) return this.refuse(tab, 'VS Code did not take the edit');
		tab.writes++;
		tab.refused = undefined;
		this.actions.evaluate(document);
		this.send(tab);
	}

	private refuse(tab: ClipTab, reason: string): void {
		tab.refused = reason;
		this.output.appendLine(`clip: ${tab.label}: not written: ${reason}`);
		this.post(tab, { type: 'refused', reason });
		this.send(tab);
	}

	/** The part of the tab in the text now: by its label, then without mute and solo marks. */
	private find(tab: ClipTab, text: string): { chain: number; source: ClipSource } | undefined {
		const model = readChains(text);
		if ('error' in model) return undefined;
		let index = model.chains.findIndex((c) => c.label === tab.label);
		if (index < 0) index = model.chains.findIndex((c) => laneKey(c.label) === laneKey(tab.label));
		if (index < 0) return undefined;
		const source = readClipSource(text, index);
		if (!source) return undefined;
		// A part renamed `$kick` -> `_$kick` by its M button keeps its tab.
		tab.label = source.label;
		return { chain: index, source };
	}

	/** The cycles shown: chosen in the toolbar, else the string's own period (1 for drums). */
	private cyclesOf(tab: ClipTab, source: ClipSource): number {
		if (source.kind === 'drums') return 1;
		if (tab.cycles) return tab.cycles;
		const probe = readMelody(source, 1, tab.from);
		return 'error' in probe ? 1 : Math.min(16, probe.period);
	}

	/** Asks the engine what the part plays, then sends the model. */
	private async refresh(tab: ClipTab): Promise<void> {
		const text = lf(tab.document.getText());
		const found = this.find(tab, text);
		if (found) {
			const model = readChains(text);
			const chains = 'error' in model ? [] : model.chains;
			const cycles = this.cyclesOf(tab, found.source);
			const haps = await this.actions.query(tab.document, engineLabel(chains, found.chain), tab.from, cycles);
			tab.played = haps?.map((h) => ({
				start: h.begin - tab.from,
				length: h.end - h.begin,
				...(h.note === undefined ? {} : { pitch: h.note }),
				...(h.velocity === undefined ? {} : { velocity: h.velocity }),
				...(h.sound === undefined ? {} : { sound: h.sound }),
			}));
		}
		this.send(tab);
	}

	private send(tab: ClipTab): void {
		const text = lf(tab.document.getText());
		const found = this.find(tab, text);
		if (!found) {
			tab.panel.title = `strdltn::Clip ${tab.label} (gone)`;
			return;
		}
		tab.panel.title = `strdltn::Clip ${found.source.label || found.source.name}`;
		this.post(tab, { type: 'model', model: this.model(tab, text, found.chain, found.source) });
	}

	private model(tab: ClipTab, text: string, chain: number, source: ClipSource): ClipModel {
		const model = readChains(text);
		const info: MixerChain | undefined = 'error' in model ? undefined : model.chains[chain];
		const cycles = this.cyclesOf(tab, source);
		const notices: string[] = [];
		if (source.transforms.length) notices.push(`after the string: ${source.transforms.map((t) => `.${t}()`).join(' ')}. The grid edits the string; grey notes are what plays besides`);
		const scaleSteps = readScale(source.scale);
		if (source.call === 'n' && source.scale && !scaleSteps) notices.push(`scale "${source.scale}" is not one we can name: rows show degrees only`);
		if (source.scalePattern) notices.push('the scale changes (a pattern): rows show degrees only');
		const base: ClipModel = {
			song: tab.document.uri.path.split('/').pop() ?? '',
			label: source.label,
			name: source.name,
			color: source.color,
			kind: source.kind,
			editable: false,
			notices,
			...(source.bank ? { bank: source.bank } : {}),
			...(source.scale ? { scale: source.scale } : {}),
			...(scaleSteps ? { scaleSteps } : {}),
			from: tab.from,
			cycles,
			lengths: [...new Set([...LENGTHS, cycles])].sort((a, b) => a - b),
			...(tab.played ? { played: tab.played } : {}),
			line: info ? text.slice(info.from, info.to) : '',
		};
		if (source.kind === 'melody') {
			const melody = readMelody(source, cycles, tab.from);
			if ('error' in melody) {
				return { ...base, reason: melody.error, melody: { notes: playedNotes(tab.played), style: 'names', flats: false, velocityWritable: false, grid: 16 } };
			}
			if (!melody.velocityWritable) notices.push('the velocity is set by code: the lane is not written');
			return { ...base, editable: true, melody: { notes: melody.notes, style: melody.style, flats: melody.flats, velocityWritable: melody.velocityWritable, grid: melody.grid } };
		}
		let drums = readDrums(source);
		if (!('error' in drums) && tab.steps && tab.steps !== drums.steps) {
			// `hh*8` reads back on 16 steps; shown on the 8 the user chose while no hit is lost.
			const count = (d: { rows: { hits: number[] }[] }) => d.rows.reduce((n, r) => n + r.hits.filter((h) => h > 0).length, 0);
			const moved = setSteps(drums, tab.steps);
			if (count(moved) === count(drums)) drums = moved;
		}
		if ('error' in drums) {
			const grid = drumsOnGrid((tab.played ?? []).filter((p) => p.sound && p.start >= 0 && p.start < 1).map((p) => ({ begin: p.start, value: p.sound!, chance: 1 })));
			return { ...base, reason: drums.error, drums: 'error' in grid ? { steps: 16, rows: [], merged: false } : { ...grid, merged: false } };
		}
		// Rows the tab showed before stay, empty, so a row cleared by hand can be filled again.
		for (const sound of tab.rows) if (!drums.rows.some((r) => r.sound === sound)) drums.rows.push({ sound, hits: new Array(drums.steps).fill(0) });
		tab.rows = drums.rows.map((r) => r.sound);
		return { ...base, editable: true, drums };
	}

	private post(tab: ClipTab, message: ToClip): void {
		void tab.panel.webview.postMessage(message);
	}
}

/** The label the engine keys a part by: as written, and `$#n` for the n-th `$:` (as `tagChains` numbers them). */
export function engineLabel(chains: MixerChain[], index: number): string {
	const chain = chains[index];
	if (!chain) return '';
	if (chain.bare) return '';
	if (chain.label !== '$') return chain.label;
	return `$#${chains.slice(0, index).filter((c) => c.label === '$').length}`;
}

/** What the engine plays, as notes of a read-only piano roll. */
function playedNotes(played: PlayedNote[] | undefined) {
	return (played ?? []).filter((p) => p.pitch !== undefined).map((p) => ({ start: p.start, length: p.length, pitch: Math.round(p.pitch!), velocity: p.velocity ?? 1, chance: 1 }));
}
