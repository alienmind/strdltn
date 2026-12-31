// The Mixer: one strip per chain, as in Live's Session view, the sliders as faders and the sidechain as cables. The host
// sends the model it read from the code and which parts are in sight (the editor's cursor or selection); this page
// draws the Master and the strips in sight, and keeps which strips are unfolded. A fader changes the
// sound at once and the number in the code after a moment; M, S, G, the scope boxes and the cables are edits the host
// carries out. Play, Stop, BPM and MAP are in Music Controls (src/strip/strip.ts).
import './mixer.css';
import type { MixerChain, MixerModel, MixerSlider, StackGroup, StackMember } from '../shared/chains.ts';
import type { ClockSnapshot } from '../shared/controls.ts';
import type { LfoInCode } from '../shared/lfo.ts';
import type { BusCall } from '../shared/songParts.ts';
import type { ToMixer } from '../shared/mixer.ts';
import { isMemberSoloed } from '../shared/memberSolo.ts';
import { must } from '../shared/must.ts';
import { busButton, formatValue } from './bus.ts';
import { CableDrag } from './cableDrag.ts';
import { backPlate, ChainStrip } from './chainStrip.ts';
import { ColorPopover } from './colorPopover.ts';
import { chainOfLabel, StripLevels } from './levels.ts';
import { listenForDrops } from './stripDrop.ts';
import { type CableSpec, CableLayer, jack, jackSymbols } from './cables.ts';
import { Turn, TURN_ICON } from './turn.ts';
import { el } from '../ui/dom.ts';
import { foldButton } from '../ui/fold.ts';
import { showMenu } from '../ui/menu.ts';
import { post, vscode } from './dom.ts';
import { MASTER, masterStrip } from './master.ts';
import { listenForMidiMap } from './midiMap.ts';
import { Meters } from './meters.ts';
import { openLfo } from '../ui/lfoDrawer.ts';
import { MacroBar } from './perform.ts';
import { PumpScopes } from './scopes.ts';
import { StripButtons } from './stripButtons.ts';
import { faderInput, showValue, typeValue } from './faderParts.ts';
import { allOpen, foldTargets } from '../shared/fadersSight.ts';
import type { FadersExtra } from '../shared/fadersView.ts';

interface Saved {
	/** Strips unfolded, by name. A name, not an index: a chain added above must not unfold another. */
	unfolded: string[];
	/** Stack groups unfolded, by the part's name, and member strips unfolded, as `<part>/<member index>`. */
	groups?: string[];
}
const saved = (vscode.getState() as Saved | undefined) ?? { unfolded: [] };
const unfolded = new Set(saved.unfolded);
const openGroups = new Set(saved.groups ?? []);
const keep = () => vscode.setState({ unfolded: [...unfolded], groups: [...openGroups] } satisfies Saved);

const app = document.getElementById('app')!;
app.insertAdjacentHTML('beforeend', jackSymbols());
const bar = app.appendChild(el('div', 'bar'));
/** Turns the strips over: their faders in front, the jacks and the cables behind. */
const turnButton = bar.appendChild(el('button', 'turn'));
turnButton.innerHTML = TURN_ICON;
turnButton.addEventListener('click', () => post({ type: 'turn' }));
const songName = bar.appendChild(el('span', 'song'));
const staleNote = bar.appendChild(el('span', 'stale', 'code does not parse, showing the last good state'));
bar.appendChild(el('span', 'spacer'));
/** The parts whose strips are shown, by index: those the editor's cursor or selection touches (`sight` from the host). */
const sight = new Set<number>();
const names = () => model?.chains.map((chain) => chain.name) ?? [];
// Expand all and Collapse all, as on a Rack of the Devices view: the strips shown unfold or fold, hidden ones keep theirs.
const foldAll = (open: boolean) => {
	for (const name of foldTargets(names(), [...sight], MASTER)) {
		if (open) unfolded.add(name);
		else unfolded.delete(name);
	}
	keep();
	draw();
};
// The actions of the view's title bar (src/extension/mixerTitle.ts): the page says which apply, the host shows those.
const postTitle = () =>
	post({
		type: 'title',
		canFold: sight.size > 0,
		allOpen: allOpen(names(), [...sight], unfolded),
		canSaveColors: !!model?.chains.some((c) => !c.colorExplicit),
	});
