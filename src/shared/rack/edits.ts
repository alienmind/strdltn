// What the Rack writes. Every write is plain Strudel that plays on strudel.cc: a knob writes the number, Pin writes
// `slider(...)`, bypass wraps the card's calls in a block comment `/* .dist(2).distvol(.3) */` (which readRack reads
// back as a bypassed card), a reorder moves the pattern calls, Add effect appends calls. Each takes the same
// `signatures` readRack was given, so a card id means the same card. See "Rack" in doc/ARCHITECTURE.md.
//
// To change the behavior, add a case to rack.test.ts first.
import { isMapTarget } from './mapTargets.ts';
import { type Edits, labelEdit, type MixerModel, readChains } from '../chains.ts';
import type { FilterSlope } from '../filterCurve.ts';
import { type Lfo, lfoExpression } from '../lfoShape.ts';
import { readLfos } from '../lfo.ts';
import { must } from '../must.ts';
import { bodyAt, chainExpression, runsOnce } from '../songFunctions.ts';
import { readCurve } from '../valueCurve.ts';
import { PATTERN_ADD, PLACES } from './calls.ts';
import { componentCard } from './components/index.ts';
import { withStages } from './envelopeCard.ts';
import { familyOf } from './faces.ts';
import { MODULATORS } from './modulators.ts';
import { argSpec, KNOWN } from './ranges.ts';
import { readRack, type Signatures } from './read.ts';
import type { Rack, RackCard, RackChange, RackParam } from './types.ts';

/** Why `param` is not written over: each part says it in its own call. Undefined for one that can be. */
export function argumentRefusal(param: Pick<RackParam, 'label' | 'args' | 'shared'>): string | undefined {
	const [name] = param.args ?? [];
	return name && `${param.label} follows ${name}, an argument of ${param.shared?.name ?? 'the function'}: each part sets it on its own card`;
}

/** A number as the Rack writes it: rounded to the knob's step, or a thousandth of its range; a frequency to the hertz. */
export function formatRackValue(param: Pick<RackParam, 'min' | 'max' | 'step' | 'log'>, value: number): string {
	const step = param.step ?? (param.max - param.min) / 1000;
	const decimals = step > 0 ? Math.max(0, Math.min(6, Math.ceil(-Math.log10(step) - 1e-9))) : 3;
	return String(Number(value.toFixed(decimals)));
}

function rackOrRefuse(code: string, chain: number, signatures: Signatures): Rack | { refused: string } {
	return readRack(code, chain, signatures) ?? { refused: 'The code does not parse right now' };
}

/** A knob's value held to its range, which grows to take in the number the code has: an author's `.lpf(30000)` stays reachable. */
export function clampRackValue(param: Pick<RackParam, 'min' | 'max' | 'value'>, value: number): number {
	const now = param.value ?? param.min;
	return Math.min(Math.max(param.max, now), Math.max(Math.min(param.min, now), value));
}

/** Where a knob that is not in the code yet is written: as a missing argument of its call, or a call after the card's last. */
function missingEdit(card: RackCard, param: RackParam, value: string): { at: number; insert: string } | undefined {
	if (param.insert) return { at: param.insert.at, insert: `${param.insert.before}${value}${param.insert.after ?? ''}` };
	const last = card.calls[card.calls.length - 1];
	// After the call of a helper, not in it: the knob is this part's.
	const end = last?.followed?.after ?? last?.to;
	return end === undefined || param.name.includes('#') ? undefined : { at: end, insert: `.${param.name}(${value})` };
}

