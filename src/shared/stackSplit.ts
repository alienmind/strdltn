// A part `$high: stack(ring, edge).postgain("<0@112 0.2@64>").orbit(3)` as a part per voice, each with the calls after the
// stack: `$ring: ring.postgain(...).orbit(3)`, `$edge: edge.postgain(...).orbit(3)`. The song sounds the same. A voice inside
// the stack cannot be moved in time with its level, because the level is the stack's; a part of its own can.
import { type AstNode as Node, parseSongWithComments } from './ast.ts';
import { spineRoot } from './chainRouting.ts';
import { chainStatements, expressionOf, readChains } from './chains.ts';
import { must } from './must.ts';
import { memberComment, songParts } from './songParts.ts';
import { steady } from './steady.ts';

/**
 * Calls that do the same to a stack as to each of its members. A function that is not here may look at the notes that
 * sound together (`arp`), draw (`_scope`), or be the song's own.
 */
const PER_VOICE = new Set(
	`gain postgain velocity pan orbit o delay delaytime delayt dt delayfeedback delayfb dfb delaysync room roomsize rsize size sz roomlp rlp roomdim rdim roomfade
	rfade ir dry lpf lp cutoff ctf lpq resonance hpf hp hcutoff hpq hresonance bpf bp bandf bpq bandq ftype djf vowel lpenv lpe lpattack lpa lpdecay lpd lpsustain
	lps lprelease lpr hpenv hpe hpattack hpa hpdecay hpd hpsustain hps hprelease hpr bpenv bpe bpattack bpa bpdecay bpd bpsustain bps bprelease bpr attack att
	decay dec sustain sus release rel adsr ad ar distort dist distortvol distorttype shape crush coarse compressor phaser phaserrate ph phaserdepth phd phasercenter
	phc phasersweep phs tremolo tremolosync tremolodepth clip legato speed cut bank s sound note n scale transpose trans scaleTranspose add sub mul detune unison
	spread fm fmh vib vibmod penv color mask struct ribbon rib fast slow early late rev every firstOf lastOf when sometimes sometimesBy often rarely degrade
	degradeBy jux juxBy off echo ply swingBy swing cpm duck duckorbit duckdepth duckonset duckattack hush`.split(/\s+/),
);

/** The stack a part plays and the calls after it, from the first. */
function stackOf(expression: Node): { root: Node; calls: string[] } | undefined {
	const root = spineRoot(expression);
	if (root?.type !== 'CallExpression' || root.callee.type !== 'Identifier' || root.callee.name !== 'stack') return undefined;
	const calls: string[] = [];
	for (let node = expression; node !== root; node = node.callee.object) calls.unshift(node.callee.computed ? '' : String(node.callee.property.name));
	return { root, calls };
}

/** Whether a call after the stack of `chain` changes from bar to bar: a voice moved inside the stack would leave it behind. */
export function stackVaries(code: string, chain: number): boolean {
	const expression = expressionOf(chainStatements(code)[chain]);
	const stack = stackOf(expression);
	return !!stack && !steady(expressionOf(chainStatements(`s("x")${code.slice(stack.root.end, expression.end)}`)[0]));
}

/** The comments between the voices, which would be lost: all but those that name a voice. */
function commentsOf(code: string, root: Node, names: readonly (string | undefined)[]): { at: number; text: string }[] {
	const members = root.arguments as Node[];
	return parseSongWithComments(code).comments.flatMap((comment) => {
		const text = String(comment.value).trim().replace(/\s*\n\s*/g, ' ');
		const between = comment.start > root.start && comment.end < root.end && !members.some((m) => m.start <= comment.start && comment.end <= m.end);
		return between && !names.includes(text.slice(0, 40)) ? [{ at: comment.start, text }] : [];
	});
}

/** The song with a part for each voice of part `chain`, in the order of the stack. */
export function splitStack(code: string, chain: number): { code: string } | { refused: string } {
	const model = readChains(code);
	if ('error' in model) return { refused: 'the code does not parse right now' };
	const statement = must(chainStatements(code)[chain], 'the part of a stack');
	const expression = expressionOf(statement);
	const stack = stackOf(expression);
	const group = model.stacks.find((g) => g.chain === chain && g.member === undefined);
	const part = must(model.chains[chain], 'the part of a stack');
	if (!stack || !group) return { refused: 'the part is no stack' };
	const other = stack.calls.find((name) => !PER_VOICE.has(name));
	if (other !== undefined) return { refused: `its stack goes through .${other || '[...]'}(), which cannot be given to each voice alone` };
	const members = group.members.map((i) => must(model.members[i], 'a member of a stack'));
	if (members.length !== stack.root.arguments.length || members.some((m) => m.stack !== undefined || !m.mutable)) return { refused: 'its stack holds something that cannot be a part of its own' };

	const calls = code.slice(stack.root.end, expression.end);
	const names = songParts(code).filter((p) => p.chain === chain).map((p) => p.name);
	const comments = commentsOf(code, stack.root, members.map((m) => memberComment(code, m.from)));
	const label = labels(model.chains.map((c) => c.label));
	const eol = code.includes('\r\n') ? '\r\n' : '\n';
	const indent = /[ \t]*$/.exec(code.slice(0, statement.start))?.[0] ?? '';
	const lines = members.flatMap((m, i) => {
		const above = comments.filter((c) => c.at < m.from && c.at > (members[i - 1]?.to ?? 0)).map((c) => `// ${c.text}`);
		const text = code.slice(m.from, m.to);
		const awake = m.muted ? text.replace(/\s*\.hush\(\)$/, '') : text;
		const mark = part.muted || awake !== text ? '_' : part.solo ? 'S' : '';
		return [...above, `${mark}$${label(names[i] ?? '')}: ${awake}${calls}`];
	});
	lines.push(...comments.filter((c) => c.at > must(members.at(-1), 'a voice').to).map((c) => `// ${c.text}`));
	return { code: code.slice(0, statement.start) + lines.join(eol + indent) + code.slice(expression.end) };
}

/** Labels no part of the song has: `edge`, `edge2`. */
function labels(used: readonly string[]): (name: string) => string {
	const taken = new Set(used.map((label) => label.replace(/^[_S]*\$/, '')));
	return (name) => {
		const base = name.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'part';
		let label = base;
		for (let i = 2; taken.has(label); i++) label = `${base}${i}`;
		taken.add(label);
		return label;
	};
}