const main = app.appendChild(el('div', 'main'));
const strips = main.appendChild(el('div', 'strips'));
const cables = new CableLayer(strips);
const turn = new Turn(strips);
const meters = new Meters((label) => chainOfLabel(model, label));
const pumpScopes = new PumpScopes();
const setMidiMap = listenForMidiMap(strips);
const stripButtons = new StripButtons();
// The Macro bar under the toolbar: 8 macro knobs, 8 snapshot slots and Morph.
const macroBar: MacroBar = new MacroBar({ strips, changed: () => macroBar.decorate(strips) });
app.insertBefore(macroBar.root, main);
// Dragging a synth, firmware, drum or sample from the Browser onto the Mixer appends a new `$name:` strip to the song.
listenForDrops(strips);
const colors = new ColorPopover();
const cableDrag = new CableDrag(strips, cables, { model: () => model, error: () => error, hold: () => (dragging = true) });
const chainStrip = new ChainStrip({
	meters,
	pumpScopes,
	cables,
	cableDrag,
	buttons: stripButtons,
	colors,
	song: () => song,
	gainText: (chain) => gains[chain],
	scopesShown: () => scopesShown,
	lfos: () => lfos,
	cycle: () => cycleNow(),
	isOpen: (name) => unfolded.has(name),
	setOpen: (name, open) => setFold(unfolded, name, open),
	fader: (slider, chain, metered) => fader(slider, chain, metered),
});
const levels = new StripLevels({ meters, cables, pumpScopes, model: () => model });

let song: string | undefined;
/** The slider waiting for a CC (its knob button is red), by where its number starts. */
let learningFrom: number | undefined;
/** Knobs that wait for pickup: where they are, in slider units, by where the slider's number starts. */
const ghosts = new Map<number, number>();
let model: MixerModel | undefined;
/** The speaker guard, drawn on the Master strip. */
let limiter = false;
let error: string | undefined;
/** The LFOs of the song, sent with the model: a chip each on its part's strip. */
let lfos: LfoInCode[] = [];
/** The bus effects of each stack part, by chain index. */
let buses: Record<number, BusCall[]> = {};
/** The gain a part writes in its code, by chain index, for a part without a slider on it. */
let gains: Record<number, string> = {};
/** `strdltn.faders.scopes`: each strip has its scope. */
let scopesShown = false;
/** The engine's clock of the song in front: the LFO drawer's playhead. */
let clock: ClockSnapshot | undefined;
const cycleNow = () => clock && clock.cycle + ((Date.now() - clock.at) / 1000) * clock.cps;
/**
 * A fader is held. The model that comes back after each write would redraw the strips
 * and pull the fader out from under the pointer, so it waits until the fader is let go.
 */
let dragging = false;
/** A value is being typed: the strips wait as they do for a fader that is held. */
let typing = false;
let drawLater = false;
const release = () => {
	dragging = false;
	if (drawLater && !typing) {
		drawLater = false;
		draw();
	}
};
/** Draws the strips again, or once the fader in the hand is let go. */
const redraw = () => {
	if (dragging || typing) drawLater = true;
	else draw();
};
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', release);

function setModel(message: Extract<ToMixer, { type: 'model' }>): void {
	song = message.song;
	model = message.model;
	error = message.error;
	lfos = message.lfos ?? [];
	buses = message.buses ?? {};
	gains = message.gains ?? {};
	redraw();
}

