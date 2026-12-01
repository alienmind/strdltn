// The MIDI button at the right of a Rack's head: where the part's notes go (MIDI out, `.midi('Port').midichan(n)`) and
// which keyboard plays it (MIDI in, `.midiin('Port')`). Lit when the part has either. Every choice is one edit of the
// song, made by the host. The `.midi()` and `.midichan()` calls are one MIDI out card of the model's midi component,
// drawn as a generic card.
import type { FromDevices, RackMidi } from '../../shared/devices.ts';
import { el } from '../../ui/dom.ts';
import { type MenuEntry, showMenuUnder } from '../../ui/menu.ts';
import type { RackComponent } from './types.ts';

const CHANNELS = Array.from({ length: 16 }, (_, i) => i + 1);

/** A MIDI socket seen from the front: the ring, five pins in an arc and the key notch. Our own drawing. */
const MIDI_ICON =
	'<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="7" y="12.2" width="2" height="1.8" fill="currentColor"/><circle cx="4.2" cy="8.2" r="1" fill="currentColor"/><circle cx="5.3" cy="5.3" r="1" fill="currentColor"/><circle cx="8" cy="4.2" r="1" fill="currentColor"/><circle cx="10.7" cy="5.3" r="1" fill="currentColor"/><circle cx="11.8" cy="8.2" r="1" fill="currentColor"/></svg>';

function midiButton(midi: RackMidi | undefined, post: (message: FromDevices) => void): HTMLElement {
	const lit = !!(midi?.out || midi?.in);
	const button = el('button', `head-btn rack-midi${lit ? ' on' : ''}`);
	button.innerHTML = MIDI_ICON;
	const out = midi?.out ? `out to ${midi.out.port || 'the first output'} channel ${midi.out.channel}` : 'no MIDI out';
	const input = midi?.in ? `played by ${midi.in}` : 'no MIDI in';
	button.title = `MIDI of this part: ${out}, ${input}. Click to choose`;
	button.addEventListener('click', () => showMenuUnder(button.getBoundingClientRect(), entries(midi, post, button), 'start', 'rack-midi-menu'));
	return button;
}

function entries(midi: RackMidi | undefined, post: (message: FromDevices) => void, button: HTMLElement): MenuEntry[] {
	const mark = (on: boolean, label: string) => `${on ? '* ' : '  '}${label}`;
	const outputs = midi?.outputs ?? [];
	const inputs = midi?.inputs ?? [];
	const list: MenuEntry[] = [{ heading: 'MIDI out: the notes go to a device, not to the speakers' }];
	list.push({ label: mark(!midi?.out, 'None'), run: () => post({ type: 'rackMidiOut' }) });
	for (const port of outputs) list.push({ label: mark(midi?.out?.port === port, port), run: () => post({ type: 'rackMidiOut', port }) });
	if (midi?.out) {
		const current = midi.out;
		list.push({ label: `  Channel ${current.channel}...`, run: () => showMenuUnder(button.getBoundingClientRect(), CHANNELS.map((channel) => ({ label: mark(channel === current.channel, `Channel ${channel}`), run: () => post({ type: 'rackMidiOut', port: current.port, channel }) })), 'start', 'rack-midi-menu') });
	}
	list.push('separator', { heading: 'MIDI in: a keyboard plays the part, its own notes go off' });
	list.push({ label: mark(!midi?.in, 'Off'), run: () => post({ type: 'rackMidiIn' }) });
	for (const port of inputs) list.push({ label: mark(midi?.in === port, port), run: () => post({ type: 'rackMidiIn', port }) });
	if (midi?.missing) list.push('separator', { heading: 'MIDI support is not installed' }, { label: '  Download MIDI support...', run: () => post({ type: 'rackMidiDownload' }) });
	else if (!outputs.length && !inputs.length) list.push('separator', { heading: 'No MIDI ports found. Hardware MIDI needs desktop VS Code' });
	return list;
}

export const midi: RackComponent = {
	method: 'midi',
	claims: [],
	head: (ctx) => midiButton(ctx.view.midi, (message) => ctx.post(message)),
};
