// A song whose instruments are all inside one `arrange([bars, stack(...)], ...)` shows as one track: the Arrangement has
// a lane per part, and the song has one part. `planReorganize` takes that arrange apart and writes one part per
// instrument, each with its clips and one `"<Hook@8 ~@4>".pickRestart({ Hook: ... })` that says when they play.
//
//     const drive = stack(kick, snare)                     $kick: "<~@4 Drive@8>".pickRestart({ Drive: kick })
//     arrange([4, pad], [8, stack(drive, pad)])     ->     $snare: "<~@4 Drive@8>".pickRestart({ Drive: snare })
//                                                          $pad: "<A@4 A@8>".pickRestart({ A: pad })
//
// `pickRestart` starts a clip again at every run, as `arrange` starts its pattern again in every entry. A call after a
// stack goes to each member (`drive.mask(...)`). That holds for the calls people write there, not for every function, so
// the host compares the notes of both songs in the engine before it writes one (src/shared/sameNotes.ts).
import { type AstNode as Node, parseSong, parseSongWithComments } from './ast.ts';
import { chainStatements, expressionOf, readChains } from './chains.ts';
import { isReference, walk } from './chainWalk.ts';
import { parseArrangement } from './controls.ts';
import { must } from './must.ts';
import { CLIP_KEY, nextKey, type Run, writeRuns } from './partClips.ts';

export interface ReorganizePlan {
	code: string;
	/** The names of the new parts. */
	tracks: string[];
	/** The song's length. */
	bars: number;
	/** Some section plays two instruments at once, which one track hides. A verse and a chorus in turn do not. */
	layered: boolean;
}

/** What one instrument plays over a stretch of the song: `code` for `bars` bars, or nothing. */
interface Take {
	bars: number;
	code?: string;
	/** The name of the stack it came from, for the clip's name. */
	from?: string;
}

/** Instruments by name, each with takes that add up to the same bars. */
type Lanes = Map<string, Take[]>;

/** The song cannot be taken apart; the message says why. */
class Refusal extends Error {}

/** Calls that play their arguments in turn: `cat(phrase, silence)` is still the phrase. */
const IN_TURN = new Set(['cat', 'slowcat', 'seq', 'sequence', 'fastcat']);

/** The song with one part per instrument, or why it is not rewritten. */
export function planReorganize(code: string): ReorganizePlan | { refused: string } {
	try {
		return new Reorganizer(code).plan();
	} catch (error) {
		if (error instanceof Refusal) return { refused: error.message };
		// The parser's own error: the song does not parse while it is being typed.
		if (error instanceof SyntaxError) return { refused: 'the code does not parse right now' };
		throw error;
	}
}

class Reorganizer {
	private readonly consts = new Map<string, Node>();
	private readonly code: string;

	constructor(code: string) {
		this.code = code;
		for (const statement of parseSong(code).body as Node[]) {
			if (statement.type !== 'VariableDeclaration' || statement.kind !== 'const') continue;
			for (const d of statement.declarations as Node[]) if (d.id.type === 'Identifier' && d.init) this.consts.set(d.id.name, d.init);
		}
	}

