// The clip editor of one part: a toolbar, a message line, and a piano roll (melody) or a step sequencer (drums). It
// mounts into any element, so the clip tab and a view can each hold one: no state lives outside the object
// mountClipEditor returns. The host sends the part's model; every gesture sends the whole new clip back, and the host
// writes it into the song as one undoable edit. See "Clip editors" in doc/ARCHITECTURE.md.
import type { FromClip, ToClip } from '../shared/clipView.ts';
import { themeColors } from '../ui/canvas.ts';
import { el } from '../ui/dom.ts';
import { clipTabs } from './clipTabs.ts';
import { RecordBar } from './record.ts';
import { PadsView } from './pads.ts';
import { PianoRoll } from './roll.ts';
import { type ClipColors, type ClipHost, clipPosition, newClipState, PROBES } from './state.ts';
import { StepSequencer } from './steps.ts';
import './clip.css';

export type DrumView = 'steps' | 'pads';

export interface ClipEditor {
	readonly root: HTMLElement;
	/** A message from the host. */
	set(message: ToClip): void;
	/** Drums: the steps, or the pads to play. */
	show(view: DrumView): void;
	/** Escape: what is picked is not any more. False when nothing was. */
	unpick(): boolean;
	dispose(): void;
}

export function mountClipEditor(parent: HTMLElement, post: (message: FromClip) => void): ClipEditor {
	return new ClipEditorView(parent, post);
}

class ClipEditorView implements ClipEditor {
	readonly root: HTMLElement;
	private readonly state = newClipState();
	private readonly bar = el('div', 'bar');
	private readonly swatch = this.bar.appendChild(el('span', 'swatch'));
	private readonly title = this.bar.appendChild(el('span', 'title'));
	private readonly song = this.bar.appendChild(el('span', 'song'));
	private readonly tools = this.bar.appendChild(el('div', 'toolbar'));
	private readonly readoutEl = el('span', 'readout tabular');
	private readonly message = el('div', 'message');
	private readonly body = el('div', 'body');
	private readonly theme: { readonly current: ClipColors };
	private readonly roll: PianoRoll;
	private readonly seq: StepSequencer;
	private readonly pads: PadsView;
	private view: DrumView = 'steps';
	private readonly record: RecordBar;
	private readonly resize = new ResizeObserver(() => this.roll.draw());
	private frame = 0;

	constructor(
		parent: HTMLElement,
		private readonly post: (message: FromClip) => void,
	) {
		this.root = parent.appendChild(el('div', 'clip-editor'));
		this.root.append(this.bar, this.message, this.body);
		this.theme = themeColors(PROBES, this.root, () => this.roll.draw());
		const host: ClipHost = {
			state: this.state,
			colors: () => this.theme.current,
			post,
			refreshBar: () => this.drawBar(),
			readout: (text) => (this.readoutEl.textContent = text),
		};
		this.roll = new PianoRoll(host);
		this.seq = new StepSequencer(host);
		this.pads = new PadsView(host);
		this.record = new RecordBar(host, () => (this.state.model?.kind === 'drums' ? this.seq.steps : this.roll.snap));
		const midi = el('button', 'tool', 'Render part .mid');
		midi.title = 'Write this part to a MIDI file next to the song. The whole song: MIDI FILE in the menu of Music Controls';
		midi.addEventListener('click', () => post({ type: 'renderMidi' }));
		this.bar.append(el('span', 'spacer'), this.record.root, midi, this.readoutEl);
		this.resize.observe(this.body);
	}

	set(m: ToClip): void {
		const state = this.state;
		switch (m.type) {
			case 'model': {
				const reset = state.model?.kind !== m.model.kind || state.model?.cycles !== m.model.cycles;
				state.model = m.model;
				this.roll.setModel(reset);
				this.seq.setModel();
				return this.render();
			}
			case 'clock':
				state.clock = { cycle: m.cycle, cps: m.cps, at: m.at };
				return;
			case 'playing':
				state.playing = m.on;
				if (!m.on) {
					state.clock = undefined;
					this.readoutEl.textContent = '';
					this.roll.draw();
					this.seq.tick();
				}
				return this.loop();
			case 'refused':
				state.refused = m.reason;
				return this.drawBar();
			case 'report':
				requestAnimationFrame(() => this.report());
				return;
			case 'record':
				state.record = m.view;
				this.drawRecord();
				this.roll.draw();
				return;
		}
	}

