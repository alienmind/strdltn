// The Rack of the Devices view (UX-7): the calls of one part, grouped into device cards and laid out left to right as
// the sound goes through them. Pattern FX first, in the order of the code, since they change what plays and their
// order matters; then the Source (what the part starts from, then each call that picks the sound or the notes, a card
// each); then the Audio FX in superdough's own order, which is fixed whatever order the code writes them in; then the
// sends of the orbit. Each card is one or more calls of the part's spine (`a.b().c()`): `.delay(.4).delaytime(.375).delayfeedback(.45)` is one Delay card with three knobs.
//
// Every write is plain Strudel that plays on strudel.cc: a knob writes the number, Pin writes `slider(...)`, bypass
// wraps the card's calls in a block comment `/* .dist(2).distvol(.3) */` (and the Rack reads such a comment back as a
// bypassed card), a reorder moves the pattern calls, Add effect appends calls. See "Rack" in doc/ARCHITECTURE.md.
//
// To change the behavior, add a case to rack.test.ts first.
import { type Comment, parse } from 'acorn';
import { chainStatements, type Edits, expressionOf, type MixerModel, numberOf, readChains } from './chains.ts';
import type { FilterBand, FilterSlope, FilterSpec, FilterType } from './filterCurve.ts';
import { type AstNode as Node, SONG_PARSE } from './ast.ts';
import { BY_CALL, GROUPS, type ParamSpec, PATTERN_ADD, PATTERN_FX, SOURCE, SOURCE_TEXT, text } from './rackKinds.ts';

export type RackSection = 'pattern' | 'source' | 'audio' | 'send' | 'other';

export interface RackParam {
	/** The name the code wants when the Rack writes it: `lpq`, also when the code wrote `resonance`. */
	name: string;
	/** The call as the code writes it, when it does. */
	call?: string;
	label: string;
	/**
	 * `slider`: a `slider(...)` or a constant holding one, which moves live. `literal`: a plain number, written on
	 * mouse-up. `modulated`: a pattern or a signal, which the knob does not touch. `text`: a name (`s`, `vowel`).
	 * `missing`: the card has no such call yet; a knob turned writes it.
	 */
	kind: 'slider' | 'literal' | 'modulated' | 'text' | 'missing';
	value?: number;
	/** The argument as it is in the code. */
	text?: string;
	/** The slider's index in the model (`MixerSlider.index`). */
	slider?: number;
	min: number;
	max: number;
	def: number;
	log?: boolean;
	step?: number;
	/** Where the argument is in the code. */
	from?: number;
	to?: number;
}

export interface RackCall {
	name: string;
	/** From the `.` before the name to the closing parenthesis. Inside a comment when the card is bypassed. */
	from: number;
	to: number;
}

export interface RackCard {
	/** The kind for an audio or send card (`lowpass`); `p<n>` for the nth pattern call; `source`; `o<n>` for others. A bypassed one gets `~<n>`. */
	id: string;
	kind: string;
	title: string;
	section: RackSection;
	/** Its place in the sound: superdough's order for audio and sends, the code's for pattern FX. */
	order: number;
	bypassed: boolean;
	calls: RackCall[];
	params: RackParam[];
	/** The block comment that holds a bypassed card. */
	comment?: { from: number; to: number };
	/** Bypass, reorder and Pin are offered: not for the Source, a duck or an orbit. */
	bypassable: boolean;
}

export interface Rack {
	chain: number;
	name: string;
	label: string;
	color?: string;
	cards: RackCard[];
	/** The filter cards as one curve, when the part has a filter or a vowel. */
	filter?: FilterSpec;
	/** What `+ Add effect` offers: audio and send kinds the part does not have, then every pattern FX. */
	addable: { kind: string; title: string; section: RackSection }[];
}

// ---- reading ---------------------------------------------------------------------------


interface SpineItem {
	name: string;
	dot: number;
	end: number;
	args: Node[];
	/** Added to every position of `args`: calls read out of a comment were parsed from its text alone. */
	shift: number;
	comment?: number;
}

