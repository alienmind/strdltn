// The buttons of the strip that play, record, undo, map and render. Each function builds one group once and returns how to
// show a new state, so the strip can put a group in the row or in its menu.
import type { ControlsState, FromControls } from '../shared/controls.ts';
import { el } from '../ui/dom.ts';
import { showMenuUnder } from '../ui/menu.ts';

type Post = (message: FromControls) => void;
type Show = (state: ControlsState) => void;

const svg = (body: string) => `<svg viewBox="0 0 16 16" width="15" height="15">${body}</svg>`;

export function iconButton(parent: HTMLElement, className: string, title: string, icon: keyof typeof ICONS): HTMLButtonElement {
	const button = parent.appendChild(el('button', className));
	button.title = title;
	button.setAttribute('aria-label', title.split(/[:(]/)[0]!.trim());
	button.innerHTML = svg(ICONS[icon]);
	return button;
}

const ICONS = {
	menu: '<path d="M2 4.5h12M2 11.5h12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="10.5" cy="4.5" r="2" fill="currentColor"/><circle cx="5.5" cy="11.5" r="2" fill="currentColor"/>',
	session: '<path d="M2 2h5v5H2zM9 9h5v5H9z" fill="currentColor"/><path d="M9.6 2.6h3.8v3.8H9.6zM2.6 9.6h3.8v3.8H2.6z" fill="none" stroke="currentColor" stroke-width="1.2"/>',
	arrangement: '<path d="M2 2.5h7v3H2zM6 6.5h8v3H6zM2 10.5h5v3H2z" fill="currentColor"/>',
	code: '<path d="M5 4 1.5 8 5 12M11 4l3.5 4-3.5 4M9.3 3 6.7 13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
	play: '<path d="M4 2.5v11l9-5.5z" fill="currentColor"/>',
	stop: '<rect x="3" y="3" width="10" height="10" fill="currentColor"/>',
	record: '<circle cx="8" cy="8" r="5" fill="currentColor"/>',
	automation: '<circle cx="8" cy="8" r="4.5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
	reenable:
		'<path d="M3.5 8a4.5 4.5 0 1 0 1.4-3.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M4.6 2.2v2.8h2.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
	undo: '<path d="M4.5 6.5h5a3.5 3.5 0 1 1 0 7H7M4.5 6.5 7 4M4.5 6.5 7 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
	redo: '<path d="M11.5 6.5h-5a3.5 3.5 0 1 0 0 7H9M11.5 6.5 9 4M11.5 6.5 9 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
};

export function playButtons(into: HTMLElement, post: Post): Show {
	const play = iconButton(into, 'play', 'Play / update (Ctrl+Enter)', 'play');
	play.addEventListener('click', () => post({ type: 'transport', action: 'play' }));
	iconButton(into, 'stop', 'Stop (Ctrl+.)', 'stop').addEventListener('click', () => post({ type: 'transport', action: 'stop' }));
	return (state) => {
		play.classList.toggle('on', state.playing);
		play.setAttribute('aria-pressed', String(state.playing));
	};
}

export function recordButton(into: HTMLElement, post: Post): Show {
	const record = iconButton(into, 'record', 'Record: play and record what you hear into a .wav and .mp3 next to the song. Click again or Stop to end', 'record');
	record.addEventListener('click', () => post({ type: 'transport', action: 'record' }));
	return (state) => {
		record.classList.toggle('on', !!state.recording);
		record.setAttribute('aria-pressed', String(!!state.recording));
	};
}

export function automationButtons(into: HTMLElement, post: Post): Show {
	const automation = iconButton(into, 'record automation', 'Record automation: while the song plays, every move of a slider (in the code, a fader, a MIDI knob) is written into the song as an arrange() curve', 'automation');
	automation.addEventListener('click', () => post({ type: 'automation', action: 'record' }));
	const reenable = iconButton(into, 'reenable', 'Re-enable automation: a slider moved by hand turned its lane off. Click to let the lanes play again', 'reenable');
	reenable.disabled = true;
	reenable.addEventListener('click', () => post({ type: 'automation', action: 'reenable' }));
	return (state) => {
		automation.classList.toggle('on', !!state.automation?.armed);
		automation.setAttribute('aria-pressed', String(!!state.automation?.armed));
		reenable.disabled = !state.automation?.overridden;
		reenable.classList.toggle('lit', !!state.automation?.overridden);
	};
}

export function historyButtons(into: HTMLElement, post: Post): Show {
	const undo = iconButton(into, 'undo', 'Undo last edit to the song', 'undo');
	undo.addEventListener('click', () => post({ type: 'transport', action: 'undo' }));
	const redo = iconButton(into, 'redo', 'Redo edit to the song', 'redo');
	redo.addEventListener('click', () => post({ type: 'transport', action: 'redo' }));
	const show: Show = (state) => {
		undo.disabled = !state.canUndo;
		redo.disabled = !state.canRedo;
	};
	show({ known: false, playing: false });
	return show;
}

/** Both write a file next to the song. */
export function renderButtons(into: HTMLElement, post: Post): Show {
	const word = (name: string, label: string, title: string, action: 'render' | 'renderMidi') => {
		const button = into.appendChild(el('button', `word-btn ${name}`, label));
		button.title = title;
		button.addEventListener('click', () => post({ type: 'transport', action }));
		return button;
	};
	const render = word('render', 'AUDIO', '', 'render');
	word('render-midi', 'MIDI FILE', 'Render .mid: the whole song as a MIDI file next to it (one track a part). One part: Render part .mid in its clip editor', 'renderMidi');
	return (state) => {
		render.classList.toggle('busy', !!state.rendering);
		render.disabled = !!state.rendering;
		render.title = state.rendering ? 'Rendering...' : 'Render audio: the whole song as a .wav and .mp3 next to it';
	};
}

export function midiButtons(into: HTMLElement, post: Post): Show {
	let on = false;
	const midiMap = into.appendChild(el('button', 'word-btn map-btn', 'MIDI MAP'));
	midiMap.addEventListener('click', () => post({ type: 'midiMap', on: !on }));
	const mappings = into.appendChild(el('button', 'word-btn mappings-btn', 'MAPPINGS'));
	mappings.title = 'The MIDI mappings of the song: every knob of a controller and what it moves. Right-click: remove them all';
	mappings.addEventListener('click', () => post({ type: 'midiMapMenu', action: 'list' }));
	mappings.addEventListener('contextmenu', (event) => {
		event.preventDefault();
		showMenuUnder(mappings.getBoundingClientRect(), [{ label: 'Remove every MIDI knob mapping', run: () => post({ type: 'midiMapMenu', action: 'clear' }) }], 'end');
	});
	return (state) => {
		on = !!state.midiMap;
		midiMap.classList.toggle('on', on);
		midiMap.setAttribute('aria-pressed', String(on));
		midiMap.title = on
			? 'MIDI map mode: click a knob of a Rack in Devices or a fader in Faders, then move a knob of your MIDI controller. Click MIDI MAP or press Escape to end'
			: 'MIDI map mode: map knobs of the Racks and the faders to knobs of a MIDI controller';
	};
}
