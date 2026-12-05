// The recording row of Music Controls: which input a recording into a clip takes and whether it overdubs, one setting
// for the machine (src/extension/machine.ts), and the clip armed now. A clip is armed in its own editor (Rec), as a
// track is armed in Live; Stop here ends the take.
import type { ControlsState, FromControls } from '../shared/controls.ts';
import { el } from '../ui/dom.ts';
import './songScale.css';

/** Builds the row once and returns how to show a new state. A select built again would close while open. */
export function createRecordControl(into: HTMLElement, post: (message: FromControls) => void): (state: ControlsState) => void {
	const row = into.appendChild(el('div', 'controls-scale controls-rec'));
	const label = row.appendChild(el('span', 'scale-label', 'Rec in'));
	label.title = 'How a clip is recorded, for every clip editor: arm a part with Rec in its editor, Stop here ends the take';
	const input = row.appendChild(el('select', 'scale-mode rec-input'));
	input.title = 'The input a recording into a clip takes. The computer keyboard always plays while a clip is armed';
	input.addEventListener('change', () => post({ type: 'recordInput', input: input.value }));
	const overdub = row.appendChild(el('button', 'word-btn rec-overdub', 'OVR'));
	overdub.addEventListener('click', () => post({ type: 'overdub', on: !overdub.classList.contains('on') }));
	const armed = into.appendChild(el('div', 'rec-armed'));
	return (state) => {
		const options = [['all', 'All MIDI inputs'], ['keys', 'Computer keyboard'], ...(state.recordInputs ?? []).map((name) => [name, name])];
		if (input.options.length !== options.length || options.some(([value], i) => input.options[i]?.value !== value)) {
			input.replaceChildren(...options.map(([value, text]) => Object.assign(el('option', '', text), { value })));
		}
		input.value = state.recordInput ?? 'all';
		overdub.classList.toggle('on', !!state.overdub);
		overdub.title = state.overdub ? 'Overdub ON: a recording is added to what the clip has. Click to replace instead' : 'Overdub OFF: a recording replaces the clip. Click to add to it instead';
		armed.hidden = !state.armed;
		armed.textContent = state.armed ? `Armed ${state.armed}` : '';
	};
}
