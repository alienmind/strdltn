// MIDI routing of the Faders view: which part sends its notes to which MIDI port and
// channel, read from the song's `.midi(...)` calls, and the edits a purple cable makes.
// See "MIDI routing" under "Mixer" in doc/ARCHITECTURE.md.
//
// A part routes to a device when its own spine (`a.b().c()`, not a call inside a function)
// has `.midi(port)`. The channel is `{ midichannel: n }` of that call, else `.midichan(n)`
// on the same spine, else 1, as in upstream's `.midi()`. Only literals are read: a port
// or channel held in a variable is shown as unknown and never written over.
//
// To change the behavior, add a case to midiRoutes.test.ts first.
import { chainStatements, type Edits, expressionOf, spineCall } from './chains.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = any;

export interface MidiRoute {
	/** The part, by its index in `readChains`. */
	chain: number;
	/** The port as written. '' for `.midi()` without one: upstream's first output. Undefined when it is not a literal. */
	port?: string;
	/** 1 to 16. Undefined when it is not a literal. */
	channel?: number;
}

export interface MidiDevice {
	/** `port#channel`: one strip per port and channel, so a port can have several. */
	key: string;
	port: string;
	channel: number;
	/** The parts routed to it, by index. */
	chains: number[];
	/** A part of the song names it. False: added with `+ device` in this session, no part uses it yet. */
	inCode: boolean;
}

export const deviceKey = (port: string, channel: number) => `${port}#${channel}`;

/** A string literal or a template literal without `${}`. */
function literal(node: Node | undefined): string | undefined {
	if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
	if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0]?.value?.cooked;
	return undefined;
}

function integer(node: Node | undefined): number | undefined {
	return node?.type === 'Literal' && Number.isInteger(node.value) ? (node.value as number) : undefined;
}

function property(object: Node | undefined, name: string): Node | undefined {
	if (object?.type !== 'ObjectExpression') return undefined;
	return object.properties.find((p: Node) => p.type === 'Property' && !p.computed && (p.key.name ?? p.key.value) === name);
}

interface Found {
	midi?: Node;
	chan?: Node;
	/** The node that holds the port: the first argument, or the `port` property of an object. */
	portNode?: Node;
	/** The `midichannel` property of the options. */
	channelProp?: Node;
}

function find(expression: Node): Found {
	const midi = spineCall(expression, ['midi']);
	const chan = spineCall(expression, ['midichan']);
	const first = midi?.arguments[0] as Node | undefined;
	const options = first?.type === 'ObjectExpression' ? first : (midi?.arguments[1] as Node | undefined);
	const portNode = first?.type === 'ObjectExpression' ? property(first, 'port')?.value : first;
	return { midi, chan, portNode, channelProp: property(options, 'midichannel') };
}

/** The routes of the song, one per part with `.midi(...)` on its spine. Undefined when the code does not parse. */
export function readMidiRoutes(code: string): MidiRoute[] | undefined {
	let statements: Node[];
	try {
		statements = chainStatements(code);
	} catch {
		return undefined;
	}
	const routes: MidiRoute[] = [];
	statements.forEach((statement, chain) => {
		const found = find(expressionOf(statement));
		if (!found.midi) return;
		const port = found.portNode === undefined ? '' : literal(found.portNode);
		const channelNode = found.channelProp?.value ?? found.chan?.arguments[0];
		const channel = channelNode === undefined ? 1 : integer(channelNode);
		routes.push({ chain, port, channel: channel !== undefined && channel >= 1 && channel <= 16 ? channel : undefined });
	});
	return routes;
}

/**
 * The strips of the MIDI view: every port and channel a part sends to, in the order of the
 * code, then the ones added in this session that no part uses yet.
 */
export function midiDevices(routes: MidiRoute[], added: { port: string; channel: number }[]): MidiDevice[] {
	const devices = new Map<string, MidiDevice>();
	for (const route of routes) {
		if (route.port === undefined || route.channel === undefined) continue;
		const key = deviceKey(route.port, route.channel);
		const device = devices.get(key) ?? { key, port: route.port, channel: route.channel, chains: [], inCode: true };
		device.chains.push(route.chain);
		devices.set(key, device);
	}
	for (const { port, channel } of added) {
		const key = deviceKey(port, channel);
		if (!devices.has(key)) devices.set(key, { key, port, channel, chains: [], inCode: false });
	}
	return [...devices.values()];
}

