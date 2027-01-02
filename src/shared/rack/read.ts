// The Rack of the Devices view: the calls of one part as device cards, laid out left to right as the sound goes
// through them. Pattern FX first, in the order of the code, since they change what plays and their order matters;
// then the Source (what the part starts from, then each call that picks the sound or the notes, a card each); then
// the Audio FX in superdough's own order, which is fixed whatever order the code writes them in; then the sends of the
// orbit; then the rest. A component (components/) makes one card of the calls it claims: `.delay(.4).delaytime(.375)`
// is one Delay card with two knobs. Every other call is a generic card titled by its name, with a knob or a text per
// argument as upstream's reference declares them (`signatures`), so a function upstream adds later gets its card
// without a line here. See "Rack" in doc/ARCHITECTURE.md.
//
// To change the behavior, add a case to rack.test.ts or generic.test.ts first.
import { type MixerModel, readChains } from '../chains.ts';
import { type AstNode as Node, parseSongWithComments } from '../ast.ts';
import { constNamed, type Followed, follow, followedText, sharedAt } from '../follow.ts';
import { must } from '../must.ts';
import { PATTERN_ADD, PATTERN_FX, patternFile, placeOf, PLACES, resolvedCalls, SILENT, SOURCE, SOURCE_TEXT } from './calls.ts';
import { claimOf, COMPONENT_CARDS, componentCard } from './components/index.ts';
import { filterOf } from './components/lpf.ts';
import { FAMILIES, familyOf } from './faces.ts';
import { isModulator, MODULATORS, modulatorParams, modulatorTarget, mapPlace } from './modulators.ts';
import { argParams, paramOf } from './params.ts';
import { type ChainPlace, chainPlace } from './place.ts';
import { argSpec, KNOWN, saysRange, text } from './ranges.ts';
import { type Bypassed, bypassedOf, type SpineItem, spineOf } from './spine.ts';
import { chainPieces } from './summary.ts';
import { curveOfText } from '../valueCurve.ts';
import { functionKind, READY_FUNCTIONS, runsOnce, SONG_FUNCTIONS } from '../songFunctions.ts';
import type { ComponentCard, ParamSpec, Rack, RackAddable, RackCall, RackCard, RackParam, RackSection, Signature } from './types.ts';

export type Signatures = readonly Signature[];

const indexes = new WeakMap<Signatures, Map<string, Signature>>();

/** The reference by every name: a function's own name first, then its synonyms. */
function indexOf(signatures: Signatures): Map<string, Signature> {
	let index = indexes.get(signatures);
	if (index) return index;
	index = new Map();
	for (const s of signatures) if (!index.has(s.name)) index.set(s.name, s);
	for (const s of signatures) for (const synonym of s.synonyms ?? []) if (!index.has(synonym)) index.set(synonym, s);
	indexes.set(signatures, index);
	return index;
}

const SECTION_ORDER: Record<RackSection, number> = { pattern: 0, source: 1, audio: 2, send: 3, other: 4 };

