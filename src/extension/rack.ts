import * as vscode from 'vscode';
import { type Edits, type MixerModel, readChains } from '../shared/chains';
import type { FromDevices, RackPageState, RackView, ToDevices } from '../shared/devices';
import { bandDb, curvePoints, type FilterSlope } from '../shared/filterCurve';
import { engineLabel, formatRackValue, type Rack, type RackChange, rackAddEdits, rackBypassEdits, rackOrderEdits, rackPinEdits, rackSlopeEdits, rackValueEdits, readRack } from '../shared/rack';
import { lf, lineColumn } from '../shared/sync';

export interface RackActions {
	/** The song the Faders view shows: the Rack shows a part of the same song. */
	front(): vscode.TextDocument | undefined;
	/** A slider moved live, through the path of a fader: the engine changes the sound, the code follows. */
	moveSlider(document: vscode.TextDocument, index: number, value: string): void;
	/** Evaluates the song again where it plays. */
	evaluate(document: vscode.TextDocument): void;
	isPlaying(document: vscode.TextDocument): boolean;
	/** The engines of `document` send the spectrum of the part tagged `label`; every other engine stops. */
	spectrum(document: vscode.TextDocument | undefined, label: string | undefined): void;
	/** Puts the cursor at an offset of the song. */
	reveal(document: vscode.TextDocument, offset: number): void;
	/** To the Devices view's page (not to a device taken out into a tab). */
	post(message: ToDevices): void;
}

/** What a write of the Rack did, for the integration test: the part's line after it, or why it was refused. */
export interface RackWrite {
	action: string;
	line?: string;
	refused?: string;
}

/** A pause after typing before the Rack is read again, as the Faders view waits. */
const PAUSE = 300;

/**
 * The Rack in the Devices view (UX-7, UX-8): the cards of one part of the song the Faders view shows. The part is the
 * one last clicked in the Faders view or under the cursor of either editor; the first part until then. The host reads
 * the cards from the text (`readRack`), writes every change as one WorkspaceEdit, evaluates the song where it plays,
 * and passes the part's spectrum from the engine to the page while the filter curve is shown. See "Rack" in
 * doc/ARCHITECTURE.md.
 */
export class RackHost {
	/** The part chosen, by song and name: a name, so a part added above does not change which one it is. */
	private selection?: { uri: string; name: string; chain: number };
	private document?: vscode.TextDocument;
	private model?: MixerModel;
	private rack?: Rack;
	private stale = false;
	private timer?: ReturnType<typeof setTimeout>;
	private caretTimer?: ReturnType<typeof setTimeout>;
	/** The page shows the filter curve and wants the spectrum. */
	private spectrumOn = false;
	private spectrumLabel?: string;
	private spectrumFrames = 0;
	private lastBins: number[] = [];
	/** What the page drew last, and the last write. For the integration test. */
	private page?: RackPageState;
	private lastWrite?: RackWrite;

	constructor(
		context: vscode.ExtensionContext,
		private readonly actions: RackActions,
	) {
		context.subscriptions.push(
			vscode.workspace.onDidChangeTextDocument((event) => {
				if (event.document !== this.actions.front() || !event.contentChanges.length) return;
				this.schedule(PAUSE);
			}),
			vscode.window.onDidChangeActiveTextEditor(() => this.schedule(150)),
			vscode.window.tabGroups.onDidChangeTabs(() => this.schedule(150)),
			// The native editor's cursor. The Strudel editor's comes as `caret` from its page.
			vscode.window.onDidChangeTextEditorSelection((event) => {
				if (event.textEditor.document.languageId !== 'strudel') return;
				const document = event.textEditor.document;
				const position = event.selections[0]?.active;
				if (!position) return;
				clearTimeout(this.caretTimer);
				this.caretTimer = setTimeout(() => this.selectOffset(document, lf(document.getText(new vscode.Range(new vscode.Position(0, 0), position))).length), 200);
			}),
		);
	}

