// The virtual Push in a tab: its lights and its display, and a drum kit added with its own buttons.
import { until } from './chrome.mjs';

const SONG = `setcpm(120/4)
$bass: note("c2 eb2").s("sawtooth").lpf(600)
`;
/** The numbers of Push's buttons: +, the first one under the display. */
const [ADD, FIRST] = [32, 20];
const SONG_TAB = '.tab .tab-name[title="test/first.strudel"]';
const control = (number) => `document.querySelector('.push [data-cc="${number}"]')`;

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
	// The buttons are in an SVG, which has no click of its own.
	const hit = (number) => js(`(() => { const node = ${control(number)}; const event = { bubbles: true, cancelable: true, pointerId: 5, button: 0 }; node.dispatchEvent(new PointerEvent('pointerdown', event)); window.dispatchEvent(new PointerEvent('pointerup', event)); })()`);
	await hit(ADD);
	check('the plus lights up with its menu', await shows('the menu', `${control(ADD)}.classList.contains('lit')`));
	await shot('web-virtual-push');
	await hit(FIRST);
	await hit(FIRST);
	check('the buttons under the display put a drum part in the song', await until('the part', async () => (await text()).includes('$drums')).then(() => true, () => false), await text());
	await click(`(document.querySelector('.tab.active .tab-close') ?? document.querySelector('.tab.active button:last-child'))`);
	check('its tab closes', await shows('closed', `!document.querySelector('.push')`));
	await click(SONG_TAB);
	await replaceText(original);
}