/** The calls of a spine `a.b().c()` in the order of the code, and what they hang on (`s("bd")`, `stack(...)`). */
function spineOf(source: string, expression: Node, shift = 0, comment?: number): { root: Node; items: SpineItem[] } {
	const items: SpineItem[] = [];
	let node = expression;
	while (node?.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed) {
		const dot = source.lastIndexOf('.', node.callee.property.start);
		items.push({ name: node.callee.property.name, dot: dot + shift, end: node.end + shift, args: node.arguments, shift, comment });
		node = node.callee.object;
	}
	return { root: node, items: items.reverse() };
}

/** Block comments that hold calls, `/* .dist(2).distvol(.3) *\/`, read as bypassed calls. */
function commentCalls(code: string, comment: { start: number; end: number; value: string }, index: number): SpineItem[] | undefined {
	const inner = comment.value;
	if (!/^\s*\.[A-Za-z_$][\w$]*\s*\(/.test(inner)) return undefined;
	const source = `x${inner}`;
	try {
		const program = parse(source, SONG_PARSE) as unknown as Node;
		const statement = program.body?.[0];
		if (program.body.length !== 1 || statement?.type !== 'ExpressionStatement') return undefined;
		const { root, items } = spineOf(source, statement.expression, comment.start + 2 - 1, index);
		return root?.type === 'Identifier' && root.name === 'x' && items.length ? items : undefined;
	} catch {
		return undefined;
	}
}

function literalNumber(node: Node): number | undefined {
	const n = numberOf(node);
	if (n !== undefined) return n;
	if (node?.type === 'Literal' && typeof node.value === 'string' && /^\s*-?(\d+\.?\d*|\.\d+)\s*$/.test(node.value)) return Number(node.value);
	return undefined;
}

function paramOf(code: string, model: MixerModel, name: string, call: string | undefined, spec: ParamSpec, arg: Node | undefined, shift: number): RackParam {
	const base: RackParam = { name, ...(call ? { call } : {}), label: spec.label, kind: 'missing', min: spec.min, max: spec.max, def: spec.def, ...(spec.log ? { log: true } : {}), ...(spec.step ? { step: spec.step } : {}) };
	if (!arg) return base;
	const from = arg.start + shift;
	const to = arg.end + shift;
	const at = { from, to, text: code.slice(from, to) };
	if (spec.text) return { ...base, ...at, kind: 'text' };
	// A slider (with or without its `.knob(cc)`), inline or through a constant that holds one. Not in a comment: a
	// bypassed slider does not move anything.
	if (!shift) {
		const node = arg.type === 'CallExpression' && arg.callee.property?.name === 'knob' ? arg.callee.object : arg;
		const slider =
			node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'slider'
				? model.sliders.find((s) => s.from === node.arguments[0]?.start)
				: node.type === 'Identifier' ? model.sliders.find((s) => s.constant === node.name) : undefined;
		if (slider) return { ...base, ...at, kind: 'slider', slider: slider.index, value: slider.value, min: slider.min, max: slider.max, ...(slider.step ? { step: slider.step } : {}) };
	}
	const value = literalNumber(arg);
	if (value !== undefined) return { ...base, ...at, kind: 'literal', value };
	return { ...base, ...at, kind: 'modulated' };
}

/** The numbers a modulated cutoff goes between: `sine.range(200, 2000)`, `"<400 800>"`. At most four. */
function ghostsOf(text: string | undefined): number[] {
	if (!text) return [];
	const range = /\.range\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/.exec(text);
	if (range) return [Number(range[1]), Number(range[2])].filter((n) => n > 0);
	const mini = /^\s*["'`]([^"'`]*)["'`]\s*$/.exec(text);
	if (mini && /^[\d.\s<>[\]~,*!@_|]+$/.test(mini[1])) return (mini[1].match(/\d+\.?\d*|\.\d+/g) ?? []).map(Number).filter((n) => n >= 20).slice(0, 4);
	return [];
}

/** The rack of part `chain`: its cards, in the order the sound goes through them. Undefined when the code does not parse. */
export function readRack(code: string, chain: number): Rack | undefined {
	const model = readChains(code);
	if ('error' in model) return undefined;
	const part = model.chains[chain];
	if (!part) return undefined;
	const comments: Comment[] = [];
	let program: Node;
	try {
		program = parse(code, { ...SONG_PARSE, onComment: comments }) as unknown as Node;
	} catch {
		return undefined;
	}
	const statement = chainStatements(code)[chain];
	if (!statement) return undefined;
	const { root, items } = spineOf(code, expressionOf(statement));
	const bypassed = bypassedOf(code, program, statement, comments);
	/** Every call, active first and then each comment's, in the order of the code. */
	const all: SpineItem[] = [...items, ...bypassed.flatMap((b) => b.items)].sort((a, b) => a.dot - b.dot);
	const cards = [rootCard(code, root), ...callCards(code, model, all, bypassed)];
	addMissingKnobs(code, model, cards);
	const sectionOrder: Record<RackSection, number> = { pattern: 0, source: 1, audio: 2, send: 3, other: 4 };
	cards.sort((a, b) => sectionOrder[a.section] - sectionOrder[b.section] || a.order - b.order || (a.calls[0]?.from ?? 0) - (b.calls[0]?.from ?? 0));

	const present = new Set(cards.filter((c) => !c.bypassed).map((c) => c.kind));
	const addable = [
		...GROUPS.filter((g) => g.add && !present.has(g.kind)).map((g) => ({ kind: g.kind, title: g.title, section: g.section })),
		...Object.keys(PATTERN_ADD).map((kind) => ({ kind, title: kind, section: 'pattern' as const })),
	];
	return { chain, name: part.name, label: part.label, ...(part.color ? { color: part.color } : {}), cards, ...filterOf(cards), addable };
}

type Bypassed = { comment: Comment; items: SpineItem[] }[];

/** The comments of the part whose text is calls: inside it, or after its last call up to the next statement. */
function bypassedOf(code: string, program: Node, statement: Node, comments: Comment[]): Bypassed {
	const next = (program.body as Node[]).find((s) => s.start >= statement.end)?.start ?? code.length;
	const bypassed: Bypassed = [];
	comments.forEach((comment) => {
		if (comment.type !== 'Block' || comment.start < statement.start || comment.start >= next) return;
		const found = commentCalls(code, comment, bypassed.length);
		if (found) bypassed.push({ comment, items: found });
	});
	return bypassed;
}

/** The first Source card: what the spine hangs on, titled by its call (`chord`, `note`, `stack (2)`). */
function rootCard(code: string, root: Node): RackCard {
	const rootName = root?.type === 'CallExpression' && root.callee.type === 'Identifier' ? (root.callee.name as string) : undefined;
	const title = rootName === 'stack' ? `stack (${root.arguments.length})` : (rootName ?? 'Source');
	const param: RackParam = { name: rootName ?? 'pattern', label: rootName ?? 'pattern', kind: 'text', text: code.slice(root.start, root.end), from: root.start, to: root.end, min: 0, max: 1, def: 0 };
	return { id: 'source', kind: 'source', title, section: 'source', order: 0, bypassed: false, calls: [], params: [param], bypassable: false };
}

/**
 * A card per call: each Source call and each pattern FX alone, the calls of one device group (and of one comment)
 * together, any other call alone in Other.
 */
function callCards(code: string, model: MixerModel, all: SpineItem[], bypassed: Bypassed): RackCard[] {
	const cards: RackCard[] = [];
	const count = { source: 0, pattern: 0, other: 0 };
	const byKind = new Map<string, RackCard>();
	for (const item of all) {
		const off = item.comment !== undefined;
		const call: RackCall = { name: item.name, from: item.dot, to: item.end };
		const held = off ? bypassed[item.comment!].comment : undefined;
		const commentRange = held ? { comment: { from: held.start, to: held.end } } : {};
		if (!off && SOURCE.has(item.name)) {
			const spec: ParamSpec = SOURCE_TEXT.has(item.name) ? text(item.name) : { label: item.name, min: 0, max: 24, def: 0, step: 1 };
			const params = [paramOf(code, model, item.name, item.name, spec, item.args[0], item.shift)];
			cards.push({ id: `src${count.source++}`, kind: item.name, title: item.name, section: 'source', order: 0, bypassed: false, calls: [call], params, bypassable: false });
			continue;
		}
		const pattern = PATTERN_FX[item.name];
		if (pattern) {
			const n = count.pattern++;
			const params = item.args.flatMap((arg: Node, i: number) => {
				const spec = pattern[i] ?? genericSpec(arg, i);
				return spec ? [paramOf(code, model, `${item.name}#${i}`, item.name, spec, arg, item.shift)] : [];
			});
			cards.push({ id: `p${n}`, kind: item.name, title: item.name, section: 'pattern', order: n, bypassed: off, calls: [call], params, ...commentRange, bypassable: true });
			continue;
		}
		const grouped = BY_CALL.get(item.name);
		if (grouped) {
			const key = off ? `${grouped.group.kind}~${item.comment}` : grouped.group.kind;
			let card = byKind.get(key);
			if (!card) {
				const { kind, title, section, order } = grouped.group;
				card = { id: key, kind, title, section, order, bypassed: off, calls: [], params: [], ...commentRange, bypassable: kind !== 'duck' && kind !== 'orbit' };
				byKind.set(key, card);
				cards.push(card);
			}
			card.calls.push(call);
			const param = paramOf(code, model, grouped.param, item.name, grouped.group.params[grouped.param], item.args[0], item.shift);
			// The same control twice: the later call wins in superdough, so the knob shows it.
			const twice = card.params.findIndex((p) => p.name === grouped.param);
			if (twice >= 0) card.params[twice] = param;
			else card.params.push(param);
			continue;
		}
		const n = count.other++;
		cards.push({ id: off ? `o${n}~` : `o${n}`, kind: item.name, title: item.name, section: 'other', order: 100 + n, bypassed: off, calls: [call], params: [], ...commentRange, bypassable: !item.name.startsWith('_') && item.name !== 'p' });
	}
	return cards;
}

