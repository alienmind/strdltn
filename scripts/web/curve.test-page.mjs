// The curve window: from `<>` under a knob of the Rack, on a list in a const, and from a right click in the code.
import { sleep, until } from './chrome.mjs';

const EDITOR = `document.querySelector('.view-webview .cm-content')`;
const VIEW = `(${EDITOR}.cmTile ?? ${EDITOR}.cmView).view`;
const SONG = `setcpm(120/4)
// @length 8
// INTRO 4, DROP 4 = 8 bars
const LEVELS = "<0.1@4 0.2@4>"
$growl: note("e1*2").s("sawtooth").gain(LEVELS)
$bell: note("e4").s("sine").gain(.2)
`;

export async function testCurve({ js, click, press, shot, mouse }, { text, replaceText, shows, check }) {
	const written = (what, wanted) => until(what, async () => wanted.test(await text())).then(() => true, () => false);
	const entry = `[...document.querySelectorAll('.menu .menu-item')].find((one) => one.textContent === 'Draw a curve...')`;
	const bars = async () => JSON.parse(await js(`(() => { const { x, y, width, height } = document.querySelector('.curve-bars').getBoundingClientRect(); return JSON.stringify([x + 38, y + 16, width - 38, height - 30]); })()`));
	/** A stroke from one bar to another, at parts of the height. */
	const stroke = async (from, to, count) => {
		const [x, y, width, height] = await bars();
		const at = ([bar, part]) => [x + (width * (bar + 0.5)) / count, y + height * (1 - part)];
		await mouse(...at(from), ['mousePressed']);
		await mouse(...at(to), ['mouseMoved']);
		await mouse(...at(to), ['mouseReleased']);
	};
	const caret = (part) => js(`${VIEW}.dispatch({ selection: { anchor: ${VIEW}.state.doc.toString().indexOf(${JSON.stringify(part)}) + 2 } })`);

	// The names of the panel are drawn again now and then: a click in that moment is lost.
	for (let i = 0; i < 6 && !(await js(`!!document.querySelector('.rack-knob')?.checkVisibility()`)); i++) {
		await click('.panel-name[data-view="strdltn.devices"]');
		await sleep(500);
	}
	await replaceText(SONG);
	await js(`${EDITOR}.focus()`);
	await caret('$growl');
	check('a knob that follows a list shows <> and not the list', await shows('the button', `document.querySelector('.rack-knob[data-param="gain"] .curve-open')?.textContent === '<>'`));
	// The Rack is drawn again after the caret moved, when the host has read the part: a click in that moment goes to a button that is gone.
	for (let i = 0; i < 6 && !(await js(`!!document.querySelector('.curve-window')`)); i++) {
		await sleep(500);
		await click('.rack-knob[data-param="gain"] .curve-open');
		await sleep(300);
	}
	const under = (selector) => js(`(() => { const node = document.querySelector(${JSON.stringify(selector)}); const r = node?.getBoundingClientRect(); return node && [r.x, r.y, r.width, document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.outerHTML.slice(0, 160)]; })()`);
	const opened = await shows('the window', `document.querySelector('.curve-window input.num')?.value === '8'`);
	check('it opens the curve window, with the bars of the list', opened, opened ? '' : [await under('.panel-name[data-view="strdltn.devices"]'), await under('.curve-open')]);
	await shot('web-curve');
	await stroke([1, 0.9], [1, 0.9], 8);
	check('a stroke changes one bar of the list in the const', await written('the list', /const LEVELS = "<0\.1 0\.\d+ 0\.1@2 0\.2@4>"/), await text());
	await stroke([4, 0.2], [7, 0.8], 8);
	check('a stroke across bars draws a line, and the window stays', (await written('the line', /const LEVELS = "<0\.1 0\.\d+ 0\.1@2 0\.\d+ 0\.\d+ 0\.\d+ 0\.\d+>"/)) && (await js(`!!document.querySelector('.curve-window')`)), await text());
	await shot('web-curve-drawn');
	await press('Escape', 'Escape');
	check('Escape closes it', await shows('no window', `!document.querySelector('.curve-window')`));

	const right = JSON.parse(await js(`(() => { const view = ${VIEW}; const at = view.coordsAtPos(view.state.doc.toString().indexOf('.gain(.2)') + 7); return JSON.stringify([at.left, (at.top + at.bottom) / 2]); })()`));
	await mouse(...right, ['mousePressed', 'mouseReleased'], 'right');
	await shows('the menu', `!!(${entry})`);
	await click(`(${entry})`);
	check('a number in the code starts as equal bars over the whole song', await shows('the window', `document.querySelector('.curve-window input.num')?.value === '8' && document.querySelector('.curve-code').textContent === '"<0.2@8>"'`));
	await stroke([0, 0.5], [0, 0.5], 8);
	const first = await written('a list', /\.gain\("<0\.\d+ 0\.2@7>"\)/);
	await stroke([7, 0], [7, 0], 8);
	check('its strokes write a list in its place', first && (await written('the next one', /\.gain\("<0\.\d+ 0\.2@6 0>"\)/)), await text());
	await press('Escape', 'Escape');
	check('the keys go to the code again', await shows('the focus', `document.activeElement === ${EDITOR}`));
}
