// The line beside a device's title, the same for every device: the calls it stands for, each with what it is given when
// that is text, as the code has it. `attack, decay, gain` for the Amp Envelope, `(value: "1 2 3 4")` under the title
// `take`, `s("piano")` for a Sound. A text has nothing to turn, so it takes no room among the knobs.
//
// To change the behavior, add a case to headLine.test.ts first.
import type { RackCard, RackParam } from './types.ts';

/** Whether a control goes to the line: a name or a pattern the hand cannot change on the device. */
export function inHeadLine(param: RackParam): boolean {
	return param.kind === 'text' && !param.options;
}

const callOf = (param: RackParam) => param.call ?? param.name.replace(/#\d+$/, '');

/** `s("bd*4")` of the call `s` is `"bd*4"`: the start of a chain is written with its call. */
function given(call: string, param: RackParam): string {
	const text = (param.text ?? '').replace(/\s+/g, ' ').trim();
	if (text.startsWith(`${call}(`) && text.endsWith(')')) return text.slice(call.length + 1, -1);
	const label = param.label.toLowerCase();
	return label === call.toLowerCase() || label === param.name.toLowerCase() ? text : `${label}: ${text}`;
}

export function headLine(card: Pick<RackCard, 'title' | 'params' | 'resolves'>): string {
	const texts = new Map<string, string[]>();
	for (const param of card.params) {
		if (!inHeadLine(param) || !param.text) continue;
		const call = callOf(param);
		texts.set(call, [...(texts.get(call) ?? []), given(call, param)]);
	}
	const calls = [...new Set([...(card.resolves ?? []), ...texts.keys()])];
	const args = (call: string) => (texts.has(call) ? `(${texts.get(call)?.join(', ')})` : '');
	// `take` under the title `take` says nothing twice.
	if (calls.length === 1 && calls[0] === card.title) return args(card.title);
	return calls.map((call) => call + args(call)).join(', ');
}
