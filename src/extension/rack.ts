import * as vscode from 'vscode';
import { type Edits, labelEdit, type MixerModel, readChains } from '../shared/chains';
import type { FromDevices, RackPageState, RackView, ToDevices } from '../shared/devices';
import { bandDb, curvePoints, type FilterSlope } from '../shared/filterCurve';
import { engineLabel, formatRackValue, rackAddEdits, rackBypassEdits, rackOrderEdits, rackPinEdits, rackSlopeEdits, rackValueEdits } from '../shared/rack/edits';
import { distortTypeEdits } from '../shared/rack/distortion';
import type { FunctionDoc } from '../shared/catalog';
import { type DrumPart, readDrumPart, sequenceEdits, withDrumHelp } from '../shared/rack/drums';
import { cardHelp } from '../shared/rack/help';
import { readRack } from '../shared/rack/read';
import { sampleOfPart } from '../shared/rack/sampler';
import type { Rack, RackChange } from '../shared/rack/types';
import { bankEdits, drumKit, drumMachinesWith, type Generator, readGenerator } from '../shared/generator';
import { generatorToggleEdits, liveEdits, midiInEdits, readMidiIn } from '../shared/midiIn';
import { midiRouteEdits, readMidiRoutes, unmidiEdits } from '../shared/midiRoutes';
import { padsEdits, readPads } from '../shared/padMap';
import { rackMapEdits } from '../shared/rackMap';
import { chainsInRanges } from '../shared/selection';
import type { CatalogItem } from '../shared/catalog';
import { lf, lineColumn } from '../shared/sync';
import type { MachineControls } from './machine';
import type { MidiBridge } from './midi';

export interface RackActions {
	/** The song the Faders view shows: the Rack shows a part of the same song. */
	front(): vscode.TextDocument | undefined;
	/** A slider moved live, through the path of a fader: the engine changes the sound, the code follows. */
	moveSlider(document: vscode.TextDocument, index: number, value: string): void;
	/** Evaluates the song again where it plays. */
	evaluate(document: vscode.TextDocument): void;
	isPlaying(document: vscode.TextDocument): boolean;
	/** The engines of `document` send the spectrum of the parts tagged `labels`; every other engine stops. */
	spectrum(document: vscode.TextDocument | undefined, labels: string[]): void;
	/** Puts the cursor at an offset of the song. */
	reveal(document: vscode.TextDocument, offset: number): void;
	/** To the Devices view's page (not to a device taken out into a tab). */
	post(message: ToDevices): void;
	/** The piano roll or step sequencer of a part, over the Devices view. */
	openClip(document: vscode.TextDocument, chain: number): void;
	/** Plays a sound once, by its name in the sound list (`RolandTR909_bd`, `bd`). */
	preview(name: string): void;
	/** The sound list: the drum machines that have a part's sounds, and the pads of a drum machine. */
	catalog(): readonly CatalogItem[];
	/** MIDI map mode of every Rack (`mapMode`: MAP of Music Controls, Escape in the page), REC IN, and the part armed. */
	machine: MachineControls;
	/** The next CC (a knob) or note on (a pad) of MIDI input, for map mode: undefined after the wait, 'noMidi' where MIDI does not load, 'cancelled' when map mode ended or another learn started. */
	midi: Pick<MidiBridge, 'captureCC' | 'captureNote'>;
	/** A of a part: arms its recording with no editor open, or ends the take. */
	armPart(document: vscode.TextDocument, chain: number): void;
	/**
	 * Upstream's reference of every function (`dist/functions.json`): the Rack gives a call it has no component for a
	 * card with a control per declared argument. Every read and write takes the same list, so a card id means one card.
	 */
	signatures(): readonly FunctionDoc[];
	/** The clip of a part in clip form that plays now (or the first): what its Sequence card shows. */
	playingClip(document: vscode.TextDocument, chain: number): string | undefined;
	/** The Devices view can be seen. Hidden, it has no page (not retained): an edit is read when the page says `ready`. */
	visible(): boolean;
}