	plan(): ReorganizePlan {
		const { statement, arranged, after } = this.arrangedPart();
		const sections = this.entries(arranged);
		if (sections.length < 2) throw new Refusal('the song has no sections to take apart');
		const bars = sections.reduce((sum, section) => sum + section.bars, 0);
		const header = /^[ \t]*\/\/[ \t]*@length[ \t]+([\d.]+)[^\n]*\n?/m.exec(this.code);
		if (header && Number(header[1]) !== bars) throw new Refusal(`its @length is ${header[1]} bars, its sections are ${bars}`);
		const stretches = sections.map((section) => ({ bars: section.bars, lanes: this.expand(section.node, section.bars) }));
		const lanes = inSequence(stretches);
		if (lanes.size < 2) throw new Refusal('the song has one instrument');
		if ([...lanes.values()].some((takes) => takes.some((take) => !Number.isInteger(take.bars)))) throw new Refusal('its sections are not whole bars');
		const names = this.trackNames([...lanes.keys()]);
		const parts = [...lanes].map(([voice, takes]) => ({ name: must(names.get(voice), 'a track name'), takes }));
		const lines = parts.map((part) => partLine(part.name, part.takes, after));
		const text = [...this.comments(arranged), ...this.sectionList(statement.start, sections, [...lanes.values()]), ...lines].join('\n');
		let code = this.code.slice(0, statement.start) + text + this.code.slice(statement.end);
		if (header) code = code.slice(0, header.index) + code.slice(header.index + header[0].length);
		return { code: this.withoutUnused(code), tracks: parts.map((part) => part.name), bars, layered: stretches.some((stretch) => stretch.lanes.size > 1) };
	}

	/** The one part that plays an `arrange` of sections, and the calls after it. */
	private arrangedPart(): { statement: Node; arranged: Node; after: string } {
		const found = chainStatements(this.code).flatMap((statement) => {
			const expression = expressionOf(statement);
			let head = expression;
			while (head?.type === 'CallExpression' && head.callee.type === 'MemberExpression') head = head.callee.object;
			if (head?.type !== 'CallExpression' || head.callee.type !== 'Identifier' || head.callee.name !== 'arrange') return [];
			return [{ statement, arranged: head, after: this.code.slice(head.end, expression.end) }];
		});
		const [only] = found;
		if (!only || found.length > 1) throw new Refusal('the song is not one arrange(...) of sections');
		const label = only.statement.type === 'LabeledStatement' ? String(only.statement.label.name) : '';
		if (/^_|_$|^S./.test(label)) throw new Refusal('the arranged part is muted or soloed');
		return only;
	}

	/** The `[bars, pattern]` entries of an arrange. */
	private entries(arranged: Node): { bars: number; node: Node }[] {
		return (arranged.arguments as Node[]).map((entry) => {
			const [bars, node] = entry.type === 'ArrayExpression' && entry.elements.length === 2 ? entry.elements : [];
			if (bars?.type !== 'Literal' || typeof bars.value !== 'number' || !(bars.value > 0) || !node) throw new Refusal('its sections are made by code, not written as [bars, pattern]');
			return { bars: bars.value, node };
		});
	}

	/** What each instrument of `node` plays over `bars` bars. */
	private expand(node: Node, bars: number, from?: string): Lanes {
		if (this.isSilent(node)) return new Map();
		if (!this.isGroup(node)) return new Map([[this.voiceOf(node), [{ bars, code: this.text(node), ...(from ? { from } : {}) }]]]);
		if (node.type === 'Identifier') return this.expand(must(this.consts.get(node.name), 'a const'), bars, from ?? node.name);
		if (node.callee.type === 'MemberExpression') {
			const calls = this.code.slice(node.callee.object.end, node.end);
			return wrapped(this.expand(node.callee.object, bars, from), (code) => `${code}${calls}`);
		}
		if (node.callee.name === 'stack') return together((node.arguments as Node[]).map((member) => this.expand(member, bars, from)));
		if (node.callee.name === 'arrange') return this.nested(node, bars, from);
		return wrapped(this.expand(node.arguments[0], bars, from), (code) => `${node.callee.name}(${code})`);
	}

	/** An arrange inside a section: its entries, again and again until the section is full. */
	private nested(node: Node, bars: number, from?: string): Lanes {
		const entries = this.entries(node);
		const length = entries.reduce((sum, entry) => sum + entry.bars, 0);
		if (bars % length) throw new Refusal(`an arrange of ${length} bars does not fit a section of ${bars}`);
		const round = entries.map((entry) => ({ bars: entry.bars, lanes: this.expand(entry.node, entry.bars, from) }));
		return inSequence(Array.from({ length: bars / length }, () => round).flat());
	}