/** The rack of the chain `chain`, a part or the body of a function (place.ts): its cards, in the order the sound goes through them. Undefined when the code does not parse. */
export function readRack(code: string, chain: number, signatures: Signatures = []): Rack | undefined {
	const whole = readChains(code);
	if ('error' in whole) return undefined;
	const place = chainPlace(code, whole, chain);
	if (!place) return undefined;
	const { declared } = place;
	const model = declared ? modelInBody(whole, declared.body.names) : whole;
	let parsed: ReturnType<typeof parseSongWithComments>;
	try {
		parsed = parseSongWithComments(code);
	} catch {
		// readChains parsed it: unreachable, and a Rack of nothing is the answer anyway.
		return undefined;
	}
	const { root, items } = spineOf(code, follow(parsed.program, place.expression, declared?.body.names));
	const bypassed = bypassedOf(place, parsed.comments);
	/** Every call, active first and then each comment's, in the order of the code. */
	const all: SpineItem[] = [...items, ...bypassed.flatMap((b) => b.items)].sort((a, b) => a.dot - b.dot);
	const docs = indexOf(signatures);
	// The pattern a function works on is whatever the part sends: nothing to show or to turn.
	const pattern = declared && root?.type === 'Identifier' && root.name === declared.body.names.at(-1);
	const cards = [...(pattern ? [] : [rootCard(code, root)]), ...new CardReader(code, model, bypassed, docs).read(all)];
	addMissingKnobs(code, model, cards);
	for (const card of cards) {
		if (componentCard(card.kind)) card.resolves = resolvedCalls(card.calls);
		if (SILENT.has(docs.get(card.kind)?.name ?? card.kind)) card.silent = true;
		// The pictures are of the notes of a part: a body has none.
		const face = !declared && (card.section === 'pattern' || card.section === 'source') ? familyOf(card.id === 'source' ? card.title : card.kind, docs.get(card.kind))?.face : undefined;
		if (face) card.face = face;
	}
	if (declared) markBody(code, declared, cards);
	for (const card of cards) markFollowed(code, card);
	cards.sort((a, b) => SECTION_ORDER[a.section] - SECTION_ORDER[b.section] || a.order - b.order || (a.calls[0]?.from ?? 0) - (b.calls[0]?.from ?? 0));
	const addable = addableOf(cards, signatures, docs).filter(({ kind }) => !declared || kind !== functionKind(declared.name));
	return { chain, name: place.name, label: place.label, ...(place.color ? { color: place.color } : {}), cards, pieces: chainPieces(code, cards), ...filterOf(cards), addable };
}

/** The sliders a body can read: a constant with the name of an argument is not the one meant there. */
const modelInBody = (model: MixerModel, names: readonly string[]): MixerModel => ({ ...model, sliders: model.sliders.filter((slider) => slider.constant === undefined || !names.includes(slider.constant)) });

