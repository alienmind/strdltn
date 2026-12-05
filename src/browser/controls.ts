// Music Controls in the top Controls pane: the transport pill with Undo, Redo and the MIDI map buttons
// (transportPill.ts), the live BAR / BEAT counter (beatHud.ts), the song's length in bars, the BPM with Tap Tempo
// (bpmControl.ts), the Quantization menu (quantizeControl.ts), the active-song status dot, the scale and the record
// input. The song's sections are in the Arrangement of the song tab (src/arrangement/).
import type { ControlsState, FromControls } from '../shared/controls.ts';
import './controls.css';
import { el } from '../ui/dom.ts';
import { createBeatHud } from './beatHud.ts';
import { createBpmControl } from './bpmControl.ts';
import { createQuantizeControl } from './quantizeControl.ts';
import { createRecordControl } from './recordControls.ts';
import { createLengthControl } from './songLength.ts';
import { createScaleControl } from './songScale.ts';
import { createTransportRow } from './transportPill.ts';

/** The status row: a dot that says playing, stopped or an error, and the song the controls act on. */
function createStatus(into: HTMLElement): (state: ControlsState) => void {
	const row = into.appendChild(el('div', 'controls-status'));
	const dot = row.appendChild(el('span', 'status-dot'));
	const song = row.appendChild(el('span', 'song'));
	return (next) => {
		dot.className = `status-dot ${next.recording || next.error ? 'err' : next.playing ? 'play' : 'idle'}`;
		dot.title = next.recording ? 'Recording' : next.error ? 'Error in code' : next.playing ? 'Playing' : 'Stopped';
		song.textContent = next.song ?? 'No song';
		song.title = next.song ? `Play, Stop and BPM act on ${next.song}, the song the Faders view shows` : 'Open a .strudel file';
	};
}

/**
 * Builds the Transport HUD once and returns how to update it. Updated in place, never rebuilt,
 * so typing or dragging BPM is never interrupted by incoming clock ticks.
 */
export function createControls(into: HTMLElement, post: (message: FromControls) => void): (state: ControlsState) => void {
	let state: ControlsState = { known: false, playing: false };
	const current = () => state;
	const row = into.appendChild(el('div', 'controls'));
	const table = row.appendChild(el('div', 'controls-table'));
	const showTransport = createTransportRow(table, post, current);
	const hud = table.appendChild(el('div', 'controls-hud'));
	const showBeat = createBeatHud(hud);
	const showLength = createLengthControl(hud, post);
	const showTempo = createBpmControl(hud, post, current);
	// In the transport's row: a narrow side bar keeps it beside the pill (controls.css).
	const showQuantize = createQuantizeControl(table.querySelector<HTMLElement>('.controls-transport') ?? hud, post);
	const showStatus = createStatus(row);
	const showScale = createScaleControl(row, post);
	const showRecord = createRecordControl(row, post);
	return (next) => {
		state = next;
		showTransport(next);
		showStatus(next);
		showTempo();
		showScale(next.scale, next.known);
		showRecord(next);
		showLength(next);
		showQuantize(next);
		showBeat(next);
	};
}
