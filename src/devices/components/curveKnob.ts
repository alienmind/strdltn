// The curve window on a knob of the Rack: `<>` under one that follows a list of values, "Draw a curve..." in the menu of any
// other. The host writes the list (rackCurveEdits).
import { songBars } from '../../shared/arrangement.ts';
import type { RackCard, RackParam } from '../../shared/rack/types.ts';
import { curveOfText, flatCurve, type ValueCurve } from '../../shared/valueCurve.ts';
import { openCurve } from '../../ui/curveWindow.ts';
import { el } from '../../ui/dom.ts';
import type { GenericHost } from './generic.ts';

function open(card: RackCard, param: RackParam, host: GenericHost, root: HTMLElement, curve: ValueCurve): void {
	const color = getComputedStyle(root).getPropertyValue('--track-color').trim();
	openCurve({
		title: `${param.label} of ${host.view.name}`,
		curve,
		min: param.min,
		max: param.max,
		...(param.step ? { step: param.step } : {}),
		sections: host.view.sections ?? [],
		...(color ? { color } : {}),
		change: (value) => host.post({ type: 'rackCurve', card: card.id, param: param.name, value }),
	});
}

/** Puts `<>` where the value of the knob was, when the value is a list the window can draw. */
export function curveButton(root: HTMLElement, card: RackCard, param: RackParam, host: GenericHost): void {
	const curve = card.bypassed ? undefined : curveOfText(param.list?.text);
	const value = root.querySelector('.pvalue');
	if (!curve || !value) return;
	const button = el('button', 'curve-open', '<>');
	const shared = param.list?.shared;
	button.title = `${param.label} changes over time: ${param.list?.text}. Click to draw it${shared ? `. It is written in ${shared.name}${shared.parts > 1 ? `, so it changes ${shared.parts} parts` : ''}` : ''}`;
	button.addEventListener('click', () => open(card, param, host, root, curve));
	value.replaceWith(button);
}

/** "Draw a curve...", for a number: it starts as equal bars over the whole song. */
export function curveItem(card: RackCard, param: RackParam, host: GenericHost, root: HTMLElement): { label: string; run: () => void }[] {
	if (param.kind === 'text' || param.options) return [];
	const list = curveOfText(param.list?.text);
	if (param.kind === 'modulated' && !list) return [];
	const curve = list ?? flatCurve(param.value ?? param.def, songBars(host.view.sections ?? []));
	return [{ label: 'Draw a curve...', run: () => open(card, param, host, root, curve) }];
}
