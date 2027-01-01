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
	await click('.panel-name[data-view="strdltn.mixer"]');
	const front = await shows('the Faders', `!document.querySelector('.pane[data-view="strdltn.mixer"]').hidden`, 3000);
	check('one click on their name brings the Faders to the front', front);
	if (!front) return;
	// The strips are those of the parts at the cursor.
	await js(`(() => { const editor = document.querySelector('.view-webview .cm-content'); (editor.cmTile ?? editor.cmView).view.dispatch({ selection: { anchor: ${SONG.indexOf('note(')} } }); })()`);
	const there = await shows('the strip', `!!${lane}`);
	check('the part at the cursor has a strip with its fader', there, await js(`document.querySelector('.view-mixer')?.innerText`));
	if (!there) return;
	check('a fader says its name', (await js(`${lane}.getAttribute('aria-label')`)) === 'gain of bass');
	check('the dot of the color is in the line of the name, beside it', await js(`(() => { const [dot, name] = ['.track-dot', '.name'].map((one) => document.querySelector('.view-mixer .strip[data-chain="0"] header ' + one).getBoundingClientRect()); return dot.right <= name.left + 1 && dot.top >= name.top - 2 && dot.bottom <= name.bottom + 2; })()`));
	check('the macro knobs are folded while nothing is mapped', await js(`!!document.querySelector('.view-mixer .macro-fold') && !document.querySelector('.view-mixer .macro') && document.querySelectorAll('.view-mixer .slot').length === 8`));
	await shot('web-faders');

	await mouse(...(await handle()));
	check('a click on the handle leaves the fader in the code', (await text()).includes('.gain(slider(0.5, 0, 1))'), await text());
	const [x, y] = await handle();
	await mouse(x, y, ['mousePressed']);
	await mouse(x, y - 12, ['mouseMoved']);
	await mouse(x, y - 12, ['mouseReleased']);
	check('a drag up is louder', await written('the value', /\.gain\(slider\(0\.(5\d+|[6-9]\d*), 0, 1\)\)/), await text());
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
	await testOrder({ js, click, shot, mouse }, { text, replaceText, shows, check });
}

const PARTS = 'setcpm(120/4)\n$kick: s("bd*4").gain(.5)\n\n$hats: s("hh*8").fast(2).rev().gain(.3)\n\n$bass: note("c2*4").s("sawtooth").gain(.4)\n';

/** Strips and devices dragged to another place: the parts and the calls change places in the code. */
async function testOrder({ js, click, shot, mouse }, { text, replaceText, shows, check }) {
	const select = (from, to) => js(`(() => { const editor = document.querySelector('.view-webview .cm-content'); (editor.cmTile ?? editor.cmView).view.dispatch({ selection: { anchor: ${from}, head: ${to} } }); })()`);
	const middle = (node) => js(`(() => { const box = (${node}).getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; })()`);
	const drag = async (from, to, seen) => {
		const [start, end] = [await middle(from), await middle(to)];
		await mouse(...start, ['mousePressed']);
		await mouse((start[0] + end[0]) / 2, end[1], ['mouseMoved']);
		await mouse(...end, ['mouseMoved']);
		const marked = await js(seen);
		await mouse(...end, ['mouseReleased']);
		return marked;
	};
	const became = (what, test) => until(what, async () => test(await text())).then(() => true, () => false);
	const labels = (code) => [...code.matchAll(/^\$(\w+):/gm)].map(([, name]) => name).join(' ');
	const strip = (name) => `[...document.querySelectorAll('.view-mixer .strip[data-chain] header .name')].find((one) => one.textContent === '${name}')`;

	await replaceText(PARTS);
	await select(0, PARTS.length - 1);
	check('three strips', await shows('the strips', `document.querySelectorAll('.view-mixer .strip[data-chain]').length === 3`));
	const marked = await drag(strip('bass'), strip('kick'), `document.querySelectorAll('.view-mixer .strip.drop-left').length`);
	check('a dragged strip shows where it goes', marked === 1, marked);
	check('a strip dragged to the left moves its part in the code', await became('the order', (code) => labels(code) === 'bass kick hats'), await text());
	await shot('web-faders-order');
	check('the strips follow', await shows('the order', `[...document.querySelectorAll('.view-mixer .strip[data-chain] header .name')].map((one) => one.textContent).join(' ') === 'bass kick hats'`));
	await js(`${strip('bass')}.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }))`);
	await click(`([...document.querySelectorAll('.menu .menu-item')].find((one) => one.textContent === 'Move right'))`);
	check('its menu moves it back by one', await became('the order', (code) => labels(code) === 'kick bass hats'), await text());

	const at = (await text()).indexOf('hh*8');
	await select(at, at);
	await click(`([...document.querySelectorAll('.panel-name[data-view="strdltn.devices"]')].find((name) => name.checkVisibility()))`);
	const card = (title) => `[...document.querySelectorAll('.view-devices .rack-card.movable .card-head .title')].find((one) => one.textContent === '${title}')`;
	check('the effects on the pattern can be moved', await shows('the cards', `!!(${card('fast')}) && !!(${card('rev')})`), await js(`document.querySelector('.view-devices')?.innerText`));
	await js(`(${card('fast')}).scrollIntoView({ inline: 'start', block: 'nearest' })`);
	// The cards before these get their size when their sounds are there, and move them: a drag from where one was misses it.
	let [last, same] = ['', 0];
	await until('the cards to stand still', async () => {
		const now = String([...(await middle(card('rev'))), ...(await middle(card('fast')))]);
		same = now === last ? same + 1 : 0;
		last = now;
		return same > 3;
	});
	await drag(card('rev'), card('fast'), '1');
	check('a device dragged before another swaps the calls', await became('the calls', (code) => code.includes('.rev().fast(2)')), await text());
	await shot('web-devices-order');
	await click('.panel-name[data-view="strdltn.mixer"]');
}
