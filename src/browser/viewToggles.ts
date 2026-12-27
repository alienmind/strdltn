// The row of the Browser view with the switches that are settings of their own (src/shared/viewToggles.ts): a chip
// each, lit while its setting is on. A click asks the host to write the setting; the chip follows when the host says
// the setting changed, so a change in the Settings UI shows here too.
import type { FromBrowser } from '../shared/browser.ts';
import { VIEW_TOGGLES } from '../shared/viewToggles.ts';
import { el } from '../ui/dom.ts';

export function createViewToggles(parent: HTMLElement, post: (message: FromBrowser) => void): (values: Record<string, boolean>) => void {
	const row = parent.appendChild(el('div', 'view-toggles'));
	const chips = VIEW_TOGGLES.map((toggle) => {
		const chip = row.appendChild(el('button', 'chip'));
		chip.textContent = toggle.label;
		chip.title = toggle.title;
		chip.setAttribute('aria-pressed', String(toggle.byDefault));
		chip.classList.toggle('on', toggle.byDefault);
		chip.addEventListener('click', () => post({ type: 'setToggle', setting: toggle.setting, on: !chip.classList.contains('on') }));
		return { toggle, chip };
	});
	return (values) => {
		for (const { toggle, chip } of chips) {
			const on = values[toggle.setting] ?? toggle.byDefault;
			chip.classList.toggle('on', on);
			chip.setAttribute('aria-pressed', String(on));
		}
	};
}