window.addEventListener('message', (event: MessageEvent<ToMixer>) => {
	const message = event.data;
	switch (message.type) {
		case 'model':
			setModel(message);
			break;
		case 'playing':
			if (!message.on) levels.clear();
			break;
		case 'limiter':
			limiter = message.on;
			redraw();
			break;
		case 'extra':
			setExtra(message.extra, message.on);
			break;
		case 'mapMode':
			setMidiMap(message.on);
			break;
		case 'parts':
			stripButtons.set(message);
			redraw();
			break;
		case 'title':
			foldAll(message.action === 'expand');
			break;
		case 'sight':
			setSight(message.chains);
			break;
		case 'knobGhost':
			if (message.value === undefined) ghosts.delete(message.from);
			else ghosts.set(message.from, message.value);
			drawGhost(message.from);
			break;
		case 'knobLearning':
			learningFrom = message.from;
			for (const button of strips.querySelectorAll<HTMLElement>('.fader .knob[data-from]')) button.classList.toggle('learning', Number(button.dataset.from) === learningFrom);
			break;
		case 'sliderLive':
			sliderLive(message.from, message.value);
			break;
		case 'scopes':
			levels.draw(message.scopes);
			break;
		case 'performance':
			macroBar.set(message.performance, message.keys, message.morph);
			break;
		case 'clock':
			clock = message.clock;
			break;
		case 'groups':
		case 'show':
			setOpen(message.type === 'groups' ? openGroups : unfolded, message.type === 'groups' ? message.open : message.unfold);
			break;
	}
});

/** The scopes are shown or not; the strips show their back, with the jacks and the cables, or their front. */
function setExtra(extra: FadersExtra, on: boolean): void {
	if (extra === 'cables') return showBack(on);
	scopesShown = on;
	redraw();
}

/** The turn button says where it goes, and is lit while the back shows. */
function sayTurn(back: boolean): void {
	turnButton.title = back ? 'Back to the faders' : 'See behind the rack';
	turnButton.setAttribute('aria-label', turnButton.title);
	turnButton.setAttribute('aria-pressed', String(back));
}

function showBack(on: boolean): void {
	sayTurn(on);
	const swap = () => {
		cables.setShown(on);
		redraw();
	};
	if (on === cables.shown) swap();
	else turn.to(on, swap);
}

/** Unfolds or folds one strip or group, keeps it and draws again. */
function setFold(set: Set<string>, name: string, open: boolean): void {
	if (open) set.add(name);
	else set.delete(name);
	keep();
	draw();
}

/** The test unfolds these strips or groups and folds the others. */
function setOpen(open: Set<string>, names: string[]): void {
	open.clear();
	for (const name of names) open.add(name);
	keep();
	draw();
}

/** Other parts are in sight: their strips are drawn, after the fader in the hand is let go. */
function setSight(chains: number[]): void {
	sight.clear();
	for (const chain of chains) sight.add(chain);
	redraw();
}

/** A slider moved live in the song: its faders and values follow. Not while a fader is held: that move is the one coming back. */
function sliderLive(from: number, value: number): void {
	const slider = !dragging && model?.sliders.find((s) => s.from === from);
	if (!slider) return;
	for (const input of strips.querySelectorAll<HTMLInputElement>(`input[data-slider="${slider.index}"]`)) {
		input.value = String(value);
		showValue(input, slider, value);
	}
	for (const out of strips.querySelectorAll(`output[data-slider="${slider.index}"]`)) out.textContent = formatValue(value, slider);
}