/** What a write of the Rack did, for the integration test: the part's line after it, or why it was refused. */
export interface RackWrite {
	action: string;
	line?: string;
	refused?: string;
}

/** M or S at the Rack's left: the part's label marked, as the Faders view marks it. */
function labelEdits(text: string, chain: number, button: 'mute' | 'solo'): Edits {
	const edit = labelEdit(text, chain, button);
	return edit ? { edits: [edit] } : { refused: 'This part has no label to mark' };
}

/** A pause after typing before the Rack is read again, as the Faders view waits. */
const PAUSE = 300;
/** How often the song in front is looked at for a change the events did not report. */
const POLL_MS = 1000;
/** How long map mode waits for a knob or a pad on the MIDI controller. */
const LEARN_MS = 10_000;

/**
 * The Racks in the Devices view (UX-7, UX-8): the cards of the parts of the song the Faders view shows that are selected:
 * the one last clicked in the Faders view, or those a cursor or a selection of either editor touches (every one, one
 * Rack under the other, the view scrolls); the first part until then. The host reads
 * the cards from the text (`readRack`), writes every change as one WorkspaceEdit, evaluates the song where it plays,
 * and passes the part's spectrum from the engine to the page while the filter curve is shown. See "Rack" in
 * doc/ARCHITECTURE.md.
 */
export class RackHost {
	/** The parts chosen, by song and name: a name, so a part added above does not change which one it is. */
	private selections: { uri: string; name: string; chain: number }[] = [];
	private document?: vscode.TextDocument;
	private model?: MixerModel;
	/** The Racks shown, in the order of the song; the first is the one the API and the test read. */
	private racks: Rack[] = [];
	/** What each shown melody part plays, by chain, for its Notes card. */
	private generators = new Map<number, Generator>();
	/** The Sequence and Drum Rack of each shown drum part, by chain. */
	private drums = new Map<number, DrumPart>();
	/** A clip tab clicked in a Sequence card, by song and part name: shown in place of the clip playing. */
	private clipChoice = new Map<string, string>();
	/** The song bar of the last clock, so a Sequence in clip form follows the clip playing bar by bar. */
	private bar?: number;
	/** MIDI out and in of each Rack's part, as the code says. */
	private midi = new Map<number, { out?: { port: string; channel: number }; in?: string }>();
	/** The MIDI ports of this machine, for the MIDI button. */
	private ports: { outputs: string[]; inputs: string[]; missing?: boolean } = { outputs: [], inputs: [] };
	private stale = false;
	/** The song changed while the view was hidden: read on `ready`, on a message, or for the API. */
	private unread = false;
	private timer?: ReturnType<typeof setTimeout>;
	/** The version of the song the cards were read from, for the poll below. */
	private readVersion?: number;
	private caretTimer?: ReturnType<typeof setTimeout>;
	/** The page shows the filter curve and wants the spectrum. */
	private spectrumOn = false;
	private spectrumLabels: string[] = [];
	private spectrumFrames = 0;
	private lastBins: number[] = [];
	/** What the page drew last, and the last write. For the integration test. */
	private page?: RackPageState;
	private lastWrite?: RackWrite;

