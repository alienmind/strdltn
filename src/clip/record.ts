// Record into a clip: arm, a bar of count-in from the next bar line, then the clip's length is recorded from the MIDI
// input chosen in Music Controls (or the computer keyboard: A W S E D F T G Y H U J K, Z and X for the octave) while the
// song plays. Overdub and the input are the machine's, in Music Controls; the arm is this part's, here. The host keeps
// the takes and writes them; this bar shows the count-in and what was heard.
import { keyPitch } from '../shared/midiRecord.ts';
import { el } from '../ui/dom.ts';
import { captureButton } from '../ui/padGrid.ts';
import { type ClipHost, isArmed } from './state.ts';

export class RecordBar {
	readonly root = el('div', 'toolbar rec-tools');
	private readonly recButton = this.root.appendChild(el('button', 'tool rec', 'Rec'));
	private readonly capture = this.root.appendChild(captureButton(() => this.host.post({ type: 'capture' })));
	private readonly status = this.root.appendChild(el('span', 'rec-status tabular'));
	/** Keys held down, with the pitch each one plays. */
	private readonly down = new Map<string, number>();
	private readonly listeners: [string, (event: Event) => void][] = [];

	/** `snap`: the steps a bar a recording is snapped to, the piano roll's snap or the step count. */
	constructor(
		private readonly host: ClipHost,
		private readonly snap: () => number,
	) {
		this.recButton.title = 'Record this part: a bar of count-in, then the clip is recorded from the input and with the Overdub of Music Controls while the song plays. Click again, or Stop, to end and write.';
		this.recButton.addEventListener('click', () => {
			if (host.state.model) host.post({ type: 'record', on: !isArmed(host.state), snap: this.snap() });
		});
		this.listen('keydown', (event) => this.keyDown(event as KeyboardEvent));
		this.listen('keyup', (event) => this.keyUp(event as KeyboardEvent));
		this.listen('blur', () => this.releaseAll());
	}

	private listen(type: string, handler: (event: Event) => void): void {
		window.addEventListener(type, handler);
		this.listeners.push([type, handler]);
	}

	dispose(): void {
		this.releaseAll();
		for (const [type, handler] of this.listeners) window.removeEventListener(type, handler);
	}

	draw(): void {
		const { state } = this.host;
		const record = state.record;
		const armed = isArmed(state);
		this.capture.hidden = state.model?.kind !== 'drums';
		this.capture.disabled = !state.model?.editable;
		this.recButton.disabled = !state.model?.editable && !armed;
		this.recButton.classList.toggle('armed', armed);
		this.recButton.classList.toggle('recording', record.phase === 'recording');
		this.recButton.textContent = record.phase === 'recording' ? 'Stop' : armed ? 'Armed' : 'Rec';
		this.status.textContent = this.statusText();
		this.status.classList.toggle('counting', record.phase === 'countIn');
		this.status.classList.toggle('live', record.phase === 'recording');
	}

	private statusText(): string {
		const record = this.host.state.record;
		const keys = `keys octave ${record.octave >= 0 ? '+' : ''}${record.octave} (Z/X)${record.overdub ? ', overdub' : ''}`;
		if (record.phase === 'waiting') return record.beats === undefined ? 'armed: waiting for the song' : `armed: count-in in ${Math.max(1, record.beats - 4)} beats`;
		if (record.phase === 'countIn') return `count-in ${record.beats ?? ''}`;
		if (record.phase === 'recording') return `rec ${Math.round((record.progress ?? 0) * 100)}%, ${record.notes.length + record.hits.length} heard, ${keys}`;
		return record.result ?? '';
	}

	/** The computer keyboard plays notes while a recording is armed. Key repeat and keys with a modifier play nothing. */
	private keyDown(event: KeyboardEvent): void {
		const { state } = this.host;
		if (!state.model || event.ctrlKey || event.metaKey || event.altKey) return;
		if (!isArmed(state)) return;
		const key = event.key.toLowerCase();
		if (key === 'z' || key === 'x') {
			this.host.post({ type: 'octave', octave: Math.max(-4, Math.min(4, state.record.octave + (key === 'z' ? -1 : 1))) });
			event.preventDefault();
			return;
		}
		if (event.repeat || this.down.has(key)) return;
		const pitch = keyPitch(key, state.record.octave, state.model.kind);
		if (pitch === undefined) return;
		this.down.set(key, pitch);
		this.host.post({ type: 'key', pitch, on: true });
		event.preventDefault();
	}

	private keyUp(event: KeyboardEvent): void {
		const key = event.key.toLowerCase();
		const pitch = this.down.get(key);
		if (pitch === undefined) return;
		this.down.delete(key);
		this.host.post({ type: 'key', pitch, on: false });
	}

	private releaseAll(): void {
		for (const pitch of this.down.values()) this.host.post({ type: 'key', pitch, on: false });
		this.down.clear();
	}
}
