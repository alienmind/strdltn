// A melody part under a finger: a double tap opens it on its keyboard, a key is heard and waits for the red arrow, the
// keys of the piano roll are heard, the sound is picked from both, and Back goes the way the finger came.
import { sleep } from './chrome.mjs';

const CONTENT = `document.querySelector('.view-webview .cm-content')`;
const VIEW = `(${CONTENT}.cmTile ?? ${CONTENT}.cmView).view`;
const SONG = `setcpm(120/4)
$lead: note("c3 ~ ~ ~").s("sawtooth").lpf(900).gain(.7)
`;
/** A beat of the song, in milliseconds. */
const BEAT = 500;
const CLIP = '.clip-window .clip-editor';

/** `touch` and `middle` are those of the phone's test. The song in front is overwritten. */
export async function testPiano({ js, click, shot, heard, send }, { touch, middle, shows, go, check, newTrack }) {
	const text = () => js(`__strdltnTest.text()`);
	const at = async (point) => {
		await touch('touchStart', point);
		await touch('touchEnd');
	};
	const twice = async (element) => {
		const point = await middle(element);
		await at(point);
		await at(point);
	};
	const open = `!!document.querySelector('.clip-window:not([hidden])')`;
	const slot = `document.querySelector('.session .slot.filled')`;
	const playing = `!!document.querySelector('.strip .play.on')`;
	const key = (pitch) => `document.querySelector('${CLIP} .piano-key[data-pitch="${pitch}"]')`;
	/** Low on a white key: the black ones cover the rest. */
	const low = (pitch) => js(`(() => { const { left, width, bottom } = ${key(pitch)}.getBoundingClientRect(); return [left + width / 2, bottom - 12]; })()`);
	const look = (name) => click(`([...document.querySelectorAll('.clip-window-views button')].find((one) => one.textContent === '${name}'))`);
	const back = () => js('history.back()');

	await js(`${VIEW}.dispatch({ changes: { from: 0, to: ${VIEW}.state.doc.length, insert: ${JSON.stringify(SONG)} } })`);
	await go('session');
	await shows('the clip', `${slot}?.textContent.includes('lead') || !!${slot}`);
	await sleep(500);
	await twice(slot);
	check('a double tap opens the clip on its keyboard', await shows('the keys', `document.querySelectorAll('${CLIP} .piano-key').length > 12`));
	check('and does not start the song', !(await js(playing)));
	check('the keys fit, wide enough for a finger', await js(`[...document.querySelectorAll('${CLIP} .piano-key.white')].every((one) => { const { left, right, width } = one.getBoundingClientRect(); return left >= 0 && right <= innerWidth && width >= 38; })`));
	check('the clip starts on the keys', await js(`!!${key(48)}`));
	await touch('touchStart', await low(52));
	check('a key that is held is lit', await js(`${key(52)}.classList.contains('down')`));
	check('a key is heard with the song stopped', await heard());
	await touch('touchEnd');
	check('it waits for the red arrow and writes nothing', (await shows('the arrow', `!!document.querySelector('${CLIP}.tapped .capture-button')`)) && (await text()) === SONG, await text());
	await shot('web-piano');
	// Longer than the pause that starts again.
	await sleep(2700);
	const from = Date.now();
	for (const [beat, pitch] of [48, 52, 55, 59].entries()) {
		await sleep(Math.max(0, from + beat * BEAT - Date.now()));
		await touch('touchStart', await low(pitch));
		await sleep(150);
		await touch('touchEnd');
	}
	await click(`${CLIP} .capture-button`);
	check('the arrow writes what was played last', await shows('the notes', `/c3.*e3.*g3.*b3/.test(__strdltnTest.text())`), await text());
	check('and nothing waits any more', await shows('no keys', `!document.querySelector('${CLIP}.tapped')`));

	const pick = async (sound) => {
		await click(`${CLIP} .sound-pick`);
		await shows('the sounds', `document.querySelectorAll('dialog .pick-row').length > 5`);
		await js(`[...document.querySelectorAll('dialog .pick-row')].find((one) => one.querySelector('.pick-name').textContent === '${sound}').click()`);
		return shows(sound, `__strdltnTest.text().includes('.s("${sound}")')`);
	};
	check('another sound is picked over the keyboard', await pick('square'), await text());
	await look('Notes');
	await shows('the roll', `!!document.querySelector('${CLIP} .roll canvas')`);
	check('and over the piano roll', await pick('triangle'), await text());
	const written = await text();
	const roll = await js(`(() => { const { left, top, height } = document.querySelector('${CLIP} .roll canvas').getBoundingClientRect(); return [left + 20, top + height / 2]; })()`);
	// The sound of the keys before has faded.
	await sleep(1500);
	await touch('touchStart', roll);
	check('a key of the piano roll is heard', await heard());
	await touch('touchEnd');
	check('and writes nothing', (await text()) === written && (await js(`!document.querySelector('${CLIP}.tapped')`)));

	await click(`${CLIP} .sound-pick`);
	await shows('the list', `!!document.querySelector('dialog[open]')`);
	await back();
	check('Back closes a dialog and not the clip under it', (await shows('no dialog', `!document.querySelector('dialog[open]')`)) && (await js(open)));
	await back();
	check('then the clip', await shows('no clip', `!(${open})`));
	const view = (name) => shows(name, `document.querySelector('.phone-view.active')?.dataset.view === '${name}'`);
	await go('devices');
	await view('devices');
	await sleep(400);
	await go('mixer');
	await view('mixer');
	await sleep(400);
	await back();
	check('then it goes to the view before', await view('devices'));
	await back();
	check('and to the one before that', await view('session'));

	// A dialog closed by its cross takes its step along.
	await go('code');
	await view('code');
	await sleep(400);
	await click('.phone-more');
	await shows('the list', `!!document.querySelector('dialog[open]')`);
	await click('dialog .box-head .action');
	await sleep(1200);
	await back();
	check('a dialog closed by its cross leaves no Back that does nothing', await view('session'));

	await click('.strip .play');
	await shows('the song', playing, 20_000);
	await twice(slot);
	check('while the song plays a double tap opens the piano roll', await shows('the roll', `!!document.querySelector('${CLIP} .roll canvas')`));
	await send('Emulation.setDeviceMetricsOverride', { width: 760, height: 360, deviceScaleFactor: 2, mobile: true });
	// A tap before the page has turned lands where the button was.
	await shows('the page turned', `document.querySelector('.clip-window-views').getBoundingClientRect().left > innerWidth / 2`);
	await sleep(300);
	await look('Piano');
	check('sideways the keyboard has room', await shows('the keys', `document.querySelector('${CLIP} .piano-key.white')?.offsetHeight > 120`), await js(`document.querySelector('${CLIP} .piano-key.white')?.offsetHeight`));
	await shot('web-piano-sideways');
	await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 760, deviceScaleFactor: 2, mobile: true });
	await click('.strip .stop');

	// Another song comes while the clip is open. It is much shorter: a place in the code of the clip is past its end.
	await js(`${VIEW}.dispatch({ changes: { from: 0, insert: '// a long line before the part\\n'.repeat(20) } })`);
	await look('Notes');
	await js(`document.querySelector('.clip-window-head').scrollIntoView()`);
	check('the cross of the clip is in the middle of its button', await js(`(() => { const button = document.querySelector('.clip-window-close').getBoundingClientRect(); const cross = document.querySelector('.clip-window-close svg').getBoundingClientRect(); return Math.abs(button.x + button.width / 2 - cross.x - cross.width / 2) < 1 && Math.abs(button.y + button.height / 2 - cross.y - cross.height / 2) < 1; })()`));
	await newTrack();
	check('the clip of the song before goes with it', (await shows('the new song', `__strdltnTest.text().includes('@title New Track')`)) && !(await js(open)), await text());
	await go('session');
	await shows('its clip', `${slot}?.textContent.toLowerCase().includes('bd') || !!${slot}`);
	await sleep(500);
	await twice(slot);
	await shows('the pads', `document.querySelectorAll('${CLIP} .pad').length === 16`);
	await look('Code');
	check('its own clip opens, and shows its code', await shows('the code', `document.querySelector('.clip-window:not([hidden])[data-look="code"] .cm-content')?.textContent.includes('$kick')`));
	check('over the whole width', await js(`document.querySelector('.clip-window-box').offsetWidth === innerWidth`));
	await shot('web-clip-code');
	await click('.clip-window-close');
}