function draw(): void {
	colors.close();
	songName.textContent = song ?? 'No song';
	staleNote.hidden = !error;
	staleNote.title = error ?? '';
	strips.classList.toggle('old', !!error);
	strips.querySelectorAll('.strip, .group, .empty').forEach((node) => node.remove());
	postTitle();
	strips.appendChild(masterStrip(model, { unfolded, limiter, toggleFold: () => setFold(unfolded, MASTER, !unfolded.has(MASTER)), fader, addMeter: (box, key) => meters.add(box, key), behind: cables.shown }));
	if (!model) {
		strips.appendChild(el('div', 'empty', song ? '' : 'Open a .strudel file to see its chains here.'));
		cables.set([]);
		return report();
	}
	if (!model.chains.length && !model.global.length) strips.appendChild(el('div', 'empty', 'This song has no chains. A chain is a line that starts with $: or name:'));
	else if (model.chains.length && !sight.size) strips.appendChild(el('div', 'empty', 'Put the cursor in a part to see its strip. Select several parts, or the whole song, to see theirs.'));

	const ducked = new Set(model.ducks.map((duck) => duck.to).filter((to) => to !== undefined));
	const jacks: HTMLElement[] = [];
	memberJacks = new Map();
	model.chains.forEach((chain, index) => {
		// A strip not shown is not drawn: no meter, no scope, and the engine does not meter its part.
		if (!sight.has(index)) return;
		const group = (model!.stacks ?? []).find((g) => g.chain === index && g.member === undefined);
		const { strip, socket } = chainStrip.build(model!, group ? ownSliders(model!, chain, index) : chain, index, ducked.has(index));
		if (socket) jacks[index] = socket;
		strips.appendChild(group ? groupBox(model!, chain, index, group, strip) : strip);
	});
	const drawn = model.ducks.flatMap((duck): CableSpec[] => {
		const from = jacks[duck.from];
		const to = duck.to === undefined ? undefined : jacks[duck.to];
		if (duck.to === undefined || !from || !to) return [];
		return [{
			key: `${cableDrag.key(duck.from, duck.to, duck.orbit)}${duck.member === undefined ? '' : `/${duck.member}`}`,
			from,
			// A cable to one member of a stack lands on that member's jack while the group is open, else on the group's.
			to: (duck.member !== undefined && memberJacks.get(duck.member)) || to,
			kind: 'sidechain',
			fromChain: duck.from,
			label: `orbit ${duck.orbit}`,
			color: model!.chains[duck.to]?.color,
		}];
	});
	cableDrag.set(jacks, drawn);
	// A redraw makes new faders: the dim handles of waiting knobs go on them again.
	for (const from of ghosts.keys()) drawGhost(from);
	macroBar.decorate(strips);
	report();
}

// ---- stack groups --------------------------------------------------------------------

/** The jacks of member strips, by `StackMember.index`: a duck cable to one member lands there. */
let memberJacks = new Map<number, HTMLElement>();

/** The sliders a stack's members use are on the member strips: the group strip keeps the part's own, its outer gain. */
function ownSliders(m: MixerModel, chain: MixerChain, index: number): MixerChain {
	const inner = new Set(m.members.filter((member) => member.chain === index).flatMap((member) => [member.gain, ...member.controls]).filter((i) => i !== undefined));
	return { ...chain, gain: chain.gain !== undefined && !inner.has(chain.gain) ? chain.gain : undefined, controls: chain.controls.filter((i) => !inner.has(i)) };
}

/**
 * A part made of `stack(...)`, as a group track of Live: the part's strip (name, M, S, the outer gain) and, unfolded,
 * a strip per member inside the group's border. A member that is a `stack(...)` is a group of its own.
 */
function groupBox(m: MixerModel, chain: MixerChain, index: number, group: StackGroup, strip: HTMLElement): HTMLElement {
	const box = el('div', 'group');
	box.dataset.group = chain.name;
	if (chain.color) box.style.setProperty('--track-color', chain.color);
	const open = openGroups.has(chain.name);
	box.classList.toggle('open', open);
	box.appendChild(strip);
	strip.classList.add('group-strip');
	const toggle = foldButton(open, 'group-toggle', `stack ${group.members.length}`);
	toggle.title = open ? 'Fold the group: only the part' : 'Unfold the group: a strip for each pattern of the stack';
	toggle.addEventListener('click', () => setFold(openGroups, chain.name, !open));
	const row = stackRow(strip, toggle);
	const bus = buses[index];
	if (bus) row.appendChild(busButton(bus));
	if (open) box.appendChild(membersBox(m, chain, index, group));
	return box;
}

/** The row of a group's own strip under its name: the button that unfolds it, and the stack's bus. */
function stackRow(strip: HTMLElement, toggle: HTMLElement): HTMLElement {
	const row = el('div', 'stack-row');
	row.appendChild(toggle);
	strip.insertBefore(row, strip.querySelector('.body'));
	return row;
}

