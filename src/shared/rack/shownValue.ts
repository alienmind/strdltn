// The value of a knob of the Rack as text: under the knob on its card, and on the screen of a control surface.
import type { RackParam } from './types.ts';

export function shownValue(value: number, param: Pick<RackParam, 'log' | 'step' | 'unit'>): string {
	const whole = param.log || Math.abs(value) >= 100 || (param.step && param.step >= 1);
	const number = whole ? Math.round(value).toString() : value.toFixed(Math.abs(value) >= 10 ? 1 : 2);
	return param.unit ? `${number} ${param.unit}` : number;
}

/** A knob that follows a pattern: `<>` for a list in mini-notation, whose text is too long for the place, else its code. */
export function shownPattern(param: Pick<RackParam, 'text' | 'list'>): string {
	if (param.list || /^["'`]/.test(param.text ?? '')) return '<>';
	return param.text ?? 'pattern';
}
