// The Session with the keyboard: the arrow keys choose a cell, with Shift several, Ctrl+X, Ctrl+C, Ctrl+V, Ctrl+D and Delete edit
// the clips, and the scenes stay where they were. On a scene the same keys duplicate it and take it out.
import { until } from './chrome.mjs';

const CTRL = 2;
const SHIFT = 8;
const SONG = `setcpm(120/4)
const BASS = { Low: "c2*4", High: "c3*4" }
const HATS = { Hats: "hh*8" }
$bass: note("<Low@4 High@4>".pickRestart(BASS)).s("triangle").gain(.4)
$hats: s("<~@2 Hats@6>".pickRestart(HATS)).gain(.3)
`;

/** `text` gives the song in front; `replaceText` writes it. */
export async function testSession({ js, click, shot, press, mouse }, { text, replaceText, shows, check }) {
	const picked = () => js(`(() => { const cell = document.querySelector('.session .picked'); return cell === document.activeElement ? cell.textContent : 'no focus'; })()`);
	const scenes = () => js(`[...document.querySelectorAll('.session .scene')].map((one) => one.textContent).join()`);
	const go = async (...keys) => {
		for (const key of keys) await press(key, key);
	};
	const selected = () => js(`[...document.querySelectorAll('.session .slot.selected')].map((cell) => cell.textContent).join()`);
	/** Several cells, then whole scenes. */
	async function testSelection() {
		await replaceText(SONG);
		await shows('three scenes', `document.querySelectorAll('.session .scene').length === 3 && document.querySelectorAll('.session .slot.filled').length === 5`);
		await js(`document.querySelector('.session .slot').focus()`);
		await press('ArrowRight', 'ArrowRight', SHIFT);
		check('Shift with an arrow key selects a second cell', (await selected()) === 'Low,', await selected());
		await press('d', 'KeyD', CTRL);
		check('Ctrl+D puts both in the scene below, the empty one too', (await written('the bass', '"<Low@2 Low@2 High@4>"')) && (await written('the hats', '"<~@4 Hats@4>"')), await text());
		await press('z', 'KeyZ', CTRL);
		check('one Ctrl+Z takes the block back', await written('the song before', '"<Low@4 High@4>"'), await text());
		await js(`document.querySelector('.session .scene').focus()`);
		await press('d', 'KeyD', CTRL);
		check('Ctrl+D on a scene duplicates it in every part', (await written('the bass', '"<Low@6 High@4>"')) && (await written('the hats', '"<~@4 Hats@6>"')) && (await shows('four scenes', `document.querySelectorAll('.session .scene').length === 4`)), await text());
		await shot('web-session-scenes');
		await go('Delete');
		check('Delete takes the scene out', (await written('the bass', '"<Low@4 High@4>"')) && (await shows('three scenes', `document.querySelectorAll('.session .scene').length === 3`)), await text());
		await js(`document.querySelector('.session .scene').focus()`);
		await click('.scene-tool');
		check('+ puts an empty scene below the selected one', (await written('the bass', '"<Low@2 ~@2 Low@2 High@4>"')) && (await shows('four scenes', `document.querySelectorAll('.session .scene').length === 4`)), await text());
		await click('.scene-tool + .scene-tool');
		check('- takes it out again', (await shows('three scenes', `document.querySelectorAll('.session .scene').length === 3`)) && !(await text()).includes('~@2 Low'), await text());
	}
	/** The parts by their titles: dragged, cut and pasted. */
	async function testColumns() {
		const titles = () => js(`[...document.querySelectorAll('.session .title.part')].map((one) => one.textContent).join()`);
		const order = (wanted) => until(wanted, async () => (await titles()) === wanted).then(() => true, () => false);
		const middle = (column) => js(`(() => { const box = document.querySelectorAll('.session .title.part')[${column}].getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; })()`);
		await replaceText(SONG);
		await order('bass,hats');
		await mouse(...(await middle(1)), ['mousePressed']);
		const [x, y] = await middle(0);
		await mouse(x + 20, y, ['mouseMoved']);
		await mouse(x, y, ['mouseMoved', 'mouseReleased']);
		check('a drag of a title moves its column and its code', (await order('hats,bass')) && (await text()).indexOf('$hats:') < (await text()).indexOf('$bass:'), await text());
		await press('ArrowRight', 'ArrowRight', CTRL);
		check('Ctrl+Right on the title moves it back', await order('bass,hats'), await titles());
		await press('x', 'KeyX', CTRL);
		check('Ctrl+X on a title takes the part out', (await order('bass')) && !(await text()).includes('$hats:'), await text());
		await js(`document.querySelector('.session .slot').focus()`);
		await press('v', 'KeyV', CTRL);
		check('Ctrl+V on a cell puts the part in front of its column', await order('hats,bass'), await text());
		await click('.session .title.part');
		await press('d', 'KeyD', CTRL);
		check('Ctrl+D on a title makes a second part with clips of its own', (await order('hats,hats2,bass')) && (await text()).includes('pickRestart(hats2)'), await text());
		await shot('web-session-columns');
		await go('Delete');
		check('Delete on a title takes that part out', await order('hats,bass'), await titles());
		await click('.session .add-part');
		await shows('the kinds of part', `document.querySelectorAll('.menu .menu-item').length === 3`);
		await shot('web-session-add-part');
		await click('.menu .menu-item');
		check('+ Part adds an empty column', (await order('hats,bass,drums')) && (await written('the part', '$drums: s("<~@8>".pickRestart({}))')), await text());
		check('its title is selected', await shows('the new title', `document.activeElement?.textContent === 'drums'`), await js(`document.activeElement?.outerHTML.slice(0, 120)`));
		await js(`document.querySelectorAll('.session .slot')[2].dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
		check('a double click on its cell makes a clip there', await written('the clip', '{ A: "~" }'), await text());
	}
	/** The button of a scene: play, or a square that stops what plays in its row. */
	async function testSceneStop() {
		const square = (row) => `document.querySelectorAll('.session .scene')[${row}].classList.contains('stops')`;
		await click('.strip .stop');
		await shows('stopped', `!document.querySelector('.strip .play.on')`);
		await replaceText(SONG);
		await shows('three scenes', `document.querySelectorAll('.session .scene').length === 3 && document.querySelectorAll('.session .slot.filled').length === 5`);
		check('a scene that does not play has a play button', !(await js(square(1))));
		await js(`document.querySelectorAll('.session .scene')[1].click()`);
		check('a scene with clips that play has a square', await shows('the square', `${square(1)} && !(${square(0)})`));
		await shot('web-session-scene-stop');
		await js(`document.querySelectorAll('.session .scene')[1].click()`);
		check('a click on it stops its clips and brings the play button back', await shows('silence', `!document.querySelector('.session .slot.playing') && !(${square(1)})`));
		check('the song itself goes on', await js(`!!document.querySelector('.strip .play.on')`));
		await click('.strip .stop');
		await shows('stopped', `!document.querySelector('.strip .play.on')`);
	}
	const written = (what, part) => until(what, async () => (await text()).includes(part)).then(() => true, () => false);

	await replaceText(SONG);
	await until('the Session button', () => js(`!!document.querySelector('.strip-view[data-view="session"]')`));
	await click('.strip-view[data-view="session"]');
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
	await testSelection();
	await testColumns();
	await testSceneStop();
	await click('.strip-view[data-view="code"]');
}
