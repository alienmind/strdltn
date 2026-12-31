// What a shared song loses on another page: samples of this user, firmwares, and parts that play to MIDI. The Share dialog
// lists them, and what is chosen instead is written into the copy in the link, never into the song.
//
// To change the behavior, add a case to shareCheck.test.ts first.
import { type AstNode as Node, parseSong } from './ast.ts';
import { labelEdit, type MixerChain, readChains, walk } from './chains.ts';
import { type SoundUse, soundUses } from './songWords.ts';

/** Another sound, the parts muted, or as it is: silent there. */
export type Instead = { sound: string } | 'mute' | 'keep';

export interface MissingUse {
	/** The names of the parts that play it. */
	parts: string[];
	line: number;
	from: number;
	to: number;
}

export interface MissingSound {
	name: string;
	kind: 'sample' | 'firmware' | 'MIDI out';
	uses: MissingUse[];
	/** Its name stands in the code as a sound, so another can take its place. A computed name cannot be replaced. */
	written: boolean;
	/** What the dialog starts with. */
	instead: Instead;
}

/** What people call the hits of a drum kit, by the names of the drum machines. */
const HITS: Readonly<Record<string, RegExp>> = { bd: /^(?:bd|kick)/i, sd: /^(?:sd|snare)/i, cp: /^(?:cp|clap)/i, oh: /^(?:oh|open_?hat)/i, hh: /^(?:hh|ch$|hat|hihat|closed)/i, cr: /^(?:cr$|crash)/i, rd: /^(?:rd$|ride)/i, rim: /^rim/i, lt: /^(?:lt$|tom)/i };
const DRUM_KIT = 'RolandTR909';
const FIRMWARES = new Set(['vibefm1', 'fm1']);
const PLAYS_NOTES = /\b(?:note|n|scale|freq)\s*\(/;

const lineAt = (code: string, at: number): number => code.slice(0, at).split('\n').length;

/** The chains that play what stands at `at`: the one around it, or those that name the constant it is in. */
function chainsAt(code: string, tree: Node, chains: readonly MixerChain[], at: number): number[] {
	const around = chains.findIndex((chain) => chain.from <= at && at < chain.to);
	if (around >= 0) return [around];
	let constant: string | undefined;
	walk(tree, [], (node) => {
		if (node.type === 'VariableDeclarator' && node.start <= at && at < node.end && node.id.type === 'Identifier') constant ??= node.id.name;
	});
	if (!constant) return [];
	const word = new RegExp(`(?<![\\w$.])${constant.replaceAll('$', '\\$')}(?![\\w$])`);
	return chains.flatMap((chain, index) => (word.test(code.slice(chain.from, chain.to)) ? [index] : []));
}

function start(name: string, kind: MissingSound['kind'], playing: string): Instead {
	if (kind === 'MIDI out') return 'keep';
	if (PLAYS_NOTES.test(playing)) return { sound: 'sawtooth' };
	const hit = Object.entries(HITS).find(([, names]) => names.test(name))?.[0];
	return hit ? { sound: `${DRUM_KIT}_${hit}` } : 'keep';
}

/** `own`: the sounds of this user that the song names (`soundsNamed`). */
export function shareCheck(code: string, own: readonly string[]): MissingSound[] {
	const model = readChains(code);
	// The code does not parse: the names are still worth saying.
	if ('error' in model) return own.map((name) => ({ name, kind: 'sample', uses: [], written: false, instead: 'keep' }));
	const tree = parseSong(code);
	const row = (name: string, kind: MissingSound['kind'], places: readonly Pick<SoundUse, 'from' | 'to'>[], written: boolean): MissingSound => {
		const chains = places.map(({ from }) => chainsAt(code, tree, model.chains, from));
		const playing = [...new Set(chains.flat())].map((index) => code.slice(model.chains[index]!.from, model.chains[index]!.to)).join('\n');
		return { name, kind, written, uses: places.map(({ from, to }, i) => ({ parts: chains[i]!.map((index) => model.chains[index]!.name), line: lineAt(code, from), from, to })), instead: written ? start(name, kind, playing) : 'keep' };
	};
	const uses = soundUses(code);
	const samples = own.map((name) => {
		const places = uses.filter((use) => use.name === name);
		if (places.length) return row(name, 'sample', places, true);
		const at = code.search(new RegExp(`(?<![\\w-])${name}(?![\\w-])`));
		return row(name, 'sample', at < 0 ? [] : [{ from: at, to: at + name.length }], false);
	});
	const firmwares = [...FIRMWARES].filter((name) => !own.includes(name)).flatMap((name) => {
		const places = uses.filter((use) => use.name === name);
		return places.length ? [row(name, 'firmware', places, true)] : [];
	});
	const midi: { from: number; to: number }[] = [];
	walk(tree, [], (node) => {
		if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && node.callee.property.name === 'midi') midi.push({ from: node.callee.property.start, to: node.callee.property.end });
	});
	return [...samples, ...firmwares, ...(midi.length ? [row('MIDI', 'MIDI out', midi, false)] : [])];
}

/** The copy for the link: each choice written, and one comment per choice on top that says so. */
export function withInstead(code: string, missing: readonly MissingSound[], choice: (sound: MissingSound) => Instead): string {
	const model = readChains(code);
	if ('error' in model) return code;
	const edits = new Map<number, { from: number; to: number; insert: string }>();
	const said: string[] = [];
	for (const sound of missing) {
		const instead = choice(sound);
		if (instead === 'keep') continue;
		if (instead === 'mute') {
			const parts = new Set(sound.uses.flatMap((use) => use.parts));
			model.chains.forEach((chain, index) => {
				const edit = parts.has(chain.name) && !chain.muted ? labelEdit(code, index, 'mute') : undefined;
				if (edit) edits.set(edit.from, edit);
			});
			said.push(`// strdltn: ${sound.name} is not in the link, its part is muted`);
		} else if (sound.written && /^[\w-]+(?::\d+)?$/.test(instead.sound)) {
			for (const { from, to } of sound.uses) edits.set(from, { from, to, insert: instead.sound });
			said.push(`// strdltn: ${sound.name} -> ${instead.sound}`);
		}
	}
	const changed = [...edits.values()].sort((a, b) => b.from - a.from).reduce((text, { from, to, insert }) => text.slice(0, from) + insert + text.slice(to), code);
	return said.length ? `${said.join('\n')}\n${changed}` : code;
}