	/** Whether `node` is several instruments: a stack or an arrange, by itself, by name, or with calls after or around it. */
	private isGroup(node: Node, seen: readonly string[] = []): boolean {
		if (node.type === 'Identifier') {
			const init = this.consts.get(node.name);
			return !!init && !seen.includes(node.name) && this.isGroup(init, [...seen, node.name]);
		}
		if (node.type !== 'CallExpression') return false;
		if (node.callee.type === 'MemberExpression') return !node.callee.computed && this.isGroup(node.callee.object, seen);
		if (node.callee.type !== 'Identifier') return false;
		if (node.callee.name === 'arrange') return true;
		// `const chord = stack("c3", "e3").s("piano")` is one instrument: a group stacks things that have names or sounds.
		if (node.callee.name === 'stack') return (node.arguments as Node[]).every((member) => this.isSilent(member) || this.isGroup(member, seen) || this.namedVoice(member) !== undefined);
		return this.isHelper(node) && this.isGroup(node.arguments[0], seen);
	}

	/** `stops(x)` of the song's own `const stops = x => x.mask(...)`: one pattern in, one out. */
	private isHelper(node: Node): boolean {
		const helper = node.callee.type === 'Identifier' ? this.consts.get(node.callee.name) : undefined;
		return helper?.type === 'ArrowFunctionExpression' && helper.params.length === 1 && node.arguments.length === 1;
	}

	private isSilent(node: Node): boolean {
		if (node.type === 'Literal') return typeof node.value === 'string' && /^\s*[~-]?\s*$/.test(node.value);
		if (node.type !== 'Identifier') return false;
		const init = this.consts.get(node.name);
		return node.name === 'silence' || (!!init && init !== node && this.isSilent(init));
	}

	private voiceOf(node: Node): string {
		return this.namedVoice(node) ?? 'part';
	}

	/** The instrument `node` plays, by the const it comes from or by its sound. */
	private namedVoice(node: Node): string | undefined {
		if (node.type === 'Identifier') {
			const init = this.consts.get(node.name);
			if (!init) return undefined;
			// `const stamp = cat(bell, silence)` is the bell with rests, not another instrument.
			const turns = init.type === 'CallExpression' && init.callee.type === 'Identifier' && IN_TURN.has(init.callee.name);
			return (turns ? this.commonVoice(init.arguments) : undefined) ?? node.name;
		}
		if (node.type !== 'CallExpression') return undefined;
		if (node.callee.type === 'MemberExpression') {
			let head = node;
			while (head.type === 'CallExpression' && head.callee.type === 'MemberExpression') head = head.callee.object;
			return head.type === 'Identifier' || this.consts.has(head.callee?.name) ? this.namedVoice(head) : this.soundOf(node);
		}
		if (node.callee.type !== 'Identifier') return undefined;
		if (IN_TURN.has(node.callee.name)) return this.commonVoice(node.arguments);
		if (this.isHelper(node)) return this.namedVoice(node.arguments[0]);
		return this.consts.has(node.callee.name) ? node.callee.name : this.soundOf(node);
	}

	/** The one instrument all of `nodes` play, rests aside. */
	private commonVoice(nodes: Node[]): string | undefined {
		const voices = new Set(nodes.filter((node) => !this.isSilent(node)).map((node) => (node.type === 'SpreadElement' ? undefined : this.namedVoice(node))));
		return voices.size === 1 ? [...voices][0] : undefined;
	}

	/** The first word of `s("...")` in a chain written in place. */
	private soundOf(node: Node): string | undefined {
		for (let at = node; at?.type === 'CallExpression'; at = at.callee.type === 'MemberExpression' ? at.callee.object : undefined) {
			const name = at.callee.type === 'MemberExpression' ? at.callee.property.name : at.callee.name;
			const [sound] = at.arguments;
			if ((name === 's' || name === 'sound') && typeof sound?.value === 'string') return /[A-Za-z]\w*/.exec(sound.value)?.[0];
		}
		return undefined;
	}

