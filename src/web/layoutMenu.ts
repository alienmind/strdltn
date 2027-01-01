// The list behind the layout button of the rail: the layouts, the views to show or close, and the way back to the default.
import type { MenuEntry } from '../ui/menu';
import { DOCK_VIEWS } from './dock';
import { type Frame, VIEW_NAMES } from './frame';
import type { Prompts } from './prompts';
import type { Rail } from './rail';

export function layoutMenu(frame: Frame, prompts: Prompts, rail: Rail): MenuEntry[] {
	const { ready, own } = frame.layoutNames;
	const use = (name: string): MenuEntry => ({ label: name, run: () => frame.use(name) });
	const save = async () => {
		const name = (await prompts.line('Save this layout as'))?.trim();
		if (name) frame.save(name);
	};
	const forget = async () => {
		const at = await prompts.pick(own.map((label) => ({ label })), 'Delete a layout', 'Which one?');
		const name = at === undefined ? undefined : own[at];
		if (name) frame.forget(name);
	};
	const views = DOCK_VIEWS.filter((view) => view !== 'song').map((view): MenuEntry => ({ label: `${frame.shows(view) ? '\u2713 ' : '\u2003'}${VIEW_NAMES[view].replace('strdltn::', '')}`, run: () => (frame.shows(view) ? frame.close([view]) : frame.open(view)) }));
	return [
		{ heading: 'Views' },
		...views,
		{ heading: 'Layouts' },
		...ready.filter((name) => name !== 'Default').map(use),
		...own.map(use),
		'separator',
		{ label: 'Save this layout...', run: () => void save() },
		...(own.length ? [{ label: 'Delete a layout...', run: () => void forget() }] : []),
		{ label: 'Keep this bar open', checked: rail.kept, run: () => rail.keep(!rail.kept) },
		{ label: 'Reset to the default', run: () => frame.use('Default') },
	];
}
