// Record into a clip: arm, a bar of count-in from the next bar line, then the clip's length is recorded from the MIDI
// inputs (or the computer keyboard: A W S E D F T G Y H U J K, Z and X for the octave) while the song plays. The host
// keeps the takes and writes them; this bar shows the count-in and what was heard. Built once and updated in place: the
// host sends the state up to 20 times a second, and a select that is built again closes while it is open.
import { keyPitch } from '../shared/midiRecord.ts';
import { el } from '../ui/dom.ts';
import { type ClipHost, isArmed } from './state.ts';

export class RecordBar {
	readonly root = el('div', 'toolbar rec-tools');
	private readonly recButton = this.root.appendChild(el('button', 'tool rec', 'Rec'));
	private readonly overdubButton = this.root.appendChild(el('button', 'tool', 'Overdub'));
	private readonly inputSelect = this.root.appendChild(el('select', 'input'));
	private readonly status = this.root.appendChild(el('span', 'rec-status tabular'));
	private readonly midiButton = this.root.appendChild(el('button', 'tool', 'Render .mid'));
	/** Keys held down, with the pitch each one plays. */
	private readonly down = new Map<string, number>();
	private readonly listeners: [string, (event: Event) => void][] = [];

	/** `snap`: the steps a bar a recording is snapped to, the piano roll's snap or the step count. */
	constructor(
		private readonly host: ClipHost,
		private readonly snap: () => number,
	) {
		this.recButton.title = 'Record: a bar of count-in, then the clip is recorded from MIDI or the computer keyboard while the song plays. Click again to stop and write.';
		this.overdubButton.title = 'Off: the recording replaces the clip. On: it is added to what is there.';
		this.inputSelect.title = 'Which MIDI input to record. The computer keyboard always plays while armed.';
		this.midiButton.title = 'Write this part to a MIDI file next to the song';
		const record = () => host.state.record;
		this.recButton.addEventListener('click', () => {
			if (host.state.model) host.post({ type: 'record', on: !isArmed(host.state), overdub: record().overdub, input: record().input, snap: this.snap() });
		});
		this.overdubButton.addEventListener('click', () => host.post({ type: 'recordOptions', overdub: !record().overdub, input: record().input }));
		this.inputSelect.addEventListener('change', () => host.post({ type: 'recordOptions', overdub: record().overdub, input: this.inputSelect.value }));
		this.midiButton.addEventListener('click', () => host.post({ type: 'renderMidi' }));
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
		this.recButton.disabled = !state.model?.editable && !armed;
		this.recButton.classList.toggle('armed', armed);
		this.recButton.classList.toggle('recording', record.phase === 'recording');
		this.recButton.textContent = record.phase === 'recording' ? 'Stop' : armed ? 'Armed' : 'Rec';
		this.overdubButton.classList.toggle('on', record.overdub);
		const options = [['all', 'All MIDI inputs'], ['keys', 'Computer keyboard'], ...record.inputs.map((name) => [name, name])] as const;
		const select = this.inputSelect;
		if (select.options.length !== options.length || options.some(([value], i) => select.options[i]?.value !== value)) {
			select.replaceChildren(...options.map(([value, label]) => Object.assign(el('option', '', label), { value })));
		}
		select.value = record.input;
		this.status.textContent = this.statusText();
		this.status.classList.toggle('counting', record.phase === 'countIn');
		this.status.classList.toggle('live', record.phase === 'recording');
	}

	private statusText(): string {
		const record = this.host.state.record;
		const keys = `keys octave ${record.octave >= 0 ? '+' : ''}${record.octave} (Z/X)`;
		if (record.phase === 'waiting') return record.beats === undefined ? 'armed: waiting for the song' : `armed: count-in in ${Math.max(1, record.beats - 4)} beats`;
		if (record.phase === 'countIn') return `count-in ${record.beats ?? ''}`;
		if (record.phase === 'recording') return `rec ${Math.round((record.progress ?? 0) * 100)}%, ${record.notes.length + record.hits.length} heard, ${keys}`;
		return record.result ?? '';
	}

	/** The computer keyboard plays notes while a recording is armed. Key repeat and keys with a modifier play nothing. */
	private keyDown(event: KeyboardEvent): void {
		const { state } = this.host;
		if (!state.model || event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement | null)?.tagName === 'SELECT') return;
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
