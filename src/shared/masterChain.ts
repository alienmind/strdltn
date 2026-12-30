// The plugins on the master of a song, as comments of the song: strudel.cc plays it without them.
//
//   // @master 1 wclap "DAWCamWeb" id=eu.alienmind.dawcamweb state=V0RQMQ...
//
// The slot orders the chain. The id names the plugin among those installed here: a song never says where a plugin
// comes from. `state` is the plugin's own state in base64, left out while it is as the plugin starts. `off` at the end
// lets the sound pass by it.
import { afterLeadingComments, type TextEdit } from './songHeader.ts';

export interface ChainPlugin {
	slot: number;
	name: string;
	id: string;
	state?: string;
	off?: boolean;
}

/** The longest state that goes in the song, in characters of base64. */
export const MAX_STATE = 64 * 1024;

const LINE = /^[ \t]*\/\/[ \t]*@master[ \t]+(\d{1,3})[ \t]+wclap[ \t]+"([^"\r\n]*)"[ \t]+id=([\w.-]+)((?:[ \t]+[^\s]+)*)[ \t]*$/gm;
const STATE = /^state=([A-Za-z0-9+/]+={0,2})$/;

/** An id that can be written in a song. CLAP says reverse domain notation. */
export const isPluginId = (id: string): boolean => /^[\w.-]{1,200}$/.test(id);

function lines(code: string): { plugin: ChainPlugin; from: number; to: number }[] {
	const found = [...code.matchAll(LINE)].map((match) => {
		const [whole, slot = '', name = '', id = '', rest = ''] = match;
		const words = rest.split(/\s+/).filter(Boolean);
		const state = words.map((word) => STATE.exec(word)?.[1]).find(Boolean);
		const plugin: ChainPlugin = { slot: Number(slot), name, id, ...(state && state.length <= MAX_STATE ? { state } : {}), ...(words.includes('off') ? { off: true } : {}) };
		return { plugin, from: match.index, to: match.index + whole.length };
	});
	return found.filter((line, i) => found.findIndex((other) => other.plugin.slot === line.plugin.slot) === i);
}

/** The chain in the order of its slots. Of two lines with one slot, the first counts. */
export function readChain(code: string): ChainPlugin[] {
	return lines(code)
		.map((line) => line.plugin)
		.sort((a, b) => a.slot - b.slot);
}

function lineOf(plugin: ChainPlugin): string {
	const name = plugin.name.replace(/["\r\n]/g, '');
	return `// @master ${plugin.slot} wclap "${name}" id=${plugin.id}${plugin.state ? ` state=${plugin.state}` : ''}${plugin.off ? ' off' : ''}`;
}

/** Writes a plugin's line, over the line of its slot when there is one. Offsets are in `code`, which has `\n` line ends. */
export function setPluginEdits(code: string, plugin: ChainPlugin): TextEdit[] {
	const all = lines(code);
	const insert = lineOf(plugin);
	const own = all.find((line) => line.plugin.slot === plugin.slot);
	if (own) return code.slice(own.from, own.to) === insert ? [] : [{ from: own.from, to: own.to, insert }];
	const last = all.at(-1);
	if (last) return [{ from: last.to, to: last.to, insert: `\n${insert}` }];
	const at = afterLeadingComments(code);
	return [{ from: at, to: at, insert: at === code.length && code.length && !code.endsWith('\n') ? `\n${insert}` : `${insert}\n` }];
}

export function removePluginEdits(code: string, slot: number): TextEdit[] {
	const own = lines(code).find((line) => line.plugin.slot === slot);
	if (!own) return [];
	const lineEnd = /^\r?\n/.exec(code.slice(own.to, own.to + 2))?.[0].length ?? 0;
	return [{ from: own.from, to: own.to + lineEnd, insert: '' }];
}

export const nextSlot = (chain: ChainPlugin[]): number => Math.max(0, ...chain.map((plugin) => plugin.slot)) + 1;
