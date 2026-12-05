// The first row of Music Controls: the recessed transport pill (Play, Stop, Record, Record automation, Re-enable,
// Render, Render .mid), then Undo and Redo, and the two MIDI mapping buttons.
import type { ControlsState, FromControls } from '../shared/controls.ts';
import { el } from '../ui/dom.ts';
import { showMenuUnder } from '../ui/menu.ts';

const svg = (body: string) => `<svg viewBox="0 0 16 16" width="15" height="15">${body}</svg>`;

function iconButton(parent: HTMLElement, className: string, title: string, icon: string): HTMLButtonElement {
	const button = parent.appendChild(el('button', className));
	button.title = title;
	button.innerHTML = svg(icon);
	return button;
}

const ICONS = {
	play: '<path d="M4 2.5v11l9-5.5z" fill="currentColor"/>',
	stop: '<rect x="3" y="3" width="10" height="10" fill="currentColor"/>',
	record: '<circle cx="8" cy="8" r="5" fill="currentColor"/>',
	automation: '<circle cx="8" cy="8" r="4.5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
	reenable:
		'<path d="M3.5 8a4.5 4.5 0 1 0 1.4-3.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M4.6 2.2v2.8h2.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
	render: '<path d="M8 2v8M4.5 6.5 8 10l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 13h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
	renderMidi:
		'<path d="M10.5 2.5v8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M10.5 2.5 13.5 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="8" cy="11" r="2.6" fill="currentColor"/>',
	undo: '<path d="M4.5 6.5h5a3.5 3.5 0 1 1 0 7H7M4.5 6.5 7 4M4.5 6.5 7 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
	redo: '<path d="M11.5 6.5h-5a3.5 3.5 0 1 0 0 7H9M11.5 6.5 9 4M11.5 6.5 9 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
};

/** The pill's buttons, and how they show a state. */
function transportButtons(pill: HTMLElement, post: (message: FromControls) => void): (state: ControlsState) => void {
	const play = iconButton(pill, 'play', 'Play / update (Ctrl+Enter in the editor)', ICONS.play);
	play.addEventListener('click', () => post({ type: 'transport', action: 'play' }));
	iconButton(pill, 'stop', 'Stop (Ctrl+.)', ICONS.stop).addEventListener('click', () => post({ type: 'transport', action: 'stop' }));
	const record = iconButton(pill, 'record', 'Record: play and record what you hear into a .wav and .mp3 next to the song. Click again or Stop to end', ICONS.record);
	record.addEventListener('click', () => post({ type: 'transport', action: 'record' }));
	const automation = iconButton(pill, 'record automation', 'Record automation: while the song plays, every move of a slider (in the code, a fader, a MIDI knob) is written into the song as an arrange() curve', ICONS.automation);
	automation.addEventListener('click', () => post({ type: 'automation', action: 'record' }));
	const reenable = iconButton(pill, 'reenable', 'Re-enable automation: a slider moved by hand turned its lane off. Click to let the lanes play again', ICONS.reenable);
	reenable.disabled = true;
	reenable.addEventListener('click', () => post({ type: 'automation', action: 'reenable' }));
	const render = iconButton(pill, 'render', 'Render audio', ICONS.render);
	render.addEventListener('click', () => post({ type: 'transport', action: 'render' }));
	const renderMidi = iconButton(pill, 'render-midi', 'Render .mid: the whole song as a MIDI file next to it (one track a part). One part: Render part .mid in its clip editor', ICONS.renderMidi);
	renderMidi.addEventListener('click', () => post({ type: 'transport', action: 'renderMidi' }));
	return (state) => {
		play.classList.toggle('on', state.playing);
		record.classList.toggle('on', !!state.recording);
		automation.classList.toggle('on', !!state.automation?.armed);
		reenable.disabled = !state.automation?.overridden;
		reenable.classList.toggle('lit', !!state.automation?.overridden);
		render.classList.toggle('busy', !!state.rendering);
		render.disabled = !!state.rendering;
		render.title = state.rendering ? 'Rendering...' : 'Render audio';
	};
}

/** The block at the right: Undo and Redo, then the two MIDI mapping buttons, one under the other. */
function utilityButtons(utils: HTMLElement, post: (message: FromControls) => void, state: () => ControlsState): (state: ControlsState) => void {
	const history = utils.appendChild(el('div', 'history'));
	const undo = iconButton(history, 'undo', 'Undo last edit to the song', ICONS.undo);
	undo.disabled = true;
	undo.addEventListener('click', () => post({ type: 'transport', action: 'undo' }));
	const redo = iconButton(history, 'redo', 'Redo edit to the song', ICONS.redo);
	redo.disabled = true;
	redo.addEventListener('click', () => post({ type: 'transport', action: 'redo' }));
	const midiMap = utils.appendChild(el('button', 'word-btn map-btn', 'MIDI MAP'));
	midiMap.addEventListener('click', () => post({ type: 'midiMap', on: !state().midiMap }));
	const mappings = utils.appendChild(el('button', 'word-btn mappings-btn', 'MAPPINGS'));
	mappings.title = 'The MIDI mappings of the song: every knob of a controller and what it moves. Right-click: remove them all';
	mappings.addEventListener('click', () => post({ type: 'midiMapMenu', action: 'list' }));
	mappings.addEventListener('contextmenu', (event) => {
		event.preventDefault();
		showMenuUnder(mappings.getBoundingClientRect(), [{ label: 'Remove every MIDI knob mapping', run: () => post({ type: 'midiMapMenu', action: 'clear' }) }], 'end');
	});
	return (next) => {
		undo.disabled = !next.canUndo;
		redo.disabled = !next.canRedo;
		midiMap.classList.toggle('on', !!next.midiMap);
		midiMap.title = next.midiMap
			? 'MIDI map mode: click a knob of a Rack in Devices or a fader in Faders, then move a knob of your MIDI controller. Click MIDI MAP or press Escape to end'
			: 'MIDI map mode: map knobs of the Racks and the faders to knobs of a MIDI controller';
	};
}

/** Builds the row once into `table` and returns how to show a new state. `state` is the state shown now. */
export function createTransportRow(table: HTMLElement, post: (message: FromControls) => void, state: () => ControlsState): (state: ControlsState) => void {
	const row = table.appendChild(el('div', 'controls-transport'));
	const showButtons = transportButtons(row.appendChild(el('div', 'transport-pill')), post);
	const showUtils = utilityButtons(row.appendChild(el('div', 'transport-utils')), post, state);
	return (next) => {
		showButtons(next);
		showUtils(next);
	};
}