/** What a body adds to its controls: who else an edit changes, the arguments read there, and which sliders a hand moves live. */
function markBody(code: string, { name, users, body }: NonNullable<ChainPlace['declared']>, cards: RackCard[]): void {
	const once = runsOnce(code, name);
	for (const param of cards.flatMap((card) => card.params)) {
		const { from, to } = param;
		// Written in a const the chain starts from: that is where it is shared.
		if (from !== undefined && (from < body.from || from > body.to)) continue;
		param.shared = { name: functionKind(name), parts: users.length };
		if (from === undefined || to === undefined) continue;
		const args = body.uses.filter((use) => use.from >= from && use.to <= to).map((use) => use.name);
		if (args.length) param.args = [...new Set(args)];
		// Without its index the slider is written when the hand lets go, as a plain number is.
		if (!once && param.slider !== undefined && /^slider\(/.test(param.text ?? '')) delete param.slider;
	}
}

/** The first Source card: what the spine hangs on, titled by its call (`chord`, `note`, `stack (2)`). */
function rootCard(code: string, root: Node): RackCard {
	const rootName = root?.type === 'CallExpression' && root.callee.type === 'Identifier' ? (root.callee.name as string) : undefined;
	const title = rootName === 'stack' ? `stack (${root.arguments.length})` : (rootName ?? 'Source');
	const param: RackParam = { name: rootName ?? 'pattern', label: rootName ?? 'pattern', kind: 'text', ...rootPlace(code, root), min: 0, max: 1, def: 0 };
	const position = rootName === 'xfade' ? (root.arguments as Node[])[1] : undefined;
	// The two sides of a crossfade are patterns of their own; the device is about where it stands.
	if (position) Object.assign(param, { label: 'pos', text: followedText(code, position), from: position.start, to: position.end });
	return { id: 'source', kind: 'source', title, section: 'source', order: 0, bypassed: false, calls: [], params: [param], bypassable: false };
}

/** The root's code and where it is written. A helper's `s(x)` is written where its argument is: the call around it is the helper's. */
function rootPlace(code: string, root: Node): Pick<RackParam, 'text' | 'from' | 'to'> {
	const text = followedText(code, root);
	if ((root as Followed).after === undefined) return { text, from: root.start, to: root.end };
	const [arg, ...more] = root.arguments as Node[];
	return arg && !more.length && !(arg as Followed).origin ? { text, from: arg.start, to: arg.end } : { text };
}

/** The list of values an argument is, or the const it names holds. */
function listOf(code: string, param: RackParam): RackParam['list'] {
	if (param.kind !== 'modulated' || param.args || param.text === undefined || param.from === undefined || param.to === undefined) return undefined;
	if (curveOfText(param.text)) return { text: param.text, from: param.from, to: param.to };
	const held = /^[A-Za-z_$][\w$]*$/.test(param.text) ? constNamed(code, param.text) : undefined;
	const text = held && code.slice(held.from, held.to);
	return held && curveOfText(text) ? { text: text ?? '', from: held.from, to: held.to, shared: { name: held.name, parts: held.parts } } : undefined;
}

/**
 * A card with a call of a const or a helper: no power LED, as a comment there would switch it off in every part that
 * uses it, and each argument written there says how many parts it changes.
 */
function markFollowed(code: string, card: RackCard): void {
	if (card.calls.some((call) => call.followed)) card.bypassable = false;
	for (const param of card.params) {
		const at = param.from ?? param.insert?.at;
		const shared = param.shared || at === undefined ? undefined : sharedAt(code, at);
		if (shared) param.shared = shared;
		const list = listOf(code, param);
		if (list) param.list = list;
	}
}

/**
 * A card per call: each Source call and each pattern FX alone, the calls a component claims (and of one comment)
 * together, a placed control (`coarse`) once, any other call alone in Other.
 */
class CardReader {
	private readonly cards: RackCard[] = [];
	private readonly count = { source: 0, pattern: 0, modulator: 0, other: 0 };
	/** The cards that gather calls, by kind and comment. */
	private readonly byKey = new Map<string, RackCard>();

	private readonly code: string;
	private readonly model: MixerModel;
	private readonly bypassed: Bypassed;
	private readonly docs: Map<string, Signature>;

	constructor(code: string, model: MixerModel, bypassed: Bypassed, docs: Map<string, Signature>) {
		this.code = code;
		this.model = model;
		this.bypassed = bypassed;
		this.docs = docs;
	}

	read(all: SpineItem[]): RackCard[] {
		all.forEach((item, i) => (isModulator(item.name) ? this.modulator(item, all.slice(0, i)) : this.add(item)));
		return this.cards;
	}

	private add(item: SpineItem): void {
		const off = item.comment !== undefined;
		const call: RackCall = { name: item.name, from: item.dot, to: item.end, ...(item.followed ? { followed: item.followed } : {}) };
		const held = item.comment === undefined ? undefined : must(this.bypassed[item.comment], 'the comment of a bypassed call').comment;
		const base = { bypassed: off, calls: [call], ...(held ? { comment: { from: held.start, to: held.end } } : {}) };
		const signature = this.docs.get(item.name);
		if (!off && SOURCE.has(item.name)) return this.source(item, base);
		const claim = claimOf(item.name, signature);
		const name = signature?.name ?? item.name;
		const placed = claim ? undefined : (placeOf(item.name) ?? placeOf(name));
		if (PATTERN_FX.has(item.name) || (!claim && !placed && (patternFile(signature) || familyOf(item.name)))) {
			const n = this.count.pattern++;
			const params = argParams(this.code, this.model, item, signature);
			this.cards.push({ id: `p${n}`, kind: item.name, title: item.name, section: 'pattern', order: n, ...base, params, bypassable: true, movable: true });
			return;
		}
		if (claim) return this.claimed(item, base, claim.card, claim.param);
		if (placed) {
			const { kind, place } = placed;
			const card = this.gather(off ? `${kind}~${item.comment}` : kind, { kind, title: item.name, section: place.section, order: place.order, bypassable: place.bypassable ?? true }, base);
			const params = argParams(this.code, this.model, item, signature);
			const at = place.several ? card.params.length : 0;
			card.params = place.several ? [...card.params, ...params.map((p, i) => ({ ...p, name: `${kind}#${at + i}` }))] : params;
			return;
		}
		const n = this.count.other++;
		const params = argParams(this.code, this.model, item, signature);
		this.cards.push({ id: off ? `o${n}~` : `o${n}`, kind: name, title: item.name, section: 'other', order: 100 + n, ...base, params, bypassable: !item.name.startsWith('_') && item.name !== 'p', ...(signature?.file === SONG_FUNCTIONS ? { movable: true as const } : {}) });
	}

	/** `.lfo({...})`, `.env({...})` and `.bmod({...})`: a device each, as they add up. `before` holds the calls it may move. */
	private modulator(item: SpineItem, before: SpineItem[]): void {
		const n = this.count.modulator++;
		const off = item.comment !== undefined;
		const held = item.comment === undefined ? undefined : must(this.bypassed[item.comment], 'the comment of a bypassed modulator').comment;
		const params = modulatorParams(this.code, this.model, item);
		const target = modulatorTarget(params, before);
		const place = mapPlace(item);
		this.cards.push({
			id: `m${n}${off ? '~' : ''}`,
			kind: item.name,
			title: MODULATORS[item.name]?.title ?? item.name,
			section: 'audio',
			order: 40 + n,
			bypassed: off,
			calls: [{ name: item.name, from: item.dot, to: item.end, ...(item.followed ? { followed: item.followed } : {}) }],
			...(held ? { comment: { from: held.start, to: held.end } } : {}),
			params,
			...(target ? { target } : {}),
			...(place ? { mapPlace: place } : {}),
			bypassable: true,
		});
	}

	private source(item: SpineItem, base: Pick<RackCard, 'bypassed' | 'calls'>): void {
		const spec = SOURCE_TEXT.has(item.name) ? text(item.name) : { ...knobSpec(item.name, this.docs), label: item.name };
		// `.voicing()` takes nothing: no control.
		const params = item.args[0] ? [paramOf(this.code, this.model, item.name, item.name, spec, item.args[0], item.shift)] : [];
		this.cards.push({ id: `src${this.count.source++}`, kind: item.name, title: item.name, section: 'source', order: 0, ...base, params, bypassable: false });
	}

	/** The card of `key`, made the first time with `head`; a later call adds its own to it. */
	private gather(key: string, head: Pick<RackCard, 'kind' | 'title' | 'section' | 'order' | 'bypassable'>, base: Pick<RackCard, 'bypassed' | 'calls' | 'comment'>): RackCard {
		const known = this.byKey.get(key);
		if (known) {
			known.calls.push(...base.calls);
			return known;
		}
		const card: RackCard = { id: key, ...head, ...base, calls: [...base.calls], params: [] };
		this.byKey.set(key, card);
		this.cards.push(card);
		return card;
	}

	private claimed(item: SpineItem, base: Pick<RackCard, 'bypassed' | 'calls' | 'comment'>, spec: ComponentCard, name: string): void {
		const key = base.bypassed ? `${spec.kind}~${item.comment}` : spec.kind;
		const card = this.gather(key, { kind: spec.kind, title: spec.title, section: spec.section, order: spec.order, bypassable: spec.bypassable ?? true }, base);
		const param = paramOf(this.code, this.model, name, item.name, knobSpec(name, this.docs), item.args[0], item.shift);
		// The same control twice: the later call wins in superdough, so the knob shows it.
		const twice = card.params.findIndex((p) => p.name === name);
		if (twice >= 0) card.params[twice] = param;
		else card.params.push(param);
	}
}

/** The knob of a call a component claims: the table's range, else the reference's, else 0 to 1. */
function knobSpec(name: string, docs: Map<string, Signature>): ParamSpec {
	return argSpec(name, 0, docs.get(name)?.params?.[0] ?? { name, type: 'number', description: '' }, undefined);
}

/** The knobs a component card could have but the code does not write yet: its first `shown` (3), a turn writes them. */
function addMissingKnobs(code: string, model: MixerModel, cards: RackCard[]): void {
	for (const card of cards) {
		const spec = componentCard(card.kind);
		if (!spec || card.bypassed) continue;
		spec.calls.forEach((name, i) => {
			const knob = KNOWN[name]?.[0];
			if (i >= (spec.shown ?? 3) || !knob || (knob.text && !knob.options) || card.params.some((p) => p.name === name)) return;
			card.params.push(paramOf(code, model, name, undefined, knob, undefined, 0));
		});
		card.params.sort((a, b) => spec.calls.indexOf(a.name) - spec.calls.indexOf(b.name));
	}
}

/**
 * What `+ Add effect` offers: the component cards and placed controls the part does not have, in superdough's order,
 * then the pattern FX, then the documented controls of one number whose range the reference says in words. With the reference
 * loaded, a function it does not document is not offered.
 */
function addableOf(cards: RackCard[], signatures: Signatures, docs: Map<string, Signature>): RackAddable[] {
	const present = new Set(cards.filter((c) => !c.bypassed).map((c) => c.kind));
	const documented = (name: string) => !signatures.length || docs.has(name);
	const devices = [
		...COMPONENT_CARDS.filter((c) => c.add).map((c) => ({ kind: c.kind, title: c.title, section: c.section, order: c.order, call: must(c.calls[0], `the first call of ${c.kind}`), group: undefined })),
		...Object.entries(PLACES).filter(([, p]) => p.add).map(([kind, p]) => ({ kind, title: kind, section: p.section, order: p.order, call: kind, group: p.group })),
	]
		.filter((d) => !present.has(d.kind) && documented(d.call))
		.sort((a, b) => SECTION_ORDER[a.section] - SECTION_ORDER[b.section] || a.order - b.order)
		.map(({ kind, title, section, group }) => ({ kind, title, section, ...(group ? { group } : {}) }));
	const modulators = Object.entries(MODULATORS).filter(([kind]) => documented(kind)).map(([kind, { title }]) => ({ kind, title, section: 'audio' as const, group: 'Modulators' }));
	const pattern = Object.keys(PATTERN_ADD).filter(documented).map((kind) => ({ kind, title: kind, section: 'pattern' as const }));
	const families = FAMILIES.flatMap((family) => Object.entries(family.calls).filter(([kind, add]) => add && documented(kind)).map(([kind]) => ({ kind, title: kind, section: 'pattern' as const, group: family.title })));
	const others = signatures.filter((s) => offered(s, docs) && !present.has(s.name) && !SILENT.has(s.name)).map((s) => ({ kind: s.name, title: s.name, section: 'other' as const }));
	const functions = signatures.flatMap(({ name, title, file }) => {
		const group = file === SONG_FUNCTIONS ? 'Functions of this song' : file === READY_FUNCTIONS ? 'Ready-made functions' : undefined;
		return group ? [{ kind: functionKind(name), title: title ?? functionKind(name), section: 'other' as const, group }] : [];
	});
	return [...functions, ...devices, ...modulators, ...pattern, ...families, ...others];
}

/** A documented control of one number, with a range the reference says, that nothing here places already. */
function offered(s: Signature, docs: Map<string, Signature>): boolean {
	const param = s.params?.length === 1 ? s.params[0] : undefined;
	if (s.file !== 'controls.mjs' || !param || !/\bnumber\b/.test(param.type) || !saysRange(param)) return false;
	return docs.get(s.name) === s && !claimOf(s.name, s) && !PLACES[s.name] && !SOURCE.has(s.name) && !(s.synonyms ?? []).some((n) => SOURCE.has(n));
}
