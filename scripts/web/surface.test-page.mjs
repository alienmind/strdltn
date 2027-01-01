// The virtual Push in a tab: its lights and its display, and a drum kit added with its own buttons.
import { until } from './chrome.mjs';

const SONG = `setcpm(120/4)
$bass: note("c2 eb2").s("sawtooth").lpf(600)
`;
/** The numbers of Push's buttons: +, Sets, the first one under the display. */
const [ADD, SETS, FIRST] = [32, 80, 20];
const SONG_TAB = '.tab .tab-name[title="test/first.strudel"]';
const control = (number) => `document.querySelector('.push [data-cc="${number}"]')`;

/** The buttons are in an SVG, which has no click of its own. */
const pressed = (js, number) => js(`(() => { const node = ${control(number)}; const event = { bubbles: true, cancelable: true, pointerId: 5, button: 0 }; node.dispatchEvent(new PointerEvent('pointerdown', event)); window.dispatchEvent(new PointerEvent('pointerup', event)); })()`);

/** The page with ?push: a Push over everything, which opens its songs by itself. Leaves that page open. */
export async function testPushOnly({ js, click, shot, send }, base, { start, text, shows, check }) {
	await start(`${base}?push`);
	check('with ?push the page is a Push', await shows('the Push', `!!document.querySelector('.push-only .push .pad.lit')`, 15_000));
	check('over all the rest', await js(`!!document.elementFromPoint(20, 20).closest('.push-only')`));
	await shot('web-push-only-start');
	await click('.push-only-start');
	check('Start takes the cover away', await shows('no cover', `!document.querySelector('.push-only-welcome')`));
	const size = (width, height) => send(width ? 'Emulation.setDeviceMetricsOverride' : 'Emulation.clearDeviceMetricsOverride', width ? { width, height, deviceScaleFactor: 1, mobile: false } : {});
	const songs = await js(`document.querySelectorAll('.tab').length`);
	await pressed(js, SETS);
	await shows('the songs', `${control(SETS)}.matches('.lit:not(.dim)')`);
	await shot('web-push-only');
	await pressed(js, FIRST);
	check('Sets makes a new song', await shows('one more tab', `document.querySelectorAll('.tab').length === ${songs + 1}`), await js(`[...document.querySelectorAll('.tab')].map((one) => one.textContent).join()`));
	check('and the Push stays in front', await js(`!!document.elementFromPoint(20, 20).closest('.push-only')`));
	check('with the new song', await until('its text', async () => (await text()).includes('$kick')).then(() => true, () => false));
	// The song of the page with the code over the Push, as on a tablet held upright.
	await size(800, 1200);
	check('upright the code is over the Push', await shows('the code', `(() => { const [code, push] = ['.push-only-code .cm-content', '.push-only .push'].map((one) => document.querySelector(one)?.getBoundingClientRect()); return !!code && code.height > 20 && code.top < push.top && push.width > 780; })()`));
	await shot('web-push-only-upright');
	await size();
	check('and goes back to its tab when the page is wide', await shows('the code', `!document.querySelector('.push-only-code .cm-content') && !!document.querySelector('.pages .cm-content')`));
	await click('.push-only-corner button:last-child');
	check('Editor shows the code', await shows('the editor', `!document.elementFromPoint(20, 20).closest('.push-only') && !!document.querySelector('.pages .cm-content')?.checkVisibility()`));
}

/** Overwrites the song in front and puts it back. */
export async function testSurface({ js, click, shot, type, mouse }, { text, replaceText, shows, check, press }) {
	await click(SONG_TAB);
	const original = await text();
	await replaceText(SONG);
	await press('F1', 'F1');
	await shows('the list', `!!document.querySelector('dialog .pick-row')`);
	await type('Virtual Push');
	await press('Enter', 'Enter');
	check('the virtual Push opens with its pads lit', await shows('the Push', `!!document.querySelector('.push .pad.lit')`, 10_000));
	check('with its display', await js(`(() => { const canvas = document.querySelector('.push canvas'); return canvas.width > 0 && canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some((value, i) => i % 4 < 3 && value > 100); })()`));
	// The place beside or above the Push depends on the window: its size is set so that there is one.
	await js(`document.querySelector('.push-stage').style.cssText = 'position: fixed; inset: auto; left: 0; top: 0; width: 1000px; height: 600px; z-index: 9'`);
	check('beside it is a row for each part and the master', await shows('the rows', `document.querySelector('.push-stage').dataset.sides === 'beside' && [...document.querySelectorAll('.push-levels .side-row')].filter((row) => row.checkVisibility()).length === document.querySelectorAll('.push-sounds .side-row').length && document.querySelectorAll('.push-levels .side-row').length > 1`), await js(`document.querySelector('.push-levels').innerText`));
	// The sides follow the size a frame later, and the row is somewhere else before that.
	await shows('the new size', `Math.abs(document.querySelector('.push-stage .push').getBoundingClientRect().height - 600) < 2`);
	const before = await text();
	const middle = () => js(`(() => { const row = document.querySelector('.push-levels .side-row:not(.master)'); const box = row.getBoundingClientRect(); const at = [box.x + box.width / 2, box.y + box.height / 2]; return [...at, row.contains(document.elementFromPoint(...at))]; })()`);
	// The rows can move once more after the Push has its size: the hand waits until this one is under it twice.
	let last = '';
	await until('the row to stand still', async () => {
		const now = await middle();
		const still = now[2] && last === now.join();
		last = now.join();
		return still;
	});
	const [x, y] = await middle();
	await mouse(x, y, ['mousePressed']);
	await mouse(x - 30, y, ['mouseMoved']);
	await mouse(x - 30, y, ['mouseReleased']);
	check('a row dragged sideways sets the level in the code', await until('the level', async () => (await text()) !== before && (await text()).includes('slider(')).then(() => true, () => false), await text());
	await shot('web-virtual-push-rows');
	await js(`document.querySelector('.push-stage').style.cssText = ''`);
	const hit = (number) => pressed(js, number);
	await hit(ADD);
	check('the plus lights up with its menu', await shows('the menu', `${control(ADD)}.matches('.lit:not(.dim)')`));
	await shot('web-virtual-push');
	await hit(FIRST);
	await hit(FIRST);
	check('the buttons under the display put a drum part in the song', await until('the part', async () => (await text()).includes('$drums')).then(() => true, () => false), await text());
	await click(`(document.querySelector('.tab.active .tab-close') ?? document.querySelector('.tab.active button:last-child'))`);
	check('its tab closes', await shows('closed', `!document.querySelector('.push')`));
	await click(SONG_TAB);
	await click('.rail-button[data-opens="push"]');
	check('the Push button of the page puts one over all of it', await shows('the Push', `!!document.querySelector('.push-only .push .pad.lit') && !!document.elementFromPoint(20, 20).closest('.push-only')`, 10_000));
	check('with no cover to take away', await js(`!document.querySelector('.push-only-welcome')`));
	await shot('web-push-mode');
	await click('.push-only-corner button:last-child');
	check('Editor goes back to the song, with no tab left over', await shows('the editor', `!document.querySelector('.push') && !document.elementFromPoint(20, 20).closest('.push-only') && !!document.querySelector('.pages .cm-content')?.checkVisibility() && document.querySelector('.tab.active .tab-name')?.title === 'test/first.strudel'`), await js(`[...document.querySelectorAll('.tab')].map((one) => one.className + one.textContent).join()`));
	await replaceText(original);
}