	constructor(
		context: vscode.ExtensionContext,
		private readonly actions: RackActions,
	) {
		actions.machine.mapMode.onChange((on) => actions.post({ type: 'rackMapMode', on }));
		// The A buttons follow the part armed: each change of the take's phase redraws.
		actions.machine.onChange(() => this.send());
		// A change event can be missed (seen with the guided tour): once a second the song in front is compared with the
		// version the cards were read from. Cheap: nothing is read unless it changed.
		const poll = setInterval(() => {
			const front = this.actions.front();
			if (front && (front !== this.document || front.version !== this.readVersion)) this.refreshIfSeen();
		}, POLL_MS);
		context.subscriptions.push({ dispose: () => clearInterval(poll) });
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
				const selections = event.selections;
				clearTimeout(this.caretTimer);
				this.caretTimer = setTimeout(() => {
					const offset = (position: vscode.Position) => lf(document.getText(new vscode.Range(new vscode.Position(0, 0), position))).length;
					this.selectRanges(document, selections.map((s) => ({ from: offset(s.anchor), to: offset(s.active) })));
				}, 200);
			}),
		);
	}

	private schedule(wait: number): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.refreshIfSeen(), wait);
	}

	/** A refresh that only marks the cards old while nobody can see them. */
	private refreshIfSeen(): void {
		if (this.actions.visible()) return this.refresh();
		clearTimeout(this.timer);
		this.unread = true;
	}

	private fresh(): void {
		if (this.unread) this.refresh();
	}

	/** The part under `offset` of a song (a click on a strip's name) becomes the Rack's part. */
	selectOffset(document: vscode.TextDocument, offset: number): void {
		this.selectRanges(document, [{ from: offset, to: offset }]);
	}

	/** The parts that cursors or selections (offsets in the LF text) touch get a Rack each. None touched: no change. */
	selectRanges(document: vscode.TextDocument, ranges: { from: number; to: number }[]): void {
		const model = readChains(lf(document.getText()));
		if ('error' in model) return;
		const chains = chainsInRanges(model.chains, ranges);
		if (chains.length) this.choose(document, model, chains);
	}

	/** Part `chain` (an index, or a name as the strip says it) of a song becomes the Rack's part. */
	select(document: vscode.TextDocument, chain: number | string): boolean {
		const model = readChains(lf(document.getText()));
		if ('error' in model) return false;
		const index = typeof chain === 'number' ? chain : model.chains.findIndex((c) => c.name === chain || c.label === chain);
		if (!model.chains[index]) return false;
		this.choose(document, model, [index]);
		return true;
	}

	private choose(document: vscode.TextDocument, model: MixerModel, chains: number[]): void {
		const uri = document.uri.toString();
		const next = chains.flatMap((chain) => {
			const part = model.chains[chain];
			return part ? [{ uri, name: part.name, chain }] : [];
		});
		const same = next.length === this.selections.length && next.every((n, i) => n.uri === this.selections[i]?.uri && n.name === this.selections[i]?.name && n.chain === this.selections[i]?.chain);
		this.selections = next;
		if (!same) this.refresh();
	}

	/** The first Rack: the one the API, the test and a click on the name read. */
	private get rack(): Rack | undefined {
		return this.racks[0];
	}

	/** Reads the part again from the text and sends its cards to the page. */
	refresh(): void {
		clearTimeout(this.timer);
		this.unread = false;
		const document = this.actions.front();
		this.document = document;
		if (!document) {
			this.racks = [];
			this.model = undefined;
			this.send();
			return;
		}
		this.readVersion = document.version;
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
		const chains = this.resolve(document, model);
		this.selections = chains.map((chain) => ({ uri: document.uri.toString(), name: model.chains[chain]?.name ?? '', chain }));
		// Each card with its help from the reference, for the hover over its title.
		this.racks = chains.flatMap((chain) => {
			const rack = readRack(text, chain, this.actions.signatures());
			return rack ? [{ ...rack, cards: rack.cards.map((card) => ({ ...card, help: cardHelp(text, card, this.actions.signatures()) })) }] : [];
		});
		this.generators = new Map(this.racks.flatMap((rack) => {
			const generator = readGenerator(text, rack.chain);
			return generator?.kind === 'melody' ? [[rack.chain, generator] as const] : [];
		}));
		this.drums = new Map(this.racks.flatMap((rack) => {
			const clip = this.clipChoice.get(this.clipKey(document, rack.name)) ?? this.actions.playingClip(document, rack.chain);
			const drums = readDrumPart(text, rack, clip);
			if (!drums) return [];
			const kit = drumKit(this.actions.catalog(), drums.drumRack.bank);
			return [[rack.chain, withDrumHelp({ ...drums, drumRack: { ...drums.drumRack, kit } }, this.actions.signatures())] as const];
		}));
		const routes = readMidiRoutes(text) ?? [];
		this.midi = new Map(this.racks.map((rack) => {
			const route = routes.find((r) => r.chain === rack.chain);
			const out = route?.port !== undefined ? { port: route.port, channel: route.channel ?? 1 } : undefined;
			const input = readMidiIn(text, rack.chain);
			return [rack.chain, { ...(out ? { out } : {}), ...(input !== undefined ? { in: input } : {}) }] as const;
		}));
		this.send();
		this.followSpectrum();
	}

	/**
	 * The chosen parts found again in the song as it is now: at its place when the name there is the same (two parts
	 * may share a name), else by name, else by place; the first part when none is.
	 */
	private resolve(document: vscode.TextDocument, model: MixerModel): number[] {
		const chosen = this.selections.filter((s) => s.uri === document.uri.toString());
		const found = chosen.flatMap((s) => {
			if (model.chains[s.chain]?.name === s.name) return [s.chain];
			const byName = model.chains.findIndex((c) => c.name === s.name);
			return byName >= 0 ? [byName] : s.chain < model.chains.length ? [s.chain] : [];
		});
		const unique = [...new Set(found)].sort((a, b) => a - b);
		return unique.length ? unique : model.chains.length ? [0] : [];
	}

	private viewOf(rack: Rack | undefined): RackView | undefined {
		const document = this.document;
		if (!document || !rack) return undefined;
		const generator = this.generators.get(rack.chain);
		const drums = this.drums.get(rack.chain);
		const midi = { ...this.midi.get(rack.chain), ...this.ports };
		const part = this.model?.chains[rack.chain];
		const marks = { ...(part?.muted ? { muted: true } : {}), ...(part?.solo ? { solo: true } : {}), ...this.partState(document, rack.chain) };
		const sample = sampleOfPart(rack, this.actions.catalog());
		return { ...rack, ...marks, song: document.uri.path.split('/').pop() ?? '', playing: this.actions.isPlaying(document), midi, ...(this.stale ? { stale: true } : {}), ...(generator ? { generator } : {}), ...(drums ? { drums } : {}), ...(sample ? { sample } : {}) };
	}

	/** The part's take when it is the one armed, its pads' notes, and the CC of each knob mapped (`.knob(cc)`), for map mode. */
	private partState(document: vscode.TextDocument, chain: number): Pick<RackView, 'armed' | 'pads' | 'ccs'> {
		const armed = this.actions.machine.armedPart();
		const ccs = Object.fromEntries((this.model?.sliders ?? []).flatMap((s) => (s.knob === undefined ? [] : [[s.index, s.knob] as const])));
		const pads = this.drums.has(chain) ? readPads(lf(document.getText()), chain) : {};
		return { ...(armed?.uri === document.uri.toString() && armed.chain === chain ? { armed: armed.phase } : {}), ...(Object.keys(pads).length ? { pads } : {}), ...(Object.keys(ccs).length ? { ccs } : {}) };
	}

	private clipKey(document: vscode.TextDocument, part: string): string {
		return `${document.uri.toString()}#${part}`;
	}

	/** The song's clock: at each new bar a Sequence in clip form that follows the song reads the clip playing again. */
	clockTick(document: vscode.TextDocument, cycle: number): void {
		const bar = Math.floor(cycle);
		if (document !== this.document || bar === this.bar) return;
		this.bar = bar;
		const following = this.racks.some((rack) => this.drums.get(rack.chain)?.sequence.clips && !this.clipChoice.has(this.clipKey(document, rack.name)));
		if (following) this.refreshIfSeen();
	}

	/** The MIDI ports of this machine changed: the MIDI button offers them. */
	setMidiPorts(ports: { outputs: string[]; inputs: string[]; missing?: boolean }): void {
		this.ports = { outputs: ports.outputs, inputs: ports.inputs, ...(ports.missing ? { missing: true } : {}) };
		this.send();
	}

	view(): RackView | undefined {
		return this.viewOf(this.rack);
	}

	private send(): void {
		this.actions.post({ type: 'racks', racks: this.racks.flatMap((rack) => this.viewOf(rack) ?? []) });
	}

	/** A page of the view came: it gets the cards at once. */
	pageReady(): void {
		this.refresh();
		this.actions.post({ type: 'rackMapMode', on: this.actions.machine.mapMode.on });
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
		const index = this.spectrumLabels.indexOf(chain);
		const rack = this.racks[index];
		if (!this.spectrumOn || document !== this.document || !rack) return;
		if (index === 0) {
			this.spectrumFrames++;
			this.lastBins = bins;
		}
		this.actions.post({ type: 'spectrum', chain: rack.chain, bins, ...(wave ? { wave } : {}) });
	}

	/** Asks the engine for the spectrum of the Racks' parts while the page shows them, and for none otherwise. */
	private followSpectrum(): void {
		const model = this.model;
		// One label per Rack, in the Racks' order: a frame finds its Rack by the place of its label.
		const labels = this.spectrumOn && model ? this.racks.map((rack) => engineLabel(model, rack.chain) ?? '') : [];
		this.spectrumLabels = labels;
		const wanted = labels.filter((label) => label);
		this.actions.spectrum(wanted.length ? this.document : undefined, wanted);
	}

	/** A message of the Rack's page. */
	async handle(message: FromDevices): Promise<RackWrite | undefined> {
		this.fresh();
		const document = this.document ?? this.actions.front();
		switch (message.type) {
			case 'rackSpectrum':
				this.spectrumOn = message.on;
				return void this.followSpectrum();
			case 'rackReveal': {
				const target = this.racks.find((r) => r.chain === message.chain) ?? this.rack;
				const part = target && this.model?.chains[target.chain];
				if (document && part) this.actions.reveal(document, part.from);
				return undefined;
			}
			case 'state':
				if (message.rack) this.page = message.rack;
				return undefined;
			case 'rackMapMode':
				return void this.actions.machine.mapMode.set(message.on);
		}
		const wanted = 'chain' in message ? message.chain : undefined;
		// A message that names a part not shown (a Rack redrawn for another part meanwhile) writes nothing: falling back
		// to the first Rack would write the wrong part.
		const target = wanted === undefined ? this.rack : this.racks.find((r) => r.chain === wanted);
		if (!document || !target) return undefined;
		const chain = target.chain;
		const text = lf(document.getText());
		switch (message.type) {
			case 'rackKnob':
				return this.knob(document, text, chain, message.changes, message.phase);
			case 'rackPin':
				return this.write(document, text, `pin ${message.card}.${message.param}`, rackPinEdits(text, chain, message.card, message.param, this.actions.signatures()));
			case 'rackBypass':
				return this.write(document, text, `bypass ${message.card}`, rackBypassEdits(text, chain, message.card, this.actions.signatures()));
			case 'rackOrder':
				return this.write(document, text, `order ${message.order.join(',')}`, rackOrderEdits(text, chain, message.order, this.actions.signatures()));
			case 'rackAdd':
				return this.write(document, text, `add ${message.kind}`, rackAddEdits(text, chain, message.kind, message.values, this.actions.signatures()));
			case 'rackSlope':
				return this.write(document, text, `slope ${message.slope}`, rackSlopeEdits(text, chain, message.slope, this.actions.signatures()));
			case 'rackDistType':
				return this.write(document, text, `distort type ${message.distType}`, distortTypeEdits(text, chain, message.card, message.distType, this.actions.signatures()));
			case 'rackExpand':
				this.actions.openClip(document, chain);
				return undefined;
			case 'rackPad':
			case 'rackStep':
			case 'rackClip':
			case 'rackBank':
				return this.drumMessage(document, text, target, message);
			case 'rackMidiOut':
			case 'rackMidiIn':
			case 'rackMap':
			case 'rackLive':
			case 'rackArm':
			case 'rackPadMap':
				return this.midiMessage(document, text, chain, message);
			case 'rackGenerator':
				return this.write(document, text, 'generator', generatorToggleEdits(text, chain));
			case 'rackToggle':
				return this.write(document, text, message.button, labelEdits(text, chain, message.button));
		}
		return undefined;
	}

	/** The MIDI button of a Rack (an out port and channel, or an input), its L and A, and map mode on a knob or a pad. */
	private async midiMessage(document: vscode.TextDocument, text: string, chain: number, message: Extract<FromDevices, { type: 'rackMidiOut' | 'rackMidiIn' | 'rackMap' | 'rackLive' | 'rackArm' | 'rackPadMap' }>): Promise<RackWrite | undefined> {
		if (message.type === 'rackMap') return this.map(document, chain, message.card, message.param);
		if (message.type === 'rackPadMap') return this.mapPad(document, chain, message.sound);
		if (message.type === 'rackArm') return void this.actions.armPart(document, chain);
		if (message.type === 'rackLive') return this.write(document, text, 'live', liveEdits(text, chain, this.actions.machine.recordInput.value));
		if (message.type === 'rackMidiIn') return this.write(document, text, `midi in ${message.port ?? 'off'}`, midiInEdits(text, chain, message.port));
		if (message.port === undefined) return this.write(document, text, 'midi out none', unmidiEdits(text, chain));
		const channel = message.channel ?? this.midi.get(chain)?.out?.channel ?? 1;
		return this.write(document, text, `midi out ${message.port} ${channel}`, midiRouteEdits(text, chain, message.port, channel));
	}

	/** A message of a drum part's Sequence or Drum Rack card. */
	private async drumMessage(document: vscode.TextDocument, text: string, target: Rack, message: Extract<FromDevices, { type: 'rackPad' | 'rackStep' | 'rackClip' | 'rackBank' }>): Promise<RackWrite | undefined> {
		const chain = target.chain;
		switch (message.type) {
			case 'rackPad': {
				// A pad turns its row on (and is heard) or off; a part the Sequence cannot write only plays the sound.
				const drums = this.drums.get(chain);
				const bank = drums?.drumRack.bank;
				if (!drums?.drumRack.sounds.includes(message.sound)) this.actions.preview(bank ? `${bank}_${message.sound}` : message.sound);
				if (!drums?.sequence.editable) return undefined;
				return this.write(document, text, `pad ${message.sound}`, sequenceEdits(text, chain, message.clip, { pad: message.sound }));
			}
			case 'rackStep':
				return this.write(document, text, `step ${JSON.stringify(message.change)}`, sequenceEdits(text, chain, message.clip, message.change));
			case 'rackClip': {
				const key = this.clipKey(document, target.name);
				if (message.clip === undefined) this.clipChoice.delete(key);
				else this.clipChoice.set(key, message.clip);
				this.refresh();
				return undefined;
			}
			case 'rackBank':
				return this.pickBank(document, chain);
		}
	}

	/**
	 * Knobs turned. A slider moves live on each step, through the path of a fader. A plain number waits for the hand
	 * to let go, then all the knobs of the gesture are one edit (the filter curve's node moves cutoff and Q at once).
	 */
	private async knob(document: vscode.TextDocument, text: string, chain: number, changes: RackChange[], phase: 'move' | 'end'): Promise<RackWrite | undefined> {
		const rack = readRack(text, chain, this.actions.signatures());
		if (!rack) return undefined;
		const written: RackChange[] = [];
		for (const change of changes) {
			const param = rack.cards.find((c) => c.id === change.card)?.params.find((p) => p.name === change.param);
			if (param?.kind === 'slider' && param.slider !== undefined) this.actions.moveSlider(document, param.slider, formatRackValue(param, change.value));
			else if (phase === 'end') written.push(change);
		}
		if (!written.length) return phase === 'end' ? (this.lastWrite = { action: 'slider', line: this.partText(document) }) : undefined;
		return this.write(document, text, `set ${written.map((c) => `${c.card}.${c.param}`).join(',')}`, rackValueEdits(text, chain, written, this.actions.signatures()));
	}

	/** Map mode: waits for a CC (10 s), then pins and maps the knob in one edit. */
	private async map(document: vscode.TextDocument, chain: number, card: string, param: string): Promise<RackWrite | undefined> {
		const waiting = vscode.window.setStatusBarMessage('$(loading~spin) strdltn: move a knob on your MIDI controller (10 s)', 11000);
		const cc = await this.actions.midi.captureCC(LEARN_MS);
		if (cc === 'cancelled') {
			// Another learn took over or map mode ended: no message of ours, the page only gets its state again.
			waiting.dispose();
			return void this.send();
		}
		if (cc === 'noMidi' || cc === undefined) {
			vscode.window.setStatusBarMessage(`strdltn: ${cc === 'noMidi' ? 'no MIDI here: knobs need MIDI support, on desktop VS Code' : 'no knob moved: nothing mapped'}`, 5000);
			this.send();
			return undefined;
		}
		const text = lf(document.getText());
		return this.write(document, text, `map ${card}.${param} cc ${cc}`, rackMapEdits(text, chain, card, param, cc, this.actions.signatures()));
	}

	/** Map mode on a pad: waits for a note on of REC IN (10 s), then writes `// @pads <sound>=<note>` above the part. */
	private async mapPad(document: vscode.TextDocument, chain: number, sound: string): Promise<RackWrite | undefined> {
		const waiting = vscode.window.setStatusBarMessage(`$(loading~spin) strdltn: play the pad for ${sound} on your MIDI controller (10 s)`, LEARN_MS + 1000);
		const note = await this.actions.midi.captureNote(LEARN_MS, this.actions.machine.recordInput.value);
		waiting.dispose();
		if (note === 'cancelled') return void this.send();
		if (note === 'noMidi' || note === undefined) {
			vscode.window.setStatusBarMessage(`strdltn: ${note === 'noMidi' ? 'no MIDI here: pads need MIDI support, on desktop VS Code' : 'no note played: nothing mapped'}`, 5000);
			return void this.send();
		}
		const text = lf(document.getText());
		return this.write(document, text, `pad ${sound} note ${note}`, padsEdits(text, chain, sound, note));
	}

	/** The drum machine of a drum part, picked from those that have all its sounds. */
	private async pickBank(document: vscode.TextDocument, chain: number): Promise<RackWrite | undefined> {
		const drumRack = this.drums.get(chain)?.drumRack;
		if (!drumRack) return undefined;
		const machines = drumMachinesWith(this.actions.catalog(), drumRack.sounds);
		if (!machines.length) {
			void vscode.window.showInformationMessage(`strdltn: no drum machine in the sound list has all of ${drumRack.sounds.join(', ')}.`);
			return undefined;
		}
		const picked = await vscode.window.showQuickPick(
			machines.map((label) => ({ label, ...(label === drumRack.bank ? { description: 'now' } : {}) })),
			{ placeHolder: `Drum machine for ${drumRack.sounds.join(', ')}` },
		);
		if (!picked || picked.label === drumRack.bank) return undefined;
		const text = lf(document.getText());
		return this.write(document, text, `bank ${picked.label}`, bankEdits(text, chain, picked.label));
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
		const first = this.selections[0];
		if ('error' in model || !first) return undefined;
		const part = model.chains.find((c) => c.name === first.name) ?? model.chains[this.rack?.chain ?? 0];
		return part && text.slice(part.from, part.to);
	}

	/** The filter curve as the host computes it: 64 points, and each band's dB at its own cutoff. */
	curve(): { spec?: Rack['filter']; points: { freq: number; db: number }[]; atCutoff: { type: string; freq: number; db: number }[] } {
		this.fresh();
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
		/** How many Racks the page shows. */
		racks: number;
		spectrum: { on: boolean; label?: string; frames: number; nonzero: number };
		lastWrite?: RackWrite;
	} {
		this.fresh();
		return {
			song: this.document && vscode.workspace.asRelativePath(this.document.uri),
			part: this.rack?.name,
			rack: this.view(),
			page: this.page,
			racks: this.racks.length,
			spectrum: { on: this.spectrumOn, label: this.spectrumLabels[0], frames: this.spectrumFrames, nonzero: this.lastBins.filter((v) => v > 0).length },
			lastWrite: this.lastWrite,
		};
	}
}
