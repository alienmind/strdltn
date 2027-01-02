// The generic card of the Rack: what every card no component claims looks like. A head with the power LED and the
// title, then a control per param: a knob for a number, the code as text for a name or mini-notation, a dimmed knob
// that shows the code for a pattern or a signal. A knob on a slider moves the sound at once (`move` on each step);
// a knob on a plain number changes only the code, when the hand lets go (`end`), as one edit.
import type { FromDevices, RackView } from '../../shared/devices.ts';
import type { Lfo } from '../../shared/lfoShape.ts';
import type { RackCard, RackParam } from '../../shared/rack/types.ts';
import { el } from '../../ui/dom.ts';
import { createKnob, type Knob } from '../../ui/knob.ts';
import { openLfo } from '../../ui/lfoDrawer.ts';
import type { Anchor } from '../../ui/popover.ts';
import { showMenu, showMenuUnder } from '../../ui/menu.ts';
import { shownPattern, shownValue } from '../../shared/rack/shownValue.ts';
import { lfoFor } from '../../shared/rack/lfoKnob.ts';
import { headLine, inHeadLine } from '../../shared/rack/headLine.ts';
import { curveButton, curveItem } from './curveKnob.ts';
import { callsLine } from './generatorCard.ts';
import { titleHelp } from './help.ts';
import type { Motion } from './motion.ts';
import { signalKnob } from './sine.ts';

/** What a generic card needs of its Rack. */
export interface GenericHost {
	readonly view: RackView;
	post(message: FromDevices): void;
	/** A knob in the hand moved, before a plain number is written, or the signal of a knob did. */
	moved(card: RackCard, param: RackParam, value: number): void;
	hold(): void;
	/** A knob was made: the Rack keeps it so a slider moved elsewhere turns it. */
	knobAdded(card: RackCard, param: RackParam, control: Knob): void;
	/** The loop of what moves in this drawing. */
	readonly motion: Motion;
}


export function genericCard(card: RackCard, host: GenericHost): HTMLElement {
	const node = el('div', `rack-card${card.bypassed ? ' bypassed' : ''}`);
	node.dataset.card = card.id;
	const head = node.appendChild(el('div', 'card-head'));
	if (card.bypassable) {
		const power = head.appendChild(el('button', `power${card.bypassed ? '' : ' on'}`));
		power.title = card.bypassed ? 'Bypassed: its calls are in a /* comment */. Click to bring them back' : 'On. Click to bypass: its calls go into a /* comment */';
		power.addEventListener('click', () => host.post({ type: 'rackBypass', card: card.id }));
		head.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			showMenu(event.clientX, event.clientY, [
				{ label: card.bypassed ? 'Switch on' : 'Switch off', run: () => host.post({ type: 'rackBypass', card: card.id }) },
				...(host.view.body ? [] : [{ label: 'Make a shared device...', run: () => host.post({ type: 'rackShareForm', card: card.id }) }]),
				{ label: host.view.body ? 'Take out of the function' : 'Take out of the part', run: () => host.post({ type: 'rackBypass', card: card.id, remove: true }) },
			]);
		});
	}
	head.appendChild(el('span', 'title', card.title));
	// A control the code names is in the line of calls already.
	if (card.target && !card.params.some((p) => p.name === 'control')) head.appendChild(el('span', 'card-target', `\u2192 ${card.target}`)).title = `Moves ${card.target}`;
	if (card.silent) head.appendChild(el('span', 'card-silent', 'SuperDirt only')).title = 'Only SuperDirt plays this, through .osc(): the browser makes no change to the sound';
	if (card.own) head.appendChild(ownButton(card, card.own, host));
	callsLine(node, headLine(card));
	titleHelp(head, [card.help]);
	const knobs = node.appendChild(el('div', 'card-knobs'));
	for (const param of card.params) if (!inHeadLine(param)) knobs.appendChild(cellOf(card, param, host));
	if (!card.params.length && !card.face) knobs.appendChild(el('span', 'card-note', card.section === 'other' ? 'no knobs' : 'no value'));
	// src/devices/cardOrder.ts has the drag.
	node.classList.toggle('movable', !!card.movable);
	node.title = card.calls.length ? '' : card.title;
	return node;
}

/** The sign on the call of a function of the song: who has it, its devices, and the way back into the part. */
function ownButton(card: RackCard, { name, users, inside, open }: NonNullable<RackCard['own']>, host: GenericHost): HTMLElement {
	const button = el('button', `card-own${open ? ' on' : ''}`, 'shared');
	button.title = `${name}() is in the song once, for ${users.join(', ')}. Its knobs here are of this part alone. Click for the devices inside`;
	button.addEventListener('click', () =>
		showMenuUnder(button.getBoundingClientRect(), [
			{ heading: `In ${users.join(', ')}` },
			{ label: open ? 'Close the devices inside' : 'Open the devices inside', run: () => host.post({ type: 'rackBody', name, on: !open }), disabled: !inside },
			{ label: 'Put it into the part again', run: () => host.post({ type: 'rackPutBack', card: card.id }), disabled: !inside || card.bypassed },
			{ label: 'Show its code', run: () => host.post({ type: 'sharedShow', name }) },
		]),
	);
	return button;
}

function cellOf(card: RackCard, param: RackParam, host: GenericHost): HTMLElement {
	if (param.options && !param.args && !card.bypassed && (param.kind === 'text' || param.kind === 'missing')) return choiceCell(card, param, param.options, host);
	return knob(card, param, host);
}

