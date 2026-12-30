// A clip's string taken apart into its bars and put together again, for a cut or a join of clips in clip form
// (partClips.ts): `pickRestart` starts a clip from its first bar in every run, so the second half of a cut clip of several
// bars needs a string of its own that starts at the cut.
import { parseMini, period } from './mini.ts';

/** The steps of `text` between its outer spaces, with brackets kept whole. */
function words(text: string): string[] {
	const out: string[] = [];
	let depth = 0;
	let word = '';
	for (const char of text) {
		if ('[<{('.includes(char)) depth++;
		else if (']>})'.includes(char)) depth--;
		if (depth === 0 && /\s/.test(char)) {
			if (word) out.push(word);
			word = '';
		} else word += char;
	}
	if (word) out.push(word);
	return out;
}

const isOneBar = (text: string) => {
	const mini = parseMini(text);
	return !('error' in mini) && !text.includes('?') && period(mini) === 1;
};

/** Takes the brackets off `[a b]` when they are one pair around it all. */
function bare(step: string): string {
	return words(step).length === 1 && /^\[[^[\]]*(?:\[[^[\]]*\][^[\]]*)*\]$/.test(step) ? step.slice(1, -1) : step;
}

/** What `text` plays in each of its bars until it repeats; undefined for a string this cannot take apart. */
export function clipBars(text: string): string[] | undefined {
	const flat = text.trim();
	if (isOneBar(flat)) return [flat];
	if (words(flat).length !== 1 || !/^<[\s\S]*>$/.test(flat)) return undefined;
	const bars: string[] = [];
	for (const word of words(flat.slice(1, -1))) {
		const [, step = '', count = '1'] = /^([\s\S]*?)(?:!(\d+))?$/.exec(word) ?? [];
		// `a@3` in `< >` is one step over three bars, `,` a second voice: neither is a list of bars.
		if (!step || step.includes(',') && !/^\[[\s\S]*\]$/.test(step) || /^[^[]*@/.test(step) || !isOneBar(step)) return undefined;
		for (let i = 0; i < Number(count); i++) bars.push(bare(step));
	}
	return bars.length ? bars : undefined;
}

/** Whether `list`, played over and over, gives `wanted`. */
export const plays = (list: readonly string[], wanted: readonly string[]): boolean => wanted.every((bar, i) => list[i % list.length] === bar);

/** The string that plays `bars`, one after the other: as short as their repeat allows. */
export function joinBars(bars: readonly string[]): string {
	let length = 1;
	while (length < bars.length && !(bars.length % length === 0 && plays(bars.slice(0, length), bars))) length++;
	const once = bars.slice(0, length);
	if (once.length === 1) return once[0] ?? '~';
	const steps: { step: string; count: number }[] = [];
	for (const bar of once) {
		const step = /^[\w.#~-]+$/.test(bar) ? bar : `[${bar}]`;
		const last = steps.at(-1);
		if (last?.step === step) last.count++;
		else steps.push({ step, count: 1 });
	}
	return `<${steps.map(({ step, count }) => (count > 1 ? `${step}!${count}` : step)).join(' ')}>`;
}