	/** The code of one instrument, in brackets when a call after it would bind to a piece of it. */
	private text(node: Node): string {
		const text = this.code.slice(node.start, node.end);
		return ['Identifier', 'CallExpression', 'MemberExpression', 'Literal'].includes(node.type) ? text : `(${text})`;
	}

	/** A label for each voice that no part of the song has. A `_` at an end would mute it. */
	private trackNames(voices: string[]): Map<string, string> {
		const model = readChains(this.code);
		const taken = new Set('error' in model ? [] : model.chains.map((chain) => chain.label.replace(/^\$/, '')));
		return new Map(
			voices.map((voice) => {
				const base = voice.replace(/^_+|_+$/g, '') || 'part';
				let name = base;
				for (let i = 2; taken.has(name); i++) name = `${base}${i}`;
				taken.add(name);
				return [voice, name];
			}),
		);
	}

	/** The comments between the sections, which say what they are: kept above the parts. */
	private comments(arranged: Node): string[] {
		const kept = parseSongWithComments(this.code).comments.filter((comment) => comment.start > arranged.start && comment.end < arranged.end);
		if (!kept.length) return [];
		return [...kept.map((comment) => `// ${comment.value.trim().replace(/\s*\n\s*/g, ' ')}`), ''];
	}

	/** The list that names the sections in the views: `// 0 INTRO  1 DROP`. An arrange inside a section adds bounds. */
	private sectionList(before: number, sections: { bars: number; node: Node }[], lanes: Take[][]): string[] {
		const bounds = new Set(lanes.flatMap((takes) => runBounds(takes)));
		const written = new Map(parseArrangement(this.code).sections?.map((section) => [section.start, section.label]));
		const names: string[] = [];
		let start = 0;
		sections.forEach((section, index) => {
			const end = start + section.bars;
			const name = this.sectionName(section.node, written.get(start)) ?? `S${index + 1}`;
			const inside = [...bounds].filter((bound) => bound > start && bound <= end).length;
			for (let i = 0; i < inside; i++) names.push(i ? `${name}-${i + 1}` : name);
			start = end;
		});
		if (names.length < 2) return [];
		const list = names.map((name, index) => `${index} ${name}`).join('  ');
		// The blank line keeps the list apart from a comment above, whose numbers would be read as part of it.
		return [...(/\/\/[^\n]*\n[ \t]*$/.test(this.code.slice(0, before)) ? [''] : []), `// ${list}`, ''];
	}

