// The Session with the keyboard: the arrow keys choose a cell, Ctrl+X, Ctrl+C, Ctrl+V and Delete edit its clip, and the
// scenes stay where they were.
import { until } from './chrome.mjs';

const CTRL = 2;
const SONG = `setcpm(120/4)
const BASS = { Low: "c2*4", High: "c3*4" }
const HATS = { Hats: "hh*8" }
$bass: note("<Low@4 High@4>".pickRestart(BASS)).s("triangle").gain(.4)
$hats: s("<~@2 Hats@6>".pickRestart(HATS)).gain(.3)
`;

/** `text` gives the song in front; `replaceText` writes it. */
export async function testSession({ js, click, shot, press }, { text, replaceText, shows, check }) {
	const picked = () => js(`(() => { const cell = document.querySelector('.session .picked'); return cell === document.activeElement ? cell.textContent : 'no focus'; })()`);
	const scenes = () => js(`[...document.querySelectorAll('.session .scene')].map((one) => one.textContent).join()`);
	const go = async (...keys) => {
		for (const key of keys) await press(key, key);
	};
	const written = (what, part) => until(what, async () => (await text()).includes(part)).then(() => true, () => false);

	await replaceText(SONG);
	// The lit button of a view has another command: this one is there once the view before has gone.
	await until('the Session button', () => js(`!!document.querySelector('.tabs [data-command="strdltn.view.session"]')`));
	await click('.tabs [data-command="strdltn.view.session"]');
	await shows('three scenes', `document.querySelectorAll('.session .scene').length === 3`);
	const before = await scenes();
	await click('.session .slot.filled');
	await go('ArrowDown', 'ArrowDown');
	check('the arrow keys move the selected cell down', (await picked()) === 'High', await picked());
	await press('x', 'KeyX', CTRL);
	check('Ctrl+X takes the clip out of the scene and the song', (await written('the cut', '"<Low@4 ~@4>"')) && !(await text()).includes('High:'), await text());
	check('the scenes stay', (await shows('the empty cell', `document.querySelector('.session .picked').textContent === ''`)) && (await scenes()) === before, await scenes());
	await go('ArrowUp');
	await press('v', 'KeyV', CTRL);
	check('Ctrl+V puts it in the selected scene, as long as the scene', await written('the paste', '"<Low@2 High@2 ~@4>"'), await text());
	await shows('the clip', `document.querySelector('.session .picked').textContent === 'High'`);
	await press('c', 'KeyC', CTRL);
	await go('ArrowDown');
	await press('v', 'KeyV', CTRL);
	check('Ctrl+C and Ctrl+V copy it to the next scene', await written('the copy', '"<Low@2 High@2 High@4>"'), await text());
	await go('ArrowRight', 'Delete');
	check('Delete works on the part beside it', await written('the delete', '"<~@2 Hats@2 ~@4>"'), await text());
	await shot('web-session-keys');
	await click('.tabs [data-command="strdltn.view.code"]');
}
