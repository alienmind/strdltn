import type { Views } from '../model/views';
import { post } from './shell';
import { window } from './window';

export const views: Views = {
	reveal: async (view, { quietly = false } = {}) => post({ type: 'reveal', view, focus: !quietly }),
	fill: (view, made) => window.fill(view, made),
	tab: ({ kind, title }) => window.openPage(kind, title),
	editor: (open) => window.editWith(open),
	popOut: async () => undefined,
	flag: (key, value) => post({ type: 'context', key, value }),
	describe: (view, text) => post({ type: 'describe', view, text }),
	// The sound of the web editor is in a document of its own already.
	inside: {
		there: async () => false,
		open: async () => {
			throw new Error('the web editor has no browser inside');
		},
	},
};
