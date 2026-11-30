// The Scale button of the piano roll's toolbar, as Live's Scale mode. Lit while the part writes degrees of a scale. A
// click on the lit button writes note names again; a click on the dark one opens a menu: the song's scale first, then
// a root and its modes. The host converts the part's string (src/shared/scaleLock.ts).
import { SCALE_MODES } from '../shared/pianoroll.ts';
import { SCALE_ROOTS, scaleLabel, scaleValue } from '../shared/songScale.ts';
import { type MenuEntry, showMenuUnder } from '../ui/menu.ts';
import { type ClipHost, toolButton } from './state.ts';

export function scaleButton(host: ClipHost): HTMLButtonElement {
	const model = host.state.model;
	const on = model?.melody?.style === 'degrees';
	const scale = model?.scale ? scaleLabel(model.scale) : 'no scale';
	const tip = on
		? `Scale lock on: the part writes degrees of ${scale}${model?.followsSong ? ' (the song scale)' : ''}. Click to write note names again`
		: 'Scale lock: write the notes as degrees of a scale, so the rows are the scale and a moved note stays in it';
	const button = toolButton('Scale', tip, on, () => {
		if (on) return host.post({ type: 'scaleLock' });
		showMenuUnder(button.getBoundingClientRect(), rootEntries(host, button), 'start', 'clip-scale-menu');
	}, !model?.editable);
	return button;
}

function rootEntries(host: ClipHost, button: HTMLElement): MenuEntry[] {
	const song = host.state.model?.songScale;
	const entries: MenuEntry[] = [];
	if (song) entries.push({ label: `Song scale: ${scaleLabel(song)}`, run: () => host.post({ type: 'scaleLock', scale: song, follow: true }) }, 'separator');
	entries.push({ heading: 'Root' });
	for (const root of SCALE_ROOTS) {
		const label = `${root.charAt(0).toUpperCase()}${root.slice(1)}...`;
		entries.push({ label, run: () => showMenuUnder(button.getBoundingClientRect(), modeEntries(host, root), 'start', 'clip-scale-menu') });
	}
	return entries;
}

function modeEntries(host: ClipHost, root: string): MenuEntry[] {
	return [{ heading: `${root.charAt(0).toUpperCase()}${root.slice(1)}` }, ...SCALE_MODES.map((mode) => ({ label: mode, run: () => host.post({ type: 'scaleLock', scale: scaleValue(root, mode) }) }))];
}
