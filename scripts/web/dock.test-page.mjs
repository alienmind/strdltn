// The layout of the desktop page: views beside each other, moved by hand, in the full window, kept, and put back.
import { sleep, until } from './chrome.mjs';

const SONG = `// A 4, B 4 = 8 bars
setcpm(120/4)
const BASS = { Low: "c2*4", High: "c3*4" }
$bass: note("<Low@4 High@4>".pickRestart(BASS)).s("triangle").gain(.4)
`;

/** `mouse(x, y, types)` as of scripts/test-web.mjs. */
export async function testDock({ js, click, shot, press, mouse }, { replaceText, shows, check }) {
	const boxes = () => js(`Object.fromEntries([...document.querySelectorAll('.dock > .pane')].filter((pane) => pane.offsetWidth).map((pane) => { const { x, y, width, height } = pane.getBoundingClientRect(); return [pane.dataset.view, [x, y, width, height].map(Math.round)]; }))`);
	const kept = async () => JSON.stringify(await boxes());
	const middle = (selector) => js(`(() => { const { x, y, width, height } = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [x + width / 2, y + height / 2, width]; })()`);
	const layout = async (label) => {
		await click('.rail-button[title^="Layout"]');
		await js(`[...document.querySelectorAll('.menu-item')].find((item) => item.textContent.trim().endsWith(${JSON.stringify(label)})).click()`);
	};

	await replaceText(SONG);
	await layout('Reset to the default');
	const first = await kept();
	await layout('Code and Session');
	check('the code and the Session show beside each other', (await shows('both', `!!document.querySelector('.pane[data-view="session"] .slot.filled') && document.querySelector('.view-webview .cm-content').offsetWidth > 0`)) && Object.keys(await boxes()).join() === 'song,session,strdltn.devices', await boxes());
	await shot('web-dock-session');
	await js(`document.querySelector('.pane[data-view="session"] .slot.filled').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 700, clientY: 200 }))`);
	await js(`[...document.querySelectorAll('.menu-item')].find((item) => item.textContent.trim() === 'Edit the clip').click()`);
	check('a clip of that Session opens in the clip window', await shows('the window', `!!document.querySelector('.clip-window:not([hidden]) .clip-editor')`));
	await click('.clip-window-close');
	await js(`document.querySelector('.pane[data-view="session"] .slot.filled').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
	check('a double click on a clip opens it too', await shows('the window', `!!document.querySelector('.clip-window:not([hidden]) .clip-editor')`));
	await click('.clip-window-close');

	await layout('Reset to the default');
	const [x, y] = await middle('.panel-name[data-view="strdltn.mixer"]');
	const [songX, songY, width] = await middle('.pane[data-view="song"]');
	await mouse(x, y, ['mousePressed']);
	await mouse(x + 20, y - 40, ['mouseMoved']);
	await mouse(songX + width * 0.42, songY, ['mouseMoved']);
	check('a view that is dragged shows where it would go', await js(`!document.querySelector('.drop-mark').hidden`));
	await mouse(songX + width * 0.42, songY, ['mouseReleased']);
	await until('the Faders', async () => 'strdltn.mixer' in (await boxes()));
	const moved = await boxes();
	check('the Faders are at the right of the song', moved['strdltn.mixer'][0] > moved.song[0] && moved['strdltn.mixer'][1] < moved['strdltn.devices'][1], moved);
	const before = await kept();
	await click('.panel-head[data-view="strdltn.mixer"] [data-act="full"]');
	check('one view takes the full window', Object.keys(await boxes()).join() === 'strdltn.mixer', await boxes());
	await press('Escape', 'Escape');
	check('Escape puts it back', (await kept()) === before, await boxes());
	await sleep(100);
	check('the layout is kept', await js(`localStorage.getItem('strdltn.dock').includes('strdltn.mixer')`));
	await layout('Reset to the default');
	check('and the default comes back', (await kept()) === first, [first, await kept()]);
}