/** A name out of a list: a button with the name now, and the others in its menu. */
function choiceCell(card: RackCard, param: RackParam, options: readonly string[], host: GenericHost): HTMLElement {
	const cell = el('div', `knob-cell rack-knob text choice ${param.kind}`);
	cell.dataset.param = param.name;
	cell.appendChild(el('span', 'pname', param.label));
	const now = param.text?.replace(/^["'`]|["'`]$/g, '');
	const button = cell.appendChild(el('button', `pg-pill${now === undefined ? '' : ' on'}`, now ?? options[0]));
	button.title = `${param.label}: ${now === undefined ? `${options[0]} until you pick one` : now}. Click to pick another${sharedNote(param)}`;
	button.addEventListener('click', () =>
		showMenuUnder(
			button.getBoundingClientRect(),
			options.map((value) => ({ label: `${value === now ? '\u2713 ' : ''}${value}`, run: () => host.post({ type: 'rackText', card: card.id, param: param.name, value }) })),
		),
	);
	return cell;
}

/** Where an argument of a const or a helper is written, for the tooltip of its control. */
function sharedNote(param: RackParam): string {
	if (!param.shared) return '';
	const { name, parts } = param.shared;
	return ` It is written in ${name}${parts > 1 ? `, so it changes ${parts} parts` : ''}`;
}

const knobTitle = (card: RackCard, param: RackParam): string => ownTitle(card, param) + sharedNote(param);

function ownTitle(card: RackCard, param: RackParam): string {
	const call = `.${param.call ?? param.name.replace(/#\d+$/, '')}()`;
	if (param.args) return `${call} follows ${param.args.join(' and ')}, which each part sets on its own card.`;
	if (param.kind === 'modulated') return `${call} follows ${param.text}: a pattern or a signal, so the knob does not change it. ${param.lfo ? 'Right-click to change the LFO' : param.list ? 'Click <> to draw it' : 'Edit it in the code'}`;
	if (card.bypassed) return `${card.title} is bypassed. Turn it on to change ${param.label}`;
	if (param.kind === 'slider') return `${param.label}: a slider, so it moves the sound at once. Drag up or down, Shift for fine, double-click for ${param.def}`;
	if (param.kind === 'missing') return `${param.label}: not in the code yet. Turn it and ${param.insert ? `${call} gets it` : `${call} is written`} when you let go. Right-click to pin it as a slider`;
	return `${param.label}: a plain number, written when you let go (the song plays it on its next evaluation). Right-click to pin it as a slider`;
}

/** "Modulate (LFO)...": a wave in place of the number, or another wave in place of the one the drawer wrote. */
function lfoItem(card: RackCard, param: RackParam, host: GenericHost, at: Anchor): { label: string; run: () => void }[] {
	const initial = lfoFor(param);
	if (!initial) return [];
	const write = (lfo?: Lfo) => host.post({ type: 'rackLfo', card: card.id, param: param.name, ...(lfo ? { lfo } : {}) });
	const target = { title: `${param.label} of ${card.title}`, initial, apply: write, ...(param.lfo ? { remove: () => write() } : {}) };
	return [{ label: param.lfo ? 'Change the LFO...' : 'Modulate (LFO)...', run: () => openLfo(target, at, () => host.motion.cycle) }];
}

function knob(card: RackCard, param: RackParam, host: GenericHost): HTMLElement {
	const send = (value: number, phase: 'move' | 'end') => host.post({ type: 'rackKnob', changes: [{ card: card.id, param: param.name, value }], phase });
	const control = createKnob({
		label: param.label,
		className: `rack-knob ${param.kind}`,
		title: knobTitle(card, param),
		min: param.min,
		max: param.max,
		...(param.log ? { log: true } : {}),
		...(param.step ? { step: param.step } : {}),
		value: param.value ?? param.def,
		def: param.def,
		size: 42,
		enabled: param.kind !== 'modulated' && !card.bypassed,
		// A pattern moves it: its code says more than a number.
		format: (value) => (param.kind === 'modulated' ? shownPattern(param) : shownValue(value, param)),
		onInput: (value) => {
			if (param.kind === 'slider') send(value, 'move');
			host.moved(card, param, value);
		},
		onChange: (value) => send(value, 'end'),
		onHold: (held) => {
			if (held) host.hold();
		},
		onMenu: (event) => {
			if (card.bypassed) return;
			const items = [
				...lfoItem(card, param, host, { left: event.clientX, bottom: event.clientY }),
				...curveItem(card, param, host, control.root),
				...(param.kind !== 'slider' && param.kind !== 'modulated' ? [{ label: 'Pin as slider', run: () => host.post({ type: 'rackPin', card: card.id, param: param.name }) }] : []),
				...(param.kind !== 'modulated' ? [{ label: `Reset to default (${param.def})`, run: () => reset() }] : []),
			];
			if (items.length) showMenu(event.clientX, event.clientY, items);
		},
	});
	const reset = () => {
		control.set(param.def);
		send(param.def, 'end');
	};
	control.root.dataset.param = param.name;
	curveButton(control.root, card, param, host);
	signalKnob(control, param, host.motion, (value) => host.moved(card, param, value));
	host.knobAdded(card, param, control);
	return control.root;
}