function membersBox(m: MixerModel, chain: MixerChain, index: number, group: StackGroup): HTMLElement {
	const row = el('div', 'group-members');
	for (const member of group.members.map((i) => must(m.members[i], 'a member of the stack'))) {
		const strip = memberStrip(m, chain, index, member);
		if (member.stack === undefined) {
			row.appendChild(strip);
			continue;
		}
		// A nested stack: its own strip, and its members beside it when unfolded.
		const nested = el('div', 'group nested');
		nested.appendChild(strip);
		const key = `${chain.name}/${member.index}`;
		const open = openGroups.has(key);
		nested.classList.toggle('open', open);
		const stack = must(m.stacks[member.stack], 'the nested stack');
		const toggle = foldButton(open, 'group-toggle', `stack ${stack.members.length}`);
		toggle.addEventListener('click', () => setFold(openGroups, key, !open));
		stackRow(strip, toggle);
		if (open) nested.appendChild(membersBox(m, chain, index, stack));
		row.appendChild(nested);
	}
	return row;
}

/** The strip of one member: its name, its own faders, M and S that write `.hush()`, and a jack for its cables. */
function memberStrip(m: MixerModel, chain: MixerChain, index: number, member: StackMember): HTMLElement {
	const key = `${chain.name}/${member.index}:faders`;
	const sliders = [member.gain, ...member.controls].filter((i): i is number => i !== undefined);
	const more = sliders.length > (member.gain === undefined ? 0 : 1);
	const open = more && unfolded.has(key);
	const strip = el('section', `strip panel member${open ? ' open' : ''}${sliders.length ? '' : ' bare'}${member.muted ? ' muted' : ''}`);
	strip.dataset.member = String(member.index);
	if (chain.color) strip.style.setProperty('--track-color', chain.color);
	strip.appendChild(el('span', 'color-bar member-bar'));
	const head = strip.appendChild(el('header'));
	const fold = head.appendChild(foldButton(open));
	fold.title = open ? 'Fold: only its gain fader' : 'Unfold: every slider of this pattern';
	fold.disabled = !more;
	fold.addEventListener('click', () => setFold(unfolded, key, !open));
	// Without a slider a member is a narrow strip with its name upright.
	const name = el('button', 'name', member.name);
	if (sliders.length) head.appendChild(name);
	name.title = `A pattern of the stack of ${chain.name}. Click to show the part in the code`;
	name.addEventListener('click', () => post({ type: 'reveal', chain: index }));
	if (cables.shown) {
		head.replaceChildren(name);
		strip.classList.remove('open', 'bare');
		const cabled = m.ducks.some((d) => d.member === member.index);
		memberJacks.set(member.index, backPlate(strip, String(member.orbit ?? '?'), jack(cabled, `Orbit ${member.orbit ?? 'unknown'}${cabled ? ': ducked on this pattern' : ''}`)));
		return strip;
	}
	const body = strip.appendChild(el('div', 'body'));
	const faders = body.appendChild(el('div', 'faders'));
	const shown = open ? sliders : member.gain !== undefined ? [member.gain] : [];
	for (const i of shown) faders.appendChild(fader(must(m.sliders[i], 'the slider of a fader'), index));
	if (!shown.length) faders.appendChild(name);
	const ms = strip.appendChild(el('div', 'ms'));
	const soloed = isMemberSoloed(m, member.index);
	const button = (text: string, on: boolean, which: 'mute' | 'solo', title: string) => {
		const b = ms.appendChild(el('button', `head-btn ms-${which}${on ? ' on' : ''}`, text));
		b.title = title;
		b.disabled = !member.mutable;
		if (!member.mutable) b.title = 'This pattern cannot take .hush(): a single-quoted string is a plain string. Write it as a call or a "mini-notation" string';
		b.addEventListener('click', () => post({ type: 'member', member: member.index, button: which }));
	};
	button('M', member.muted, 'mute', member.muted ? 'Muted: .hush() at its end. Click to take it off' : 'Mute: writes .hush() at the end of this pattern');
	button('S', soloed, 'solo', soloed ? 'Solo in the stack: the other patterns are hushed. Click to bring them back' : 'Solo in the stack: writes .hush() on the other patterns');
	return strip;
}

/**
 * MIDI learn for a slider, as the knob button left of its line in the code. The host
 * puts `.knob(cc)` on the slider call wherever it is written, a constant included.
 */