/** The knobs a card could have but the code does not write yet, in the group's order: a turn writes them. */
function addMissingKnobs(code: string, model: MixerModel, cards: RackCard[]): void {
	for (const card of cards) {
		const group = GROUPS.find((g) => g.kind === card.kind);
		if (!group || card.bypassed) continue;
		const order = Object.keys(group.params);
		for (const [name, spec] of Object.entries(group.params)) {
			if (spec.text || card.params.some((p) => p.name === name)) continue;
			// Only the first knobs of a group show when missing: Freq and Q of a filter, not its whole envelope.
			if (order.indexOf(name) > 2) continue;
			card.params.push(paramOf(code, model, name, undefined, spec, undefined, 0));
		}
		card.params.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
	}
}

function genericSpec(arg: Node, i: number): ParamSpec | undefined {
	if (arg?.type === 'ArrowFunctionExpression' || arg?.type === 'FunctionExpression') return undefined;
	const value = literalNumber(arg);
	if (value === undefined) return { label: `arg ${i + 1}`, min: 0, max: 1, def: 0 };
	return { label: `arg ${i + 1}`, min: Math.min(0, value), max: Math.max(1, Math.abs(value) * 2), def: value };
}

/** The filter cards as one curve: the cutoffs and Qs, the slope, the vowel, and where envelopes and patterns move them. */
function filterOf(cards: RackCard[]): { filter?: FilterSpec } {
	const live = cards.filter((c) => !c.bypassed);
	const types: [string, FilterType, string, string, string][] = [
		['highpass', 'highpass', 'hpf', 'hpq', 'hpenv'],
		['bandpass', 'bandpass', 'bpf', 'bpq', 'bpenv'],
		['lowpass', 'lowpass', 'lpf', 'lpq', 'lpenv'],
	];
	const bands: FilterBand[] = [];
	for (const [kind, type, f, q, env] of types) {
		const card = live.find((c) => c.kind === kind);
		const cutoff = card?.params.find((p) => p.name === f);
		if (!card || !cutoff || cutoff.kind === 'missing') continue;
		const qParam = card.params.find((p) => p.name === q);
		const ghosts = cutoff.kind === 'modulated' ? ghostsOf(cutoff.text) : [];
		const value = cutoff.value ?? (ghosts.length ? Math.sqrt(Math.min(...ghosts) * Math.max(...ghosts)) : 1000);
		const envelope = card.params.find((p) => p.name === env);
		if (envelope?.value) ghosts.push(Math.min(20000, value * Math.pow(2, Math.abs(envelope.value))));
		bands.push({ type, freq: value, q: qParam?.value ?? 1, ...(ghosts.length ? { ghosts } : {}), ...(cutoff.kind === 'modulated' ? { modulated: true } : {}) });
	}
	const slopeText = live.find((c) => c.kind === 'ftype')?.params[0]?.text?.replace(/["'`]/g, '').trim();
	const slope: FilterSlope = slopeText === '24db' || slopeText === '2' ? '24db' : slopeText === 'ladder' || slopeText === '1' ? 'ladder' : '12db';
	const vowelText = live.find((c) => c.kind === 'vowel')?.params[0]?.text?.replace(/["'`]/g, '').trim();
	if (!bands.length && !vowelText) return {};
	return { filter: { bands, slope, ...(vowelText ? { vowel: vowelText } : {}) } };
}

// ---- writing ---------------------------------------------------------------------------

export interface RackChange {
	card: string;
	param: string;
	value: number;
}

/** A number as the Rack writes it: rounded to the knob's step, or a thousandth of its range; a frequency to the hertz. */
export function formatRackValue(param: Pick<RackParam, 'min' | 'max' | 'step' | 'log'>, value: number): string {
	const step = param.step ?? (param.max - param.min) / 1000;
	const decimals = step > 0 ? Math.max(0, Math.min(6, Math.ceil(-Math.log10(step) - 1e-9))) : 3;
	return String(Number(value.toFixed(decimals)));
}

function rackOrRefuse(code: string, chain: number): Rack | { refused: string } {
	return readRack(code, chain) ?? { refused: 'The code does not parse right now' };
}

/**
 * Knob turns written as numbers: a literal changes in place (in its quotes when it is a string), a missing call goes
 * right after the card's last call. A slider is moved live by the host and not here; a modulated value is refused.
 */
export function rackValueEdits(code: string, chain: number, changes: RackChange[]): Edits {
	const rack = rackOrRefuse(code, chain);
	if ('refused' in rack) return rack;
	const edits: { from: number; to: number; insert: string }[] = [];
	const inserts = new Map<number, string>();
	for (const change of changes) {
		const card = rack.cards.find((c) => c.id === change.card);
		const param = card?.params.find((p) => p.name === change.param);
		if (!card || !param) return { refused: `No ${change.param} on ${change.card}` };
		if (card.bypassed) return { refused: `${card.title} is bypassed` };
		if (!Number.isFinite(change.value)) return { refused: 'Not a number' };
		const value = formatRackValue(param, change.value);
		if (param.kind === 'modulated' || param.kind === 'text') return { refused: `${param.label} of ${card.title} is not a plain number: edit it in the code` };
		if (param.kind === 'slider' && param.from !== undefined) {
			const inner = /^slider\(\s*/.exec(param.text ?? '');
			if (!inner) return { refused: `${param.label} follows a constant: move its slider` };
			const number = /^-?[\d.]+/.exec((param.text ?? '').slice(inner[0].length));
			if (!number) return { refused: `${param.label}: the slider has no plain number` };
			const at = param.from + inner[0].length;
			edits.push({ from: at, to: at + number[0].length, insert: value });
		} else if (param.kind === 'literal' && param.from !== undefined && param.to !== undefined) {
			const quoted = /^(["'`])/.exec(param.text ?? '');
			edits.push({ from: param.from, to: param.to, insert: quoted ? `${quoted[1]}${value}${quoted[1]}` : value });
		} else {
			const end = card.calls[card.calls.length - 1]?.to;
			if (end === undefined) return { refused: `${card.title} has no call to add ${param.name} to` };
			inserts.set(end, `${inserts.get(end) ?? ''}.${param.name}(${value})`);
		}
	}
	for (const [at, insert] of inserts) edits.push({ from: at, to: at, insert });
	return { edits: edits.sort((a, b) => b.from - a.from) };
}

/** Pin as slider: a plain number becomes `slider(value, min, max)`, so it moves live from then on. */
export function rackPinEdits(code: string, chain: number, cardId: string, name: string): Edits {
	const rack = rackOrRefuse(code, chain);
	if ('refused' in rack) return rack;
	const card = rack.cards.find((c) => c.id === cardId);
	const param = card?.params.find((p) => p.name === name);
	if (!card || !param || card.bypassed) return { refused: `No ${name} on ${cardId}` };
	if (param.kind === 'slider') return { edits: [] };
	const value = param.value ?? param.def;
	const min = Math.min(param.min, value);
	const max = Math.max(param.max, value);
	const step = param.step ? `, ${param.step}` : '';
	const slider = `slider(${formatRackValue(param, value)}, ${min}, ${max}${step})`;
	if (param.kind === 'literal' && param.from !== undefined && param.to !== undefined) return { edits: [{ from: param.from, to: param.to, insert: slider }] };
	if (param.kind === 'missing') {
		const end = card.calls[card.calls.length - 1]?.to;
		if (end === undefined) return { refused: `${card.title} has no call` };
		return { edits: [{ from: end, to: end, insert: `.${param.name}(${slider})` }] };
	}
	return { refused: `${param.label} of ${card.title} is not a plain number` };
}

/**
 * The power LED of a card. On: its calls leave the spine for a block comment where the first one was, the calls
 * between them stay: `.lpf(800).room(.3).lpq(4)` -> `/* .lpf(800).lpq(4) *\/.room(.3)`. Off: they come back out of
 * the comment, which goes when it is empty. One edit either way, so one undo.
 */
export function rackBypassEdits(code: string, chain: number, cardId: string): Edits {
	const rack = rackOrRefuse(code, chain);
	if ('refused' in rack) return rack;
	const card = rack.cards.find((c) => c.id === cardId);
	if (!card) return { refused: `No card ${cardId}` };
	if (!card.bypassable) return { refused: `${card.title} cannot be bypassed` };
	if (!card.bypassed) {
		const calls = [...card.calls].sort((a, b) => a.from - b.from);
		const texts = calls.map((c) => code.slice(c.from, c.to));
		if (texts.some((t) => t.includes('*/'))) return { refused: `${card.title} holds */, which would end the comment` };
		let gaps = '';
		for (let i = 1; i < calls.length; i++) gaps += code.slice(calls[i - 1].to, calls[i].from);
		return { edits: [{ from: calls[0].from, to: calls[calls.length - 1].to, insert: `/* ${texts.join('')} */${gaps}` }] };
	}
	const comment = card.comment!;
	const others = rack.cards.filter((c) => c.comment?.from === comment.from && c !== card).flatMap((c) => c.calls);
	const own = card.calls.map((c) => code.slice(c.from, c.to)).join('');
	const rest = others.sort((a, b) => a.from - b.from).map((c) => code.slice(c.from, c.to)).join('');
	return { edits: [{ from: comment.from, to: comment.to, insert: rest ? `/* ${rest} */${own}` : own }] };
}

/** Pattern FX cards dragged into a new order: the calls swap places, everything else stays where it is. */
export function rackOrderEdits(code: string, chain: number, order: string[]): Edits {
	const rack = rackOrRefuse(code, chain);
	if ('refused' in rack) return rack;
	const cards = rack.cards.filter((c) => c.section === 'pattern');
	if (order.length !== cards.length || !cards.every((c) => order.includes(c.id))) return { refused: 'The pattern FX changed meanwhile' };
	const span = (card: RackCard) => {
		if (!card.bypassed) return { from: card.calls[0].from, to: card.calls[0].to };
		// A bypassed one moves with its comment, when the comment holds it alone.
		return rack.cards.filter((c) => c.comment?.from === card.comment!.from).length === 1 ? card.comment! : undefined;
	};
	const slots = cards.map(span);
	if (slots.some((s) => !s)) return { refused: 'A bypassed pattern FX shares its comment with other calls' };
	const texts = new Map(cards.map((c, i) => [c.id, code.slice(slots[i]!.from, slots[i]!.to)]));
	const edits = slots.map((slot, i) => ({ from: slot!.from, to: slot!.to, insert: texts.get(order[i])! })).filter((e) => code.slice(e.from, e.to) !== e.insert);
	return { edits: edits.sort((a, b) => b.from - a.from) };
}

/**
 * `+ Add effect`: the card's calls with their defaults at the end of the part. `values` overrides the first knobs: the
 * filter curve's double click adds a filter at the frequency clicked.
 */
export function rackAddEdits(code: string, chain: number, kind: string, values?: Record<string, number>): Edits {
	const model = readChains(code);
	if ('error' in model) return { refused: 'The code does not parse right now' };
	const statement = chainStatements(code)[chain];
	if (!statement) return { refused: 'No such part' };
	const end = expressionOf(statement).end;
	const group = GROUPS.find((g) => g.kind === kind);
	let insert = group?.add ?? PATTERN_ADD[kind];
	if (!insert) return { refused: `${kind} cannot be added` };
	if (group) {
		const rack = readRack(code, chain);
		if (rack?.cards.some((c) => c.kind === kind && !c.bypassed)) return { refused: `${group.title} is there already` };
		for (const [name, value] of Object.entries(values ?? {})) {
			const spec = group.params[name];
			if (!spec || !Number.isFinite(value)) continue;
			const written = `.${name}(${formatRackValue(spec, value)})`;
			insert = new RegExp(`\\.${name}\\(`).test(insert) ? insert.replace(new RegExp(`\\.${name}\\([^)]*\\)`), written) : insert + written;
		}
	}
	return { edits: [{ from: end, to: end, insert }] };
}

/** The slope pill: `.ftype('24db')` in place of the part's, or at its end. */
export function rackSlopeEdits(code: string, chain: number, slope: FilterSlope): Edits {
	const rack = rackOrRefuse(code, chain);
	if ('refused' in rack) return rack;
	const param = rack.cards.find((c) => c.kind === 'ftype' && !c.bypassed)?.params[0];
	if (param?.from !== undefined && param.to !== undefined) return { edits: [{ from: param.from, to: param.to, insert: `'${slope}'` }] };
	const statement = chainStatements(code)[chain];
	const end = expressionOf(statement).end;
	return { edits: [{ from: end, to: end, insert: `.ftype('${slope}')` }] };
}

/** The label the engine tags a part's notes with: `$kick`, `$#1` for the second `$:`, empty for a bare song. */
export function engineLabel(model: MixerModel, chain: number): string | undefined {
	const part = model.chains[chain];
	if (!part) return undefined;
	if (part.label === '$') return `$#${model.chains.slice(0, chain).filter((c) => c.label === '$').length}`;
	return part.label;
}
