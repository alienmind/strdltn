// The rows of the step sequencer (length, direction, M and S beside each name), Tab round the views, the name of one cell,
// and the right click on notes in the code.
import { until } from './chrome.mjs';

const EDITOR = `document.querySelector('.view-webview .cm-content')`;
const VIEW = `(${EDITOR}.cmTile ?? ${EDITOR}.cmView).view`;
const SONG = `setcpm(120/4)
// @length 8
// INTRO 4, DROP 4 = 8 bars
$beat: s("bd*4, ~ sd ~ sd, hh*8").bank("RolandTR909")
$bell: note("g#4@2 ~ ~").s("sine")
`;

export async function testRows({ js, click, press, shot, type, mouse }, { text, replaceText, shows, check }) {
	const written = (what, part) => until(what, async () => (await text()).includes(part)).then(() => true, () => false);
	const row = (sound) => `[...document.querySelectorAll('.clip-window .row')].find((one) => one.querySelector('.sound')?.textContent === '${sound}')`;
	const button = (sound, name) => `(${row(sound)}.querySelector('.row-button.${name}'))`;
	const entry = (label) => `([...document.querySelectorAll('.menu .menu-item')].find((one) => one.textContent.includes('${label}')))`;
	const pick = async (sound, name, label) => {
		await click(button(sound, name));
		await shows('the menu', `!!${entry(label)}`);
		await click(entry(label));
	};
	const mode = (name) => shows(name, `document.querySelector('.strip-view.on')?.textContent.trim() === '${name}'`);

	await replaceText(SONG);
	await js(`${EDITOR}.focus()`);
	await press('Tab', 'Tab');
	check('Tab in the code shows the Arrangement', await mode('Arrange'));
	await press('Tab', 'Tab');
	check('Tab again shows the Session', await mode('Clips'));
	check('a part with no clips yet shows the name its clip will get', await shows('the names', `[...document.querySelectorAll('.session .slot .label')].map((one) => one.textContent).join() === 'Beat,Bell,Beat,Bell'`), await js(`[...document.querySelectorAll('.session .slot .label')].map((one) => one.textContent).join()`));
	await js(`document.querySelector('.session .slot').focus()`);
	await press('r', 'KeyR', 2);
	await shows('the name box', `document.activeElement?.tagName === 'INPUT'`);
	await js(`document.activeElement.select()`);
	await type('Soft');
	await press('Enter', 'Enter');
	check('Ctrl+R names one cell', await written('the name', '"<Soft@4 Beat@4>"'), await text());
	await shot('web-rows-session');

	await js(`document.querySelector('.session .slot').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
	await shows('the step sequencer', `document.querySelectorAll('.clip-window .row-buttons .length').length === 3`);
	await pick('hh', 'length', '7 steps');
	check('a shorter row is a polymeter', await written('the length', '{hh ~ hh ~ hh ~ hh}%16'), await text());
	await pick('sd', 'dir', 'Backward');
	check('the arrow turns a row of a clip around', await written('the direction', '.rev()'), await text());
	await click(button('bd', 'mute'));
	check('M mutes the row', await written('the mute', '"bd*4".hush()'), await text());
	await click(button('hh', 'solo'));
	check('S leaves only that row', (await shows('the solo', `!!${row('hh')}.querySelector('.solo.on')`)) && (await js(`document.querySelectorAll('.clip-window .row.muted').length`)) === 2, await text());
	await shot('web-rows-steps');
	await click(button('hh', 'solo'));
	check('S again brings the rows back', await shows('no mute', `!document.querySelector('.clip-window .row.muted')`), await text());
	await press('Escape', 'Escape');

	await js(`document.querySelector('.session .slot').focus()`);
	await press('Tab', 'Tab');
	check('Tab in the Session shows the code', await mode('Code'));
	await shows('the line', `${EDITOR}.innerText.includes('g#4@2')`);
	const place = await js(`(() => { const view = ${VIEW}; const from = view.state.doc.toString().indexOf('g#4@2'); view.dispatch({ selection: { anchor: from, head: from + 9 } }); const box = view.coordsAtPos(from + 1); return [box.left, (box.top + box.bottom) / 2]; })()`);
	await mouse(...place, ['mousePressed', 'mouseReleased'], 'right');
	check('a right click on notes offers their numbers', await shows('the menu', `!!${entry('Notes as numbers')}`));
	await shot('web-rows-notes');
	await click(entry('Notes as numbers'));
	check('and writes them', await written('the numbers', '68@2 ~ ~'), await text());
}