	show(view: DrumView): void {
		this.view = view;
		this.render();
	}

	unpick(): boolean {
		return this.state.model?.kind === 'melody' && this.roll.keys.unpick();
	}

	dispose(): void {
		cancelAnimationFrame(this.frame);
		this.resize.disconnect();
		this.record.dispose();
		this.root.remove();
	}

	private drawBar(): void {
		const { model, refused } = this.state;
		if (!model) return;
		const color = model.color ?? this.theme.current.solo;
		this.root.style.setProperty('--track-color', color);
		this.swatch.style.background = color;
		this.title.textContent = model.label || model.name;
		this.title.title = model.line;
		this.song.textContent = `${model.song}${model.bank ? `  ${model.bank}` : ''}${model.scale ? `  ${model.scale}` : ''}`;
		this.tools.replaceChildren(...clipTabs(model, this.post), ...(model.kind === 'melody' ? this.roll.tools() : this.view === 'pads' ? [] : this.seq.tools()));
		const lines: string[] = [];
		if (refused) lines.push(`Not written: ${refused}`);
		// A drum clip that changes from cycle to cycle is drawn from its string, at the bar of the scene.
		const fromString = !!model.groups?.find((g) => g.selected)?.drums;
		if (model.reason) lines.push(`Read-only: ${model.reason}. ${fromString ? 'The grid shows its bar of the scene.' : 'The grid shows what the engine plays.'}`);
		if (!model.reason && !model.played) lines.push('Play the song once to see what the engine plays beside the string.');
		// Otherwise a read-only grid draws only what the engine played: without an evaluation of the song it is empty.
		if (model.reason && !fromString && !model.played) lines.push('Play the song to see its notes.');
		else if (model.reason && !fromString && !model.played?.length) lines.push('The engine plays nothing in these bars.');
		lines.push(...model.notices.map((n) => n.charAt(0).toUpperCase() + n.slice(1) + '.'));
		this.message.replaceChildren(...lines.map((line, i) => el('div', i === 0 && (refused || model.reason) ? 'warn' : '', line)));
		this.message.hidden = !lines.length;
	}

	private drawRecord(): void {
		this.record.draw();
		this.root.classList.toggle('recording', this.state.record.phase === 'recording');
		this.seq.markHits();
	}

	/** The piano roll or the step sequencer, whichever the part is, in the body. */
	private render(): void {
		const model = this.state.model;
		if (!model) return;
		const shown = (model.kind === 'melody' ? this.roll : this.view === 'pads' ? this.pads : this.seq).root;
		if (shown.parentElement !== this.body || this.body.childElementCount > 1) this.body.replaceChildren(shown);
		this.root.classList.toggle('tapped', !!model.tapped);
		this.drawBar();
		this.drawRecord();
		if (model.kind === 'melody') return this.roll.draw();
		this.seq.draw();
		// Only when they are shown: drawing them loads their samples.
		if (this.view === 'pads') this.pads.draw();
	}

	/** While the song plays: the readout's bar.beat, and the playhead of the roll or the step of the grid. */
	private loop(): void {
		cancelAnimationFrame(this.frame);
		if (!this.state.playing) return;
		this.frame = requestAnimationFrame(() => {
			const position = clipPosition(this.state);
			const model = this.state.model;
			if (position !== undefined && model) {
				const at = model.from + position;
				this.readoutEl.textContent = `${Math.floor(at) + 1}.${Math.floor((at % 1) * 4) + 1}`;
			}
			if (model?.kind === 'melody') this.roll.draw();
			else if (this.view === 'pads') this.pads.tick();
			else this.seq.tick();
			this.loop();
		});
	}

	private report(): void {
		// Not before the model: a report of an empty editor would say melody whatever the part is.
		if (!this.state.model) return;
		const position = clipPosition(this.state);
		const model = this.state.model;
		this.post({
			type: 'state',
			kind: model?.kind ?? 'melody',
			editable: !!model?.editable,
			notes: this.roll.noteCount,
			...this.seq.counts(),
			...(model.clip ? { clip: model.clip } : {}),
			played: model?.played?.length ?? 0,
			ghosts: model?.kind === 'melody' ? this.roll.ghostCount : 0,
			...(position === undefined ? {} : { playhead: Math.round(position * 1000) / 1000 }),
			width: this.body.clientWidth,
			height: this.body.clientHeight,
		});
	}
}