	/** A section's name as one word: the comment its author gave it (`[4, x], // INTRO`), else the name of its pattern. */
	private sectionName(node: Node, written: string | undefined): string | undefined {
		const pattern = node.type === 'Identifier' && !this.isSilent(node) ? String(node.name) : undefined;
		// Without a comment `written` comes from the entry's own code: `stack` is no name for a section.
		const fromCode = written === node.callee?.name || (node.type === 'Identifier' && written === node.name);
		for (const name of [fromCode ? undefined : written, pattern]) {
			const word = (name ?? '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
			if (/^[A-Z][A-Z0-9]*$/.test(word)) return word;
		}
		return undefined;
	}

	/** The code without the stacks that only the old arrange used. */
	private withoutUnused(code: string): string {
		for (;;) {
			const program = parseSong(code);
			const used = new Set<string>();
			walk(program, [], (node, parents) => {
				if (node.type === 'Identifier' && isReference(node, parents.at(-1)) && !isParameter(node.name, parents)) used.add(node.name);
			});
			const unused = (program.body as Node[]).find((statement) => {
				const [only] = statement.type === 'VariableDeclaration' && statement.declarations.length === 1 ? statement.declarations : [];
				return only?.id.type === 'Identifier' && !used.has(only.id.name) && this.consts.has(only.id.name) && this.isGroup({ type: 'Identifier', name: only.id.name });
			});
			if (!unused) return code;
			const lineEnd = /^[ \t;]*\n?/.exec(code.slice(unused.end))?.[0].length ?? 0;
			code = code.slice(0, unused.start) + code.slice(unused.end + lineEnd);
		}
	}
}

/** Whether `name` is a parameter of a function around it: `(cut) => x.lpf(cut)` does not read a const `cut`. */
function isParameter(name: string, parents: Node[]): boolean {
	return parents.some((parent) => /Function/.test(parent.type) && (parent.params as Node[]).some((param) => param.type === 'Identifier' && param.name === name));
}

function wrapped(lanes: Lanes, wrap: (code: string) => string): Lanes {
	return new Map([...lanes].map(([voice, takes]) => [voice, takes.map((take) => (take.code === undefined ? take : { ...take, code: wrap(take.code) }))]));
}

/** Lanes that play at the same time. An instrument in two of them plays both. */
function together(list: Lanes[]): Lanes {
	const out: Lanes = new Map();
	for (const lanes of list) {
		for (const [voice, takes] of lanes) {
			const there = out.get(voice);
			if (!there) out.set(voice, takes);
			else if (there.length !== takes.length || there.some((take, i) => take.bars !== takes[i]?.bars)) throw new Refusal(`${voice} plays twice at once, in stretches of different lengths`);
			else out.set(voice, there.map((take, i) => both(take, must(takes[i], 'a take'))));
		}
	}
	return out;
}

function both(a: Take, b: Take): Take {
	if (a.code === undefined) return b;
	return b.code === undefined ? a : { ...a, code: `stack(${a.code}, ${b.code})` };
}

/** Lanes that play one after the other, with a rest where an instrument does not play. */
function inSequence(stretches: { bars: number; lanes: Lanes }[]): Lanes {
	const voices = new Set(stretches.flatMap((stretch) => [...stretch.lanes.keys()]));
	return new Map([...voices].map((voice) => [voice, stretches.flatMap((stretch) => stretch.lanes.get(voice) ?? [{ bars: stretch.bars }])]));
}

/** The bars where the runs of a part end, as its selector is written (neighboring rests are one). */
function runBounds(takes: Take[]): number[] {
	let bar = 0;
	return takes.flatMap((take, i) => {
		bar += take.bars;
		const next = takes[i + 1];
		return next && take.code === undefined && next.code === undefined ? [] : [bar];
	});
}

/** `$kick: "<~@4 Drive@8>".pickRestart({ Drive: kick })` and the calls that came after the arrange. */
function partLine(name: string, takes: Take[], after: string): string {
	const keys = new Map<string, string>();
	const runs = takes.map((take): Run => {
		if (take.code === undefined) return { bars: take.bars };
		let key = keys.get(take.code);
		if (!key) {
			key = clipKey(take.from, [...keys.values()]);
			keys.set(take.code, key);
		}
		return { key, bars: take.bars };
	});
	return `$${name}: "${writeRuns(runs)}".pickRestart({ ${[...keys].map(([code, key]) => `${key}: ${code}`).join(', ')} })${after}`;
}

/** The stack's name with a capital, `Hook`, `Hook2`; `A`, `B` for an instrument that came from no named stack. */
function clipKey(from: string | undefined, taken: string[]): string {
	const name = from ? from.charAt(0).toUpperCase() + from.slice(1) : '';
	if (!CLIP_KEY.test(name)) return nextKey(taken);
	for (let i = 1; ; i++) {
		const key = i > 1 ? `${name}${i}` : name;
		if (!taken.includes(key)) return key;
	}
}

/** Whether to offer it for a song just opened: it can be taken apart, and its sections would show the same length. */
export function worthReorganizing(code: string): ReorganizePlan | undefined {
	if (!/\barrange\s*\(/.test(code)) return undefined;
	const plan = planReorganize(code);
	if ('refused' in plan || !plan.layered) return undefined;
	return parseArrangement(plan.code).lengthCycles === plan.bars ? plan : undefined;
}