	private schedule(wait: number): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.refresh(), wait);
	}

	/** The part under `offset` of a song (the cursor, a click on a strip's name) becomes the Rack's part. */
	selectOffset(document: vscode.TextDocument, offset: number): void {
		const model = readChains(lf(document.getText()));
		if ('error' in model) return;
		const chain = model.chains.findIndex((c) => c.from <= offset && offset <= c.to);
		if (chain >= 0) this.select(document, chain);
	}

	/** Part `chain` (an index, or a name as the strip says it) of a song becomes the Rack's part. */
	select(document: vscode.TextDocument, chain: number | string): boolean {
		const model = readChains(lf(document.getText()));
		if ('error' in model) return false;
		const index = typeof chain === 'number' ? chain : model.chains.findIndex((c) => c.name === chain || c.label === chain);
		const part = model.chains[index];
		if (!part) return false;
		const next = { uri: document.uri.toString(), name: part.name, chain: index };
		const same = this.selection && this.selection.uri === next.uri && this.selection.name === next.name && this.selection.chain === next.chain;
		this.selection = next;
		if (!same) this.refresh();
		return true;
	}

	/** Reads the part again from the text and sends its cards to the page. */
	refresh(): void {
		clearTimeout(this.timer);
		const document = this.actions.front();
		this.document = document;
		if (!document) {
			this.rack = this.model = undefined;
			this.send();
			return;
		}
		const text = lf(document.getText());
		const model = readChains(text);
		if ('error' in model) {
			// Half typed code: the cards stay as they were, marked as old.
			this.stale = true;
			this.send();
			return;
		}
		this.stale = false;
		this.model = model;
		const chosen = this.selection?.uri === document.uri.toString() ? this.selection : undefined;
		let chain = chosen ? model.chains.findIndex((c) => c.name === chosen.name) : -1;
		if (chain < 0 && chosen && chosen.chain < model.chains.length) chain = chosen.chain;
		if (chain < 0) chain = model.chains.length ? 0 : -1;
		if (chain >= 0) this.selection = { uri: document.uri.toString(), name: model.chains[chain].name, chain };
		this.rack = chain >= 0 ? readRack(text, chain) : undefined;
		this.send();
		this.followSpectrum();
	}

	view(): RackView | undefined {
		const document = this.document;
		if (!document || !this.rack) return undefined;
		return { ...this.rack, song: document.uri.path.split('/').pop() ?? '', playing: this.actions.isPlaying(document), ...(this.stale ? { stale: true } : {}) };
	}

	private send(): void {
		this.actions.post({ type: 'rack', rack: this.view() });
	}

	/** A page of the view came: it gets the cards at once. */
	pageReady(): void {
		this.refresh();
	}

	/** The view's page went away (hidden or closed): no spectrum is wanted. */
	pageGone(): void {
		this.spectrumOn = false;
		this.followSpectrum();
	}

	/** The song in front started or stopped: the page says whether its knobs are heard at once. */
	playingChanged(document: vscode.TextDocument): void {
		if (document === this.document) this.send();
	}

	/** A slider moved live: the Rack's knob on it follows. */
	sliderLive(document: vscode.TextDocument, from: number, value: number): void {
		if (document !== this.document) return;
		const slider = this.model?.sliders.find((s) => s.from === from);
		if (slider) this.actions.post({ type: 'rackLive', slider: slider.index, value });
	}

	/** The engine sent the spectrum and wave of a part: passed on when it is the Rack's part of the Rack's song. */
	spectrumFrame(document: vscode.TextDocument, chain: string, bins: number[], wave?: number[]): void {
		if (!this.spectrumOn || document !== this.document || chain !== this.spectrumLabel) return;
		this.spectrumFrames++;
		this.lastBins = bins;
		this.actions.post({ type: 'spectrum', bins, ...(wave ? { wave } : {}) });
	}

	/** Asks the engine for the spectrum of the Rack's part while the curve is shown, and for none otherwise. */
	private followSpectrum(): void {
		const label = this.spectrumOn && this.rack && this.model ? engineLabel(this.model, this.rack.chain) : undefined;
		this.spectrumLabel = label;
		this.actions.spectrum(label === undefined ? undefined : this.document, label);
	}

	/** A message of the Rack's page. */
	async handle(message: FromDevices): Promise<RackWrite | undefined> {
		const document = this.document ?? this.actions.front();
		switch (message.type) {
			case 'rackSpectrum':
				this.spectrumOn = message.on;
				this.followSpectrum();
				return undefined;
			case 'rackReveal': {
				const part = this.rack && this.model?.chains[this.rack.chain];
				if (document && part) this.actions.reveal(document, part.from);
				return undefined;
			}
			case 'state':
				if (message.rack) this.page = message.rack;
				return undefined;
		}
		if (!document || !this.rack) return undefined;
		const chain = this.rack.chain;
		const text = lf(document.getText());
		switch (message.type) {
			case 'rackKnob':
				return this.knob(document, text, chain, message.changes, message.phase);
			case 'rackPin':
				return this.write(document, text, `pin ${message.card}.${message.param}`, rackPinEdits(text, chain, message.card, message.param));
			case 'rackBypass':
				return this.write(document, text, `bypass ${message.card}`, rackBypassEdits(text, chain, message.card));
			case 'rackOrder':
				return this.write(document, text, `order ${message.order.join(',')}`, rackOrderEdits(text, chain, message.order));
			case 'rackAdd':
				return this.write(document, text, `add ${message.kind}`, rackAddEdits(text, chain, message.kind, message.values));
			case 'rackSlope':
				return this.write(document, text, `slope ${message.slope}`, rackSlopeEdits(text, chain, message.slope));
		}
		return undefined;
	}

	/**
	 * Knobs turned. A slider moves live on each step, through the path of a fader. A plain number waits for the hand
	 * to let go, then all the knobs of the gesture are one edit (the filter curve's node moves cutoff and Q at once).
	 */
	private async knob(document: vscode.TextDocument, text: string, chain: number, changes: RackChange[], phase: 'move' | 'end'): Promise<RackWrite | undefined> {
		const rack = readRack(text, chain);
		if (!rack) return undefined;
		const written: RackChange[] = [];
		for (const change of changes) {
			const param = rack.cards.find((c) => c.id === change.card)?.params.find((p) => p.name === change.param);
			if (param?.kind === 'slider' && param.slider !== undefined) this.actions.moveSlider(document, param.slider, formatRackValue(param, change.value));
			else if (phase === 'end') written.push(change);
		}
		if (!written.length) return phase === 'end' ? (this.lastWrite = { action: 'slider', line: this.partText(document) }) : undefined;
		return this.write(document, text, `set ${written.map((c) => `${c.card}.${c.param}`).join(',')}`, rackValueEdits(text, chain, written));
	}

	/** One WorkspaceEdit, one undo step; then the song plays the change where it plays. */
	private async write(document: vscode.TextDocument, text: string, action: string, result: Edits): Promise<RackWrite> {
		if ('refused' in result) {
			void vscode.window.setStatusBarMessage(`strdltn: ${result.refused}`, 5000);
			return (this.lastWrite = { action, refused: result.refused });
		}
		if (result.edits.length) {
			const edit = new vscode.WorkspaceEdit();
			for (const change of result.edits) {
				const from = lineColumn(text, change.from);
				const to = lineColumn(text, change.to);
				edit.replace(document.uri, new vscode.Range(from.line, from.character, to.line, to.character), change.insert);
			}
			if (!(await vscode.workspace.applyEdit(edit))) return (this.lastWrite = { action, refused: 'VS Code did not take the edit' });
			this.actions.evaluate(document);
			this.refresh();
		}
		return (this.lastWrite = { action, line: this.partText(document) });
	}

	/** The Rack's part as the code has it now. */
	private partText(document: vscode.TextDocument): string | undefined {
		const text = lf(document.getText());
		const model = readChains(text);
		if ('error' in model || !this.selection) return undefined;
		const part = model.chains.find((c) => c.name === this.selection!.name) ?? model.chains[this.rack?.chain ?? 0];
		return part && text.slice(part.from, part.to);
	}

	/** The filter curve as the host computes it: 64 points, and each band's dB at its own cutoff. */
	curve(): { spec?: Rack['filter']; points: { freq: number; db: number }[]; atCutoff: { type: string; freq: number; db: number }[] } {
		const spec = this.rack?.filter;
		if (!spec) return { points: [], atCutoff: [] };
		return {
			spec,
			points: curvePoints(spec, 64).map((p) => ({ freq: Math.round(p.freq * 10) / 10, db: Math.round(p.db * 100) / 100 })),
			atCutoff: spec.bands.map((band) => ({ type: band.type, freq: band.freq, db: Math.round(bandDb(band, spec.slope as FilterSlope, band.freq) * 100) / 100 })),
		};
	}

	/** For the integration test: the part, its cards, what the page drew, the spectrum and the last write. */
	current(): {
		song?: string;
		part?: string;
		rack?: RackView;
		page?: RackPageState;
		spectrum: { on: boolean; label?: string; frames: number; nonzero: number };
		lastWrite?: RackWrite;
	} {
		return {
			song: this.document && vscode.workspace.asRelativePath(this.document.uri),
			part: this.rack?.name,
			rack: this.view(),
			page: this.page,
			spectrum: { on: this.spectrumOn, label: this.spectrumLabel, frames: this.spectrumFrames, nonzero: this.lastBins.filter((v) => v > 0).length },
			lastWrite: this.lastWrite,
		};
	}
}