/**
 * A port name as it goes into the code: in single quotes. Strudel reads a double-quoted
 * string as mini-notation, and a name like "M-VAVE FM-1 (MIDI)" is not a pattern of words.
 */
export function quotePort(port: string): string {
	return `'${port.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/**
 * A cable from the midi jack of part `chain` dropped on the strip of `port` and `channel`:
 * the part gets `.midi('Port').midichan(n)` at its end, or its call is changed in place.
 * A port or channel that is not a literal is refused, so nothing the user wrote by hand is
 * lost.
 */
export function midiRouteEdits(code: string, chain: number, port: string, channel: number): Edits {
	let statements: Node[];
	try {
		statements = chainStatements(code);
	} catch {
		return { refused: 'The code does not parse right now' };
	}
	const statement = statements[chain];
	if (!statement) return { refused: 'No such part' };
	if (!Number.isInteger(channel) || channel < 1 || channel > 16) return { refused: 'A MIDI channel is 1 to 16' };
	const expression = expressionOf(statement);
	const found = find(expression);
	const edits: { from: number; to: number; insert: string }[] = [];
	if (!found.midi) {
		if (found.chan) {
			if (integer(found.chan.arguments[0]) === undefined) return { refused: 'The .midichan() of this part is not a plain number' };
			const argument = found.chan.arguments[0];
			edits.push({ from: argument.start, to: argument.end, insert: String(channel) });
			edits.push({ from: expression.end, to: expression.end, insert: `.midi(${quotePort(port)})` });
		} else edits.push({ from: expression.end, to: expression.end, insert: `.midi(${quotePort(port)}).midichan(${channel})` });
		return { edits: edits.sort((a, b) => b.from - a.from) };
	}
	// The port.
	if (found.portNode === undefined) {
		const first = found.midi.arguments[0] as Node | undefined;
		if (first?.type === 'ObjectExpression') edits.push({ from: first.start + 1, to: first.start + 1, insert: ` port: ${quotePort(port)},` });
		else {
			// `.midi()`: inside the parentheses.
			const at = found.midi.end - 1;
			edits.push({ from: at, to: at, insert: quotePort(port) });
		}
	} else if (literal(found.portNode) === undefined) return { refused: 'The port of this part is not a plain string' };
	else if (literal(found.portNode) !== port) edits.push({ from: found.portNode.start, to: found.portNode.end, insert: quotePort(port) });
	// The channel: where it is written, else `.midichan(n)` after the call.
	const channelNode = found.channelProp?.value ?? found.chan?.arguments[0];
	if (channelNode !== undefined) {
		if (integer(channelNode) === undefined) return { refused: 'The MIDI channel of this part is not a plain number' };
		if (integer(channelNode) !== channel) edits.push({ from: channelNode.start, to: channelNode.end, insert: String(channel) });
	} else edits.push({ from: found.midi.end, to: found.midi.end, insert: `.midichan(${channel})` });
	return { edits: edits.sort((a, b) => b.from - a.from) };
}

/** A cable pulled off and dropped on nothing: `.midi(...)` and `.midichan(...)` leave the part's spine. */
export function unmidiEdits(code: string, chain: number): Edits {
	let statements: Node[];
	try {
		statements = chainStatements(code);
	} catch {
		return { refused: 'The code does not parse right now' };
	}
	const statement = statements[chain];
	if (!statement) return { refused: 'No such part' };
	const found = find(expressionOf(statement));
	const edits = [found.midi, found.chan].filter(Boolean).map((call: Node) => ({ from: call.callee.object.end, to: call.end, insert: '' }));
	return { edits: edits.sort((a, b) => b.from - a.from) };
}

/** The channel of a device strip changed: every part routed to it follows, in one edit. */
export function retuneEdits(code: string, port: string, from: number, to: number): Edits {
	const routes = readMidiRoutes(code);
	if (!routes) return { refused: 'The code does not parse right now' };
	const edits: { from: number; to: number; insert: string }[] = [];
	for (const route of routes) {
		if (route.port !== port || route.channel !== from) continue;
		const result = midiRouteEdits(code, route.chain, port, to);
		if ('refused' in result) return result;
		edits.push(...result.edits);
	}
	return { edits: edits.sort((a, b) => b.from - a.from) };
}

