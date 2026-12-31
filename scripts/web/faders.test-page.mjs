// The Faders with the hand: the menu of a strip, a click on the handle, a drag, a double click, and the line of the macros.
import { until } from './chrome.mjs';

const SONG = 'setcpm(120/4)\n$bass: note("c2*4").s("sawtooth").lpf(slider(400, 100, 2000)).gain(slider(0.5, 0, 1))\n';

export async function testFaders({ js, click, press, shot, mouse }, { text, replaceText, shows, check }) {
	const lane = `document.querySelector('.view-mixer .strip[data-chain="0"] .meter-well input')`;
	const written = (what, pattern) => until(what, async () => pattern.test(await text())).then(() => true, () => false);
	const handle = () => js(`(() => { const lane = ${lane}, box = lane.getBoundingClientRect(); const share = (lane.value - lane.min) / (lane.max - lane.min); return [box.x + 5, box.bottom - 6 - share * (box.height - 12)]; })()`);
	const items = () => js(`[...document.querySelectorAll('.menu .menu-item')].map((one) => one.textContent)`);
	const pick = (label) => click(`([...document.querySelectorAll('.menu .menu-item')].find((one) => one.textContent === ${JSON.stringify(label)}))`);

	await replaceText(SONG);
	await js(`(() => { window.pressed = []; for (const type of ['pointerdown', 'pointerup', 'click']) window.addEventListener(type, (event) => window.pressed.push([type, event.target.className ?? event.target.nodeName, event.clientX, event.clientY]), { capture: true }); })()`);
	await click('.panel-name[data-view="strdltn.mixer"]');
	const front = await shows('the Faders', `!document.querySelector('.pane[data-view="strdltn.mixer"]').hidden`, 3000);
	check('one click on their name brings the Faders to the front', front, await js(`JSON.stringify(window.pressed)`));
	if (!front) return;
	// The strips are those of the parts at the cursor.
	await js(`(() => { const editor = document.querySelector('.view-webview .cm-content'); (editor.cmTile ?? editor.cmView).view.dispatch({ selection: { anchor: ${SONG.indexOf('note(')} } }); })()`);
	const there = await shows('the strip', `!!${lane}`);
	check('the part at the cursor has a strip with its fader', there, await js(`document.querySelector('.view-mixer')?.innerText`));
	if (!there) return;
	check('a fader says its name', (await js(`${lane}.getAttribute('aria-label')`)) === 'gain of bass');
	check('the macro knobs are folded while nothing is mapped', await js(`!!document.querySelector('.view-mixer .macro-fold') && !document.querySelector('.view-mixer .macro') && document.querySelectorAll('.view-mixer .slot').length === 8`));
	await shot('web-faders');

	await mouse(...(await handle()));
	check('a click on the handle leaves the fader in the code', (await text()).includes('.gain(slider(0.5, 0, 1))'), await text());
	const [x, y] = await handle();
	await mouse(x, y, ['mousePressed']);
	await mouse(x, y - 12, ['mouseMoved']);
	await mouse(x, y - 12, ['mouseReleased']);
	check('a drag up is louder', await written('the value', /\.gain\(slider\(0\.[5-9]\d*, 0, 1\)\)/) && !(await text()).includes('slider(0.5, 0, 1)'), await text());
	await js(`${lane}.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
	check('a double click sets the default', await written('the default', /\.gain\(slider\(1, 0, 1\)\)/), await text());

	const menu = async () => {
		await js(`${lane}.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }))`);
		return items();
	};
	const entries = await menu();
	check('one menu has everything of the strip', ['Modulate (LFO)...', 'Show in the code', 'Color...', 'Take the gain fader out of the code', 'Add a scope to the code'].every((one) => entries.includes(one)), entries);
	await shot('web-faders-menu');
	await pick('Color...');
	check('the colors open at the dot', await shows('the colors', `!!document.querySelector('.color-popover')`));
	await press('Escape', 'Escape');
	await menu();
	await pick('Take the gain fader out of the code');
	check('the menu takes the fader out', await until('no fader', async () => !(await text()).includes('.gain(slider')).then(() => true, () => false), await text());

	await click('.view-mixer .macro-fold');
	check('the macro knobs open in the same line', await shows('8 knobs', `document.querySelectorAll('.view-mixer .macro').length === 8`));
	await shot('web-faders-macros');
	await click('.view-mixer .macro-fold');
}
