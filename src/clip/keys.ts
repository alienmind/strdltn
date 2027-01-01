// The keyboard of a melody part, to play with the fingers: what the pads are to a drum part. What is played is recorded while
// the part is armed (Rec), else it waits for the button with the red arrow. A finger that slides plays each key it comes to.
import { clampStart, pianoRow, pianoSize, pianoStart, scaleClasses } from '../shared/pianoKeys.ts';
import { degreeToMidi, noteName } from '../shared/pianoroll.ts';
import { el } from '../ui/dom.ts';
import { type ClipHost, clipPosition, toolButton } from './state.ts';

export class KeysView {
	readonly root = el('div', 'keys-view');
	/** The lowest C. Undefined until it is drawn: then where the notes are. */
	private start: number | undefined;
	private size = { octaves: 1, rows: 1 };
	private drawn = '';
	private loaded = '';
	private readonly keys = new Map<number, HTMLElement[]>();
	/** The key each finger holds. */
	private readonly held = new Map<number, HTMLElement>();
	private lit = new Set<number>();

	constructor(private readonly host: ClipHost) {
		this.root.addEventListener('pointerdown', (event) => event.button === 0 && this.move(event, true));
		this.root.addEventListener('pointermove', (event) => this.held.has(event.pointerId) && this.move(event));
		for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) this.root.addEventListener(type, (event) => this.release(event.pointerId));
		this.root.addEventListener('contextmenu', (event) => event.preventDefault());
		// Enter on the key in focus: a press of the keyboard has no pointer.
		this.root.addEventListener('click', (event) => {
			const key = event.detail === 0 ? keyOf(event.target) : undefined;
			if (key) for (const on of [true, false]) this.host.post({ type: 'note', pitch: Number(key.dataset.pitch), on });
		});
	}

	tools(): HTMLElement[] {
		const shift = (by: number) => () => {
			this.start = clampStart((this.start ?? 48) + 12 * by, this.octaves);
			this.draw();
		};
		return [toolButton('Lower', 'An octave lower', false, shift(-1)), toolButton('Higher', 'An octave higher', false, shift(1))];
	}

	/** Another part or another clip: the keyboard goes to its notes again. */
	reset(): void {
		this.start = undefined;
	}

	private get octaves(): number {
		return this.size.octaves * this.size.rows;
	}

	/** Made again only when other keys are to be shown: one that is held stays under its finger. */
	draw(): void {
		const { model } = this.host.state;
		const { clientWidth, clientHeight } = this.root;
		if (!model || !clientWidth || !clientHeight) return;
		this.size = pianoSize(clientWidth, clientHeight);
		this.start ??= pianoStart(this.pitches(), this.octaves);
		const key = JSON.stringify([this.start, this.size, model.scaleSteps]);
		if (key !== this.drawn) {
			this.drawn = key;
			this.build(this.start);
		}
		this.load(JSON.stringify([key, model.label, model.sound?.name]));
	}

	private build(start: number): void {
		const { octaves, rows } = this.size;
		const scale = scaleClasses(this.host.state.model?.scaleSteps);
		this.releaseAll();
		this.keys.clear();
		// The higher octave is the upper row, as the pads of a drum rack go up.
		const lines = Array.from({ length: rows }, (_, row) => {
			const line = el('div', 'piano-row');
			for (const { pitch, black, left, width } of pianoRow(start + 12 * octaves * (rows - 1 - row), octaves)) {
				const pc = pitch % 12;
				const key = line.appendChild(el('button', `piano-key ${black ? 'black' : 'white'}${scale && !scale.classes.has(pc) ? ' outside' : ''}${scale?.root === pc ? ' root' : ''}`));
				key.dataset.pitch = String(pitch);
				key.setAttribute('aria-label', noteName(pitch));
				key.style.left = `${left}%`;
				key.style.width = `${width}%`;
				if (pc === 0) key.append(el('span', 'piano-name', noteName(pitch)));
				this.keys.set(pitch, [...(this.keys.get(pitch) ?? []), key]);
			}
			return line;
		});
		this.root.replaceChildren(...lines);
		this.lit = new Set();
	}

	/** The samples of the keys in sight come before the first press. */
	private load(key: string): void {
		if (key === this.loaded) return;
		this.loaded = key;
		this.host.post({ type: 'loadKeys', pitches: [...this.keys.keys()].sort((a, b) => a - b) });
	}

	/** The pitches of the clip's own notes. */
	private pitches(): number[] {
		return this.notes().map(({ pitch }) => pitch);
	}

	private notes(): { start: number; length: number; pitch: number }[] {
		const { melody, scaleSteps } = this.host.state.model ?? {};
		if (!melody) return [];
		if (melody.style !== 'degrees') return melody.notes;
		return scaleSteps ? melody.notes.map((note) => ({ ...note, pitch: degreeToMidi(Math.round(note.pitch), scaleSteps) })) : [];
	}

	/** The keys of the notes that play now light up. */
	tick(): void {
		const at = clipPosition(this.host.state);
		const now = new Set(at === undefined ? [] : this.notes().filter(({ start, length }) => at >= start && at < start + length).map(({ pitch }) => Math.round(pitch)));
		for (const pitch of new Set([...this.lit, ...now])) for (const key of this.keys.get(pitch) ?? []) key.classList.toggle('lit', now.has(pitch));
		this.lit = now;
	}

	private move(event: PointerEvent, first = false): void {
		if (first) {
			// The other keys get no events of this finger: it is followed by its place.
			this.root.setPointerCapture(event.pointerId);
			event.preventDefault();
		}
		const key = keyOf(document.elementFromPoint(event.clientX, event.clientY));
		if (key === this.held.get(event.pointerId)) return;
		// Between two keys, or beside them, the last one goes on.
		if (!key || !this.root.contains(key)) return;
		this.release(event.pointerId);
		this.held.set(event.pointerId, key);
		key.classList.add('down');
		this.host.post({ type: 'note', pitch: Number(key.dataset.pitch), on: true });
	}

	private release(pointer: number): void {
		const key = this.held.get(pointer);
		if (!key) return;
		this.held.delete(pointer);
		// Another finger may hold it too.
		if ([...this.held.values()].includes(key)) return;
		key.classList.remove('down');
		this.host.post({ type: 'note', pitch: Number(key.dataset.pitch), on: false });
	}

	/** The view goes, or its keys do. */
	releaseAll(): void {
		for (const pointer of [...this.held.keys()]) this.release(pointer);
	}
}

const keyOf = (target: EventTarget | null): HTMLElement | undefined => (target instanceof Element ? (target.closest<HTMLElement>('.piano-key') ?? undefined) : undefined);
