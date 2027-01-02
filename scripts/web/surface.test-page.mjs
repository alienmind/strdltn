// The virtual Push in a tab: its lights and its display, and a drum kit added with its own buttons.
import { until } from './chrome.mjs';
import { testPushTakes } from './takes.test-page.mjs';

const SONG = `setcpm(120/4)
$bass: note("c2 eb2").s("sawtooth").lpf(600)
`;
/** The numbers of Push's buttons: +, Sets, the first one under the display. */
const [ADD, SETS, FIRST] = [32, 80, 20];
const SONG_TAB = '.tab .tab-name[title="test/first.strudel"]';
const control = (number) => `document.querySelector('.push [data-cc="${number}"]')`;

/** The buttons are in an SVG, which has no click of its own. */
const pressed = (js, number) => js(`(() => { const node = ${control(number)}; const event = { bubbles: true, cancelable: true, pointerId: 5, button: 0 }; node.dispatchEvent(new PointerEvent('pointerdown', event)); window.dispatchEvent(new PointerEvent('pointerup', event)); })()`);

const box = (selector) => `document.querySelector('${selector}').getBoundingClientRect()`;
const key = (view) => `.phone-view[data-view="${view}"]`;
const SPLIT = `document.body.classList.contains('push-split')`;
const TYPING = `document.body.classList.contains('push-typing')`;

/** The page that starts with a Push: an editor in one half, the Push in the other. Leaves the full editor open. */
export async function testPushSplit({ js, click, shot, send, type, press }, base, { start, text, shows, check }) {
	await start(`${base}?initView=push`);
	check('with ?initView=push the page has a Push', await shows('the Push', `${SPLIT} && !!document.querySelector('.push-half .push .pad.lit')`, 15_000));
	await shot('web-push-start');
	await click('.push-start');
	check('Start takes the cover away', await shows('no cover', `!document.querySelector('.push-welcome')`));
	check('a wide page has the code at the left and the Push at the right', await shows('the halves', `(() => { const [code, push] = [${box('.shell')}, ${box('.push-half')}]; return code.left === 0 && Math.abs(code.right - push.left) < 2 && push.width > 300 && document.querySelector('.pages .cm-content').checkVisibility(); })()`), await js(`JSON.stringify([${box('.shell')}, ${box('.push-half')}])`));
	check('the Push is none of the open files', await js(`![...document.querySelectorAll('.tab')].some((one) => one.textContent.includes('Push'))`));
	const songs = await js(`document.querySelectorAll('.tab').length`);
	await pressed(js, SETS);
	await shows('the songs', `${control(SETS)}.matches('.lit:not(.dim)')`);
	await pressed(js, FIRST);
	check('Sets makes a new song', await shows('one more tab', `document.querySelectorAll('.tab').length === ${songs + 1}`), await js(`[...document.querySelectorAll('.tab')].map((one) => one.textContent).join()`));
	check('the code beside the Push is that song', await until('its text', async () => (await text()).includes('$kick')).then(() => true, () => false));
	for (const [view, what] of [['mixer', '.view-mixer'], ['devices', '.view-devices'], ['waves', '.waves .wave-row']]) {
		await click(key(view));
		check(`the other half shows ${view}`, await shows(view, `document.querySelector('${what}')?.checkVisibility() && !document.querySelector('.pages .cm-content').checkVisibility()`));
	}
	check('the waves have a row for each part and the master', await shows('the rows', `document.querySelectorAll('.wave-row').length === 2`), await js(`document.querySelector('.waves').innerText`));
	await shot('web-push-waves');
	await click(key('code'));
	await js(`document.querySelector('.pages .cm-content').focus()`);
	await type(' ');
	check('who types has the whole page', await shows('the code alone', `${TYPING} && ${box('.push-half')}.width === 0`));
	await shot('web-push-typing');
	await click('.phone-eval');
	check('Eval brings the Push back', await shows('the Push', `!${TYPING} && ${box('.push-half')}.width > 300`));
	check('and plays the code', await shows('Play lit', `!!document.querySelector('.strip .play.on')`, 20_000));
	await js(`document.querySelector('.pages .cm-content').focus()`);
	await type(' ');
	await shows('the code alone', TYPING);
	await press('Enter', 'Enter', 2);
	check('so does Ctrl+Enter', await shows('the Push', `!${TYPING}`));
	await click('.strip .stop');
	await send('Emulation.setDeviceMetricsOverride', { width: 800, height: 1200, deviceScaleFactor: 1, mobile: false });
	check('upright the code is over the Push, which has the whole width', await shows('the halves', `(() => { const [code, push] = [${box('.shell')}, ${box('.push-half')}]; return code.top === 0 && Math.abs(code.bottom - push.top) < 2 && push.width === 800 && push.height > 600; })()`));
	await shot('web-push-upright');
	await send('Emulation.clearDeviceMetricsOverride', {});
	await click(key('full'));
	check('Full shows the whole editor', await shows('the editor', `!${SPLIT} && !document.querySelector('.push') && !document.querySelector('.shell.small') && document.querySelector('.pages .cm-content').checkVisibility()`));
	await start(`${base}?initView=clips`);
	check('?initView=clips starts with the clips', await shows('the clips', `document.querySelector('.strip-view.on')?.dataset.view === 'session'`));
	await click('.strip-view[data-view="code"]');
}

/** Overwrites the song in front and puts it back. */
export async function testSurface({ js, click, shot, type }, { text, replaceText, shows, check, press }) {
	await click(SONG_TAB);
	const original = await text();
	await replaceText(SONG);
	await press('F1', 'F1');
	await shows('the list', `!!document.querySelector('dialog .pick-row')`);
	await type('Virtual Push');
	await press('Enter', 'Enter');
	check('the virtual Push opens with its pads lit', await shows('the Push', `!!document.querySelector('.push .pad.lit')`, 10_000));
	check('with its display', await js(`(() => { const canvas = document.querySelector('.push canvas'); return canvas.width > 0 && canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some((value, i) => i % 4 < 3 && value > 100); })()`));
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
	check('the Push key of the page puts one beside the song', await shows('the Push', `${SPLIT} && !!document.querySelector('.push-half .push .pad.lit') && document.querySelector('.pages .cm-content').checkVisibility()`, 10_000));
	check('with no cover to take away', await js(`!document.querySelector('.push-welcome')`));
	await shot('web-push-split');
	await testPushTakes({ js, shot }, { text, replaceText, shows, check, hit });
	await click(key('full'));
	check('Full goes back to the song, with no tab left over', await shows('the editor', `!document.querySelector('.push') && !${SPLIT} && !!document.querySelector('.pages .cm-content')?.checkVisibility() && document.querySelector('.tab.active .tab-name')?.title === 'test/first.strudel'`), await js(`[...document.querySelectorAll('.tab')].map((one) => one.className + one.textContent).join()`));
	await replaceText(original);
}
