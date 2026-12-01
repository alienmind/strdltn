// What a card's knob plays when a picture needs it as a number: a plain number or a slider's value. A pattern, a
// signal, a name or a knob the code does not write yet is undefined, and the picture uses the engine's default.
import type { RackCard } from './types.ts';

export function playedValue(card: RackCard, name: string): number | undefined {
	const param = card.params.find((p) => p.name === name);
	return param?.kind === 'literal' || param?.kind === 'slider' ? param.value : undefined;
}