/** A slider's number written in its `slider(...)`. */
function sliderEdit(param: RackParam, value: string): { from: number; to: number; insert: string } | { refused: string } {
	const inner = /^slider\(\s*/.exec(param.text ?? '');
	if (!inner) return { refused: `${param.label} follows a constant: move its slider` };
	const number = /^-?[\d.]+/.exec((param.text ?? '').slice(inner[0].length));
	if (!number) return { refused: `${param.label}: the slider has no plain number` };
	const at = param.from! + inner[0].length;
	return { from: at, to: at + number[0].length, insert: value };
}

/**
 * Knob turns written as numbers: a literal changes in place (in its quotes when it is a string), a missing one is
 * written after the card's last call or as its call's next argument. A slider is moved live by the host and not
 * here; a modulated value is refused.
 */
export function rackValueEdits(code: string, chain: number, changes: RackChange[], signatures: Signatures = []): Edits {
	const rack = rackOrRefuse(code, chain, signatures);
	if ('refused' in rack) return rack;
	const edits: { from: number; to: number; insert: string }[] = [];
	const inserts = new Map<number, string>();
	for (const change of changes) {
		const card = rack.cards.find((c) => c.id === change.card);
		const param = card && withStages(card).params.find((p) => p.name === change.param);
		if (!card || !param) return { refused: `No ${change.param} on ${change.card}` };
		if (card.bypassed) return { refused: `${card.title} is bypassed` };
		if (!Number.isFinite(change.value)) return { refused: 'Not a number' };
		const argument = argumentRefusal(param);
		if (argument) return { refused: argument };
		const value = formatRackValue(param, clampRackValue(param, change.value));
		if (param.kind === 'modulated' || param.kind === 'text') return { refused: `${param.label} of ${card.title} is not a plain number: edit it in the code` };
		if (param.kind === 'slider' && param.from !== undefined) {
			const edit = sliderEdit(param, value);
			if ('refused' in edit) return edit;
			edits.push(edit);
		} else if (param.kind === 'literal' && param.from !== undefined && param.to !== undefined) {
			const quoted = /^(["'`])/.exec(param.text ?? '');
			edits.push({ from: param.from, to: param.to, insert: quoted ? `${quoted[1]}${value}${quoted[1]}` : value });
		} else {
			const missing = missingEdit(card, param, value);
			if (!missing) return { refused: `${card.title} has no call to add ${param.name} to` };
			inserts.set(missing.at, `${inserts.get(missing.at) ?? ''}${missing.insert}`);
		}
	}
	for (const [at, insert] of inserts) edits.push({ from: at, to: at, insert });
	return { edits: edits.sort((a, b) => b.from - a.from) };
}

/**
 * A choice of a card's menu written as a string: over the text the code has, or as the call or argument it lacks.
 * `raw` is code of our own (the list of the Harmonics card), written as it is.
 */
export function rackTextEdits(code: string, chain: number, change: { card: string; param: string; value: string; raw?: boolean }, signatures: Signatures = []): Edits {
	const rack = rackOrRefuse(code, chain, signatures);
	if ('refused' in rack) return rack;
	const card = rack.cards.find((c) => c.id === change.card);
	const param = card?.params.find((p) => p.name === change.param);
	if (!card || !param || card.bypassed) return { refused: `No ${change.param} on ${change.card}` };
	const argument = argumentRefusal(param);
	if (argument) return { refused: argument };
	// A list of numbers, or a plain name: nothing that could end the string or the call it is written in.
	if (!(change.raw ? /^\[[\d\s.,-]*\]$/ : /^[\w .:#-]+$/).test(change.value)) return { refused: `${change.value} cannot be written` };
	const text = change.raw ? change.value : `"${change.value}"`;
	// The root card's text is its whole call, `s("saw")`: the call stays around the new choice.
	const root = card.kind === 'source' && code.slice(param.from, param.to) === param.text ? /^(\w+)\([\s\S]*\)$/.exec(param.text?.trim() ?? '')?.[1] : undefined;
	const written = root ? `${root}(${text})` : text;
	if (param.from !== undefined && param.to !== undefined) return { edits: [{ from: param.from, to: param.to, insert: written }] };
	const missing = missingEdit(card, param, written);
	return missing ? { edits: [{ from: missing.at, to: missing.at, insert: missing.insert }] } : { refused: `${card.title} has no call to add ${param.name} to` };
}

/** The curve window: a list of values in place of a knob's number, or of the list it follows. */
export function rackCurveEdits(code: string, chain: number, change: { card: string; param: string; value: string }, signatures: Signatures = []): Edits {
	const rack = rackOrRefuse(code, chain, signatures);
	if ('refused' in rack) return rack;
	const card = rack.cards.find((c) => c.id === change.card);
	const param = card && withStages(card).params.find((p) => p.name === change.param);
	if (!card || !param || card.bypassed) return { refused: `No ${change.param} on ${change.card}` };
	const argument = argumentRefusal(param);
	if (argument) return { refused: argument };
	// Only a list of numbers: nothing that could end the string it is written in.
	if (!readCurve(change.value)) return { refused: `${change.value} is no list of values` };
	if (param.kind === 'text' || (param.kind === 'modulated' && !param.list)) return { refused: `${param.label} of ${card.title} is no list of values: edit it in the code` };
	const written = `"${change.value}"`;
	const at = param.list ?? param;
	if (at.from !== undefined && at.to !== undefined) return { edits: [{ from: at.from, to: at.to, insert: written }] };
	const missing = missingEdit(card, param, written);
	return missing ? { edits: [{ from: missing.at, to: missing.at, insert: missing.insert }] } : { refused: `${card.title} has no call to add ${param.name} to` };
}

/** Maps a modulator to a control: its name goes into the call's object. */
export function rackMapEdits(code: string, chain: number, cardId: string, control: string, signatures: Signatures = []): Edits {
	const rack = rackOrRefuse(code, chain, signatures);
	if ('refused' in rack) return rack;
	const place = rack.cards.find((c) => c.id === cardId)?.mapPlace;
	if (!place) return { refused: `${cardId} cannot be mapped` };
	if (!isMapTarget(control)) return { refused: `${control} cannot be moved` };
	return { edits: [{ from: place.from, to: place.to, insert: `${place.before}"${control}"${place.after}` }] };
}

/** Pin as slider: a plain number becomes `slider(value, min, max)`, so it moves live from then on. */
export function rackPinEdits(code: string, chain: number, cardId: string, name: string, signatures: Signatures = []): Edits {
	const rack = rackOrRefuse(code, chain, signatures);
	if ('refused' in rack) return rack;
	const card = rack.cards.find((c) => c.id === cardId);
	const param = card?.params.find((p) => p.name === name);
	if (!card || !param || card.bypassed) return { refused: `No ${name} on ${cardId}` };
	if (param.kind === 'slider') return { edits: [] };
	const argument = argumentRefusal(param);
	if (argument) return { refused: argument };
	const inside = bodyAt(code, chain);
	if (inside && !runsOnce(code, inside.name)) return { refused: `A part gives ${inside.name}() a pattern or a slider: a slider inside it would not move the sound` };
	const value = param.value ?? param.def;
	const min = Math.min(param.min, value);
	const max = Math.max(param.max, value);
	const step = param.step ? `, ${param.step}` : '';
	const slider = `slider(${formatRackValue(param, value)}, ${min}, ${max}${step})`;
	if (param.kind === 'literal' && param.from !== undefined && param.to !== undefined) return { edits: [{ from: param.from, to: param.to, insert: slider }] };
	if (param.kind === 'missing') {
		const missing = missingEdit(card, param, slider);
		return missing ? { edits: [{ from: missing.at, to: missing.at, insert: missing.insert }] } : { refused: `${card.title} has no call` };
	}
	return { refused: `${param.label} of ${card.title} is not a plain number` };
}

/**
 * "Modulate (LFO)...": a wave in place of a knob's number, with what it replaced in the drawer's comment (lfo.ts). A wave
 * the drawer wrote changes in place. Without `lfo`, what it replaced comes back.
 */
export function rackLfoEdits(code: string, chain: number, change: { card: string; param: string; lfo?: Lfo }, signatures: Signatures = []): Edits {
	const rack = rackOrRefuse(code, chain, signatures);
	if ('refused' in rack) return rack;
	const card = rack.cards.find((c) => c.id === change.card);
	const param = card && withStages(card).params.find((p) => p.name === change.param);
	if (!card || !param || card.bypassed) return { refused: `No ${change.param} on ${change.card}` };
	const argument = argumentRefusal(param);
	if (argument) return { refused: argument };
	const written = (source: string) => (change.lfo ? `${lfoExpression(change.lfo)}/*lfo ${source}*/` : source);
	const old = param.lfo ? readLfos(code).find((l) => l.from === param.from) : undefined;
	if (old) return { edits: [{ from: old.from, to: old.to, insert: written(old.source) }] };
	if (!change.lfo || param.kind === 'modulated' || param.kind === 'text') return { refused: `${param.label} of ${card.title} has no plain number or LFO` };
	if (param.from !== undefined && param.to !== undefined) {
		const source = code.slice(param.from, param.to);
		if (source.includes('*/')) return { refused: `${param.label} holds */, which would end the comment` };
		return { edits: [{ from: param.from, to: param.to, insert: written(source) }] };
	}
	const missing = missingEdit(card, param, written(formatRackValue(param, param.def)));
	return missing ? { edits: [{ from: missing.at, to: missing.at, insert: missing.insert }] } : { refused: `${card.title} has no call to add ${param.name} to` };
}

/**
 * The power LED of a card. On: its calls leave the spine for a block comment where the first one was, the calls
 * between them stay: `.lpf(800).room(.3).lpq(4)` -> `/* .lpf(800).lpq(4) *\/.room(.3)`. Off: they come back out of
 * the comment, which goes when it is empty. One edit either way, so one undo.
 */
export function rackBypassEdits(code: string, chain: number, cardId: string, signatures: Signatures = []): Edits {
	const rack = rackOrRefuse(code, chain, signatures);
	if ('refused' in rack) return rack;
	const card = rack.cards.find((c) => c.id === cardId);
	if (!card) return { refused: `No card ${cardId}` };
	if (!card.bypassable) return { refused: `${card.title} cannot be bypassed` };
	if (!card.bypassed) {
		const calls = [...card.calls].sort((a, b) => a.from - b.from);
		const texts = calls.map((c) => code.slice(c.from, c.to));
		if (texts.some((t) => t.includes('*/'))) return { refused: `${card.title} holds */, which would end the comment` };
		let gaps = '';
		let previous: RackCard['calls'][number] | undefined;
		for (const call of calls) {
			if (previous) gaps += code.slice(previous.to, call.from);
			previous = call;
		}
		const from = must(calls[0], 'the first call of the card').from;
		const to = must(calls[calls.length - 1], 'the last call of the card').to;
		return { edits: [{ from, to, insert: `/* ${texts.join('')} */${gaps}` }] };
	}
	const comment = card.comment!;
	const others = rack.cards.filter((c) => c.comment?.from === comment.from && c !== card).flatMap((c) => c.calls);
	const own = card.calls.map((c) => code.slice(c.from, c.to)).join('');
	const rest = others.sort((a, b) => a.from - b.from).map((c) => code.slice(c.from, c.to)).join('');
	return { edits: [{ from: comment.from, to: comment.to, insert: rest ? `/* ${rest} */${own}` : own }] };
}

/** A card taken out of the part: its calls go, each with the line it had for itself. One that is off goes out of its comment. */
export function rackRemoveEdits(code: string, chain: number, cardId: string, signatures: Signatures = []): Edits {
	const rack = rackOrRefuse(code, chain, signatures);
	if ('refused' in rack) return rack;
	const card = rack.cards.find((c) => c.id === cardId);
	if (!card) return { refused: `No card ${cardId}` };
	if (!card.bypassable) return { refused: `${card.title} cannot be taken out of the part` };
	const { comment } = card;
	if (comment) {
		const others = rack.cards.filter((c) => c.comment?.from === comment.from && c !== card).flatMap((c) => c.calls);
		const rest = others.sort((a, b) => a.from - b.from).map((c) => code.slice(c.from, c.to)).join('');
		return { edits: [{ ...lineOf(code, comment, !rest), insert: rest ? `/* ${rest} */` : '' }] };
	}
	return { edits: [...card.calls].sort((a, b) => b.from - a.from).map((call) => ({ ...lineOf(code, call, true), insert: '' })) };
}

/** `span`, with the line break and indent before it when nothing else is on its line. */
function lineOf(code: string, { from, to }: { from: number; to: number }, whole: boolean): { from: number; to: number } {
	const before = /\r?\n[ \t]*$/.exec(code.slice(0, from));
	return { from: whole && before && /^[ \t]*(\r?\n|$)/.test(code.slice(to)) ? before.index : from, to };
}

/** The pattern FX, or the functions of the song, dragged into a new order: the calls swap places, everything else stays where it is. */
export function rackOrderEdits(code: string, chain: number, order: string[], signatures: Signatures = []): Edits {
	const rack = rackOrRefuse(code, chain, signatures);
	if ('refused' in rack) return rack;
	const section = rack.cards.find((c) => c.id === order[0])?.section;
	const cards = rack.cards.filter((c) => c.movable && c.section === section);
	if (order.length !== cards.length || !cards.every((c) => order.includes(c.id))) return { refused: 'The devices changed meanwhile' };
	const span = (card: RackCard) => {
		if (!card.bypassed) {
			const call = must(card.calls[0], 'the call of a pattern FX card');
			return { from: call.from, to: call.to };
		}
		// A bypassed one moves with its comment, when the comment holds it alone.
		return rack.cards.filter((c) => c.comment?.from === card.comment!.from).length === 1 ? card.comment! : undefined;
	};
	const slots = cards.map(span);
	if (slots.some((s) => !s)) return { refused: 'A bypassed device shares its comment with other calls' };
	const texts = new Map(cards.map((c, i) => [c.id, code.slice(slots[i]!.from, slots[i]!.to)]));
	const edits = slots.map((slot, i) => ({ from: slot!.from, to: slot!.to, insert: texts.get(must(order[i], 'a card of the new order'))!, followed: cards[i]?.calls[0]?.followed }))
		.filter((e) => code.slice(e.from, e.to) !== e.insert);
	if (edits.some((e) => e.followed)) return { refused: 'A device of a const or a helper stays where it is: other parts may use it' };
	return { edits: edits.map(({ from, to, insert }) => ({ from, to, insert })).sort((a, b) => b.from - a.from) };
}

/** What Add effect writes for `kind`: a component's calls, a placed control's, a pattern FX's, or a documented control at its default. */
function addText(kind: string, signatures: Signatures): string | undefined {
	const known = componentCard(kind)?.add ?? PLACES[kind]?.add ?? PATTERN_ADD[kind] ?? MODULATORS[kind]?.add ?? familyOf(kind)?.calls[kind];
	if (known) return known;
	const signature = signatures.find((s) => s.name === kind);
	const param = signature?.params?.[0];
	if (!signature || !param || signature.params!.length !== 1) return undefined;
	const spec = argSpec(kind, 0, param, undefined);
	return spec.text ? undefined : `.${kind}(${formatRackValue(spec, spec.def)})`;
}

/**
 * `+ Add effect`: the card's calls with their defaults at the end of the part. `values` overrides the first knobs: the
 * filter curve's double click adds a filter at the frequency clicked.
 */
export function rackAddEdits(code: string, chain: number, kind: string, values?: Record<string, number>, signatures: Signatures = []): Edits {
	const model = readChains(code);
	if ('error' in model) return { refused: 'The code does not parse right now' };
	const end = chainExpression(code, chain)?.end;
	if (end === undefined) return { refused: 'No such part' };
	let insert = addText(kind, signatures);
	if (!insert) return { refused: `${kind} cannot be added` };
	const card = componentCard(kind) ?? (PLACES[kind] ? { title: kind } : undefined);
	if (card) {
		const rack = readRack(code, chain, signatures);
		if (rack?.cards.some((c) => c.kind === kind && !c.bypassed)) return { refused: `${card.title} is there already` };
		for (const [name, value] of Object.entries(values ?? {})) {
			const spec = KNOWN[name]?.[0];
			if (!spec || !Number.isFinite(value)) continue;
			const written = `.${name}(${formatRackValue(spec, value)})`;
			insert = new RegExp(`\\.${name}\\(`).test(insert) ? insert.replace(new RegExp(`\\.${name}\\([^)]*\\)`), written) : insert + written;
		}
	}
	return { edits: [{ from: end, to: end, insert }] };
}

/** M or S at the Rack's left: the part's label marked, as the Faders view marks it. */
export function labelEdits(code: string, chain: number, button: 'mute' | 'solo'): Edits {
	const edit = labelEdit(code, chain, button);
	return edit ? { edits: [edit] } : { refused: 'This part has no label to mark' };
}

/** The slope pill: `.ftype('24db')` in place of the part's, or at its end. */
export function rackSlopeEdits(code: string, chain: number, slope: FilterSlope, signatures: Signatures = []): Edits {
	const rack = rackOrRefuse(code, chain, signatures);
	if ('refused' in rack) return rack;
	const param = rack.cards.find((c) => c.kind === 'ftype' && !c.bypassed)?.params.find((p) => p.name === 'ftype');
	const argument = param && argumentRefusal(param);
	if (argument) return { refused: argument };
	if (param?.from !== undefined && param.to !== undefined) return { edits: [{ from: param.from, to: param.to, insert: `'${slope}'` }] };
	const end = chainExpression(code, chain)?.end;
	if (end === undefined) return { refused: 'No such part' };
	return { edits: [{ from: end, to: end, insert: `.ftype('${slope}')` }] };
}

/** The label the engine tags a part's notes with: `$kick`, `$#1` for the second `$:`, empty for a bare song. */
export function engineLabel(model: MixerModel, chain: number): string | undefined {
	const part = model.chains[chain];
	if (!part) return undefined;
	if (part.label === '$') return `$#${model.chains.slice(0, chain).filter((c) => c.label === '$').length}`;
	return part.label;
}
