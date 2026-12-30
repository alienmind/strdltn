import type { Desk } from '../model/model';
import { downloadPlace } from './fileActions';
import { notices } from './notices';
import { keepOffline } from './offline';
import { here } from './project';
import { post } from './shell';
import { window } from './window';

/** The manual, which is a PDF on the web: here it comes with the page. */
const MANUAL = /strdltn-manual\.pdf$/;

export const desk: Desk = {
	copy: async (text) => post({ type: 'clipboard', text }),
	browse: async (address) => {
		if (MANUAL.test(address)) await window.open(here('/help/USERMANUAL.md'));
		else post({ type: 'external', url: address });
		return true;
	},
	showFile: async (file, { outside } = {}) => {
		if (outside) await downloadPlace(file);
		else post({ type: 'reveal', view: 'files', focus: true });
	},
	downloads: true,
	profiles: async () => void notices.tell('The strdltn profile is for VS Code on your computer. Here everything is set up already.'),
	keepOffline,
	about: { app: 'strdltn web', host: 'web', version: '-', ui: 'Web' },
};