function knobButton(slider: MixerSlider): HTMLElement {
	const knob = el('button', `knob${slider.from === learningFrom ? ' learning' : slider.knob === undefined ? '' : ' on'}`);
	knob.dataset.from = String(slider.from);
	knob.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8.5" r="5.5" fill="var(--knob-fill)" stroke="currentColor" stroke-width="1.5"/><path d="M8 8.5 5 5" stroke="var(--knob-mark)" stroke-width="1.5" stroke-linecap="round"/></svg>';
	if (slider.knob !== undefined) knob.appendChild(el('span', 'cc', String(slider.knob)));
	knob.title = slider.knob === undefined ? 'Click, then turn a knob on your MIDI controller: it moves this fader' : `Knob on CC ${slider.knob}. Click to take it off`;
	knob.addEventListener('click', () => post({ type: 'knob', index: slider.index, toggle: true }));
	return knob;
}

/**
 * A fader has three rows: the peak of a metered one or the name of the slider, the track, and the value. `chain`: the
 * strip it is drawn in. A slider that other strips use too says so in its tooltip and by its color, and one that nothing
 * uses is dimmed: without that, both look like bugs.
 */
function fader(slider: MixerSlider, chain?: number, metered = false): HTMLElement {
	const others = (slider.chains ?? []).filter((c) => c !== chain).map((c) => model?.chains[c]?.name).filter(Boolean);
	const box = el('div', `fader${slider.unused ? ' unused' : ''}${others.length ? ' shared' : ''}`);
	box.appendChild(el('span', 'top', slider.label));
	const input = faderInput(slider);
	if (metered) {
		box.appendChild(input);
	} else {
		const well = box.appendChild(el('div', 'sub-well'));
		const track = well.appendChild(el('div', 'sub-track'));
		track.appendChild(el('div', 'sub-fill'));
		well.appendChild(el('div', 'sub-cap'));
		well.appendChild(input);
	}
	showValue(input, slider, slider.value);
	box.title = `${slider.label}${slider.constant ? ` (${slider.constant})` : ''}: from ${slider.min} to ${slider.max}. Changes the sound at once and the number in the code after a moment.`;
	if (slider.unused) box.title = `${slider.constant ?? slider.label}: no chain uses it, so it changes nothing. Use it in a chain, or take it out of the code`;
	else if (others.length) box.title += `\nThe same slider as on ${others.join(', ')}: they move together, and a knob maps both. Give each its own slider to set them apart.`;
	const output = box.appendChild(el('output', 'value', String(slider.value)));
	output.dataset.slider = String(slider.index);
	output.title = 'Click to type a value';
	typeValue(output, input, (on) => {
		typing = on;
		if (on) return;
		// The slider may have moved in the song while the number was typed.
		output.textContent = formatValue(Number(input.value), slider);
		release();
	});
	box.appendChild(knobButton(slider));
	// Right-click: Modulate (LFO)... The drawer writes the LFO in place of the slider, where this part uses it.
	box.addEventListener('contextmenu', (event) => {
		event.preventDefault();
		const part = chain === undefined ? undefined : model?.chains[chain];
		showMenu(event.clientX, event.clientY, [
			{
				label: 'Modulate (LFO)...',
				run: () =>
					openLfo(
						{ title: `${slider.label}${part ? ` of ${part.name}` : ''}`, initial: { shape: 'sine', period: 4, min: slider.min, max: slider.max }, apply: (lfo) => post({ type: 'lfo', slider: slider.index, chain, lfo }) },
						{ left: event.clientX, bottom: event.clientY },
						cycleNow,
					),
			},
		]);
	});
	input.addEventListener('pointerdown', () => (dragging = true));
	input.addEventListener('input', () => {
		const num = Number(input.value);
		const value = formatValue(num, slider);
		showValue(input, slider, num);
		// A slider used by two chains has a fader in each strip. They are one slider.
		for (const other of strips.querySelectorAll<HTMLInputElement>(`input[data-slider="${slider.index}"]`)) {
			if (other !== input) {
				other.value = input.value;
				showValue(other, slider, num);
			}
		}
		for (const out of strips.querySelectorAll(`output[data-slider="${slider.index}"]`)) out.textContent = value;
		post({ type: 'slider', index: slider.index, value });
	});
	return box;
}

