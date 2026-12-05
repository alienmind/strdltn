// The clip tabs of the toolbar, for a part in clip form: one per clip of the part, the edited one lit, and Follow, which
// makes the tab follow the clip that plays as the song moves.
import type { ClipModel, FromClip } from '../shared/clipView.ts';
import { el } from '../ui/dom.ts';
import { toolButton } from './state.ts';

export function clipTabs(model: ClipModel, post: (message: FromClip) => void): HTMLElement[] {
	const clips = model.clips;
	if (!clips?.length) return [];
	const tabs = el('div', 'clip-tabs');
	tabs.setAttribute('role', 'tablist');
	for (const key of clips) {
		const tab = toolButton(key, `Edit clip ${key} of ${model.label || model.name}`, key === model.clip, () => key !== model.clip && post({ type: 'clip', clip: key }));
		tab.setAttribute('role', 'tab');
		tab.setAttribute('aria-selected', String(key === model.clip));
		tab.dataset.clip = key;
		tabs.appendChild(tab);
	}
	const follow = toolButton('Follow', 'Follow the clip that plays as the song moves', !!model.follow, () => post({ type: 'follow', on: !model.follow }));
	follow.classList.add('follow');
	return [el('span', 'label', 'Clip'), tabs, follow];
}