function report(): void {
	requestAnimationFrame(() =>
		post({
			type: 'state',
			// The chains' strips: the master strip is not one of them.
			strips: [...strips.querySelectorAll<HTMLElement>('.strip:not(.master):not(.member)')].map((strip) => ({
				name: strip.querySelector('.name')?.textContent ?? '',
				unfolded: strip.classList.contains('open'),
				faders: strip.querySelectorAll('.fader').length,
			})),
			cables: cables.count(),
			scopes: strips.querySelectorAll('.scope').length,
			jacks: strips.querySelectorAll('.jack').length,
			lfos: strips.querySelectorAll('.lfo-chip').length,
			groups: [...strips.querySelectorAll<HTMLElement>(':scope > .group')].map((box) => ({
				name: box.dataset.group ?? '',
				open: box.classList.contains('open'),
				members: [...box.querySelectorAll<HTMLElement>('.strip.member')].map((strip) => ({
					name: strip.querySelector('.name')?.textContent ?? '',
					muted: strip.classList.contains('muted'),
					mutable: !strip.querySelector<HTMLButtonElement>('.head-btn.ms-mute')?.disabled,
					open: strip.classList.contains('open'),
					faders: strip.querySelectorAll('.fader').length,
					cables: cableDrag.drawn.filter((c) => c.to === memberJacks.get(Number(strip.dataset.member))).length,
				})),
			})),
			...macroBar.counts(),
			cableColors: [...cables.svg.querySelectorAll<SVGPathElement>('.cable.sidechain path.cable-wire')].map((path) => getComputedStyle(path).stroke),
			scrolls: strips.scrollHeight > strips.clientHeight + 1,
			fits: (() => {
				const area = strips.getBoundingClientRect();
				return [...strips.querySelectorAll<HTMLElement>('.strip')].every((strip) => {
					const foot = strip.querySelector('footer') ?? strip;
					return foot.getBoundingClientRect().bottom <= area.bottom + 0.5 && strip.scrollHeight <= strip.clientHeight + 1;
				});
			})(),
		}),
	);
}

/**
 * The dim second handle of a fader whose knob waits for pickup: it follows the knob and
 * changes nothing; when the knob reaches the slider's value it goes, and the real handle
 * moves from there. On a gain fader it is a dim triangle in
 * the meter's lane, on another fader a dim dot on its track.
 */
function drawGhost(from: number): void {
	const slider = model?.sliders.find((s) => s.from === from);
	if (!slider) return;
	const value = ghosts.get(from);
	for (const input of strips.querySelectorAll<HTMLInputElement>(`input[data-slider="${slider.index}"]`)) {
		const host = (input.closest('.meter-well') ?? input.closest('.sub-well') ?? input.closest('.fader')) as HTMLElement | null;
		if (!host) continue;
		let mark = host.querySelector<HTMLElement>(':scope > .ghost-thumb');
		if (value === undefined) {
			mark?.remove();
			continue;
		}
		if (!mark) {
			mark = host.appendChild(el('span', `ghost-thumb${input.closest('.meter-well') ? ' lane' : ''}`));
			mark.title = 'Your knob is here. It takes over the fader when it reaches the fader\'s value';
		}
		const span = slider.max - slider.min || 1;
		const share = Math.min(1, Math.max(0, (value - slider.min) / span));
		// The same travel as the range input's thumb: its top and its height, less the thumb.
		const thumb = 12;
		const top = input.offsetTop + (1 - share) * (input.offsetHeight - thumb);
		mark.style.top = `${top}px`;
		if (!mark.classList.contains('lane')) mark.style.left = `${input.offsetLeft + input.offsetWidth / 2 - thumb / 2}px`;
	}
}

// Last, after every constant of this file exists: the first draw reaches them (the meters). Called from the top, it
// threw and the page drew no strip at all.
post({ type: 'ready' });
draw();
