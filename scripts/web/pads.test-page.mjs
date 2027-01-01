// The pads of a drum part under a finger: a tap is heard and writes nothing, the red arrow writes the last bar tapped, and a
// take that is armed records the taps.
import { sleep, until } from './chrome.mjs';

const CONTENT = `document.querySelector('.view-webview .cm-content')`;
const VIEW = `(${CONTENT}.cmTile ?? ${CONTENT}.cmView).view`;
const SONG = `setcpm(120/4)
$kick: s("bd*4").bank("RolandTR808").lpf(900).gain(.7)
`;
/** A beat of the song, in milliseconds. */
const BEAT = 500;

/** `touch` and `middle` are those of the phone's test. The song in front is overwritten. */
export async function testPads({ js, click, shot, heard }, { touch, middle, shows, go, check }) {
	const text = () => js(`__strdltnTest.text()`);
	/** Of the part's line: `setcpm` has a cp of its own. */
	const has = async (part) => (await text()).split('$kick:')[1].includes(part);
	const written = (part) => until(part, () => has(part)).then(() => true, () => false);
	const pad = (place, sound) => `document.querySelector('${place} .pad[data-sound="${sound}"]')`;
	const tap = async (place, sound) => {
		await touch('touchStart', await middle(pad(place, sound)));
		await touch('touchEnd');
	};
	const waits = (place) => shows('taps that wait', `!!document.querySelector('${place}.tapped .capture-button')`);

	await js(`${VIEW}.dispatch({ changes: { from: 0, to: ${VIEW}.state.doc.length, insert: ${JSON.stringify(SONG)} } })`);
	// A slow network: the notice would be gone before it is seen. And a machine no song before this one had.
	await js(`{ const real = window.fetch; window.fetch = async (...asked) => { if (/tr808-/i.test(String(asked[0]?.url ?? asked[0]))) await new Promise((done) => setTimeout(done, 1500)); return real(...asked); }; window.fastFetch = () => { window.fetch = real; }; }`);
	await go('devices');
	const rack = '.view-devices .rack';
	check('the Devices show the pads', await shows('the pads', `!!${pad(rack, 'sd')}`, 20_000));
	const notice = (text) => shows('the notice', `[...document.querySelectorAll('.notice')].some((one) => one.textContent.includes(${JSON.stringify(text)}))`);
	check('a notice says that they load', await notice('loading RolandTR808'));
	check('above the buttons of the page', await js(`[...document.querySelectorAll('.notice')].every((one) => one.getBoundingClientRect().bottom <= document.querySelector('.phone-views').getBoundingClientRect().top)`));
	await shot('web-pads-loading');
	check('and that they are ready', await notice('ready'));
	check('and goes', await shows('no notice', `!document.querySelector('.notice.working')`));
	await js('fastFetch()');
	check('the samples of all pads come before a tap', await shows('the samples', `['lt', 'cr', 'sd', 'cp'].every((sound) => performance.getEntriesByType('resource').some(({ name }) => name.toLowerCase().includes('tr808-' + sound)))`), await js(`performance.getEntriesByType('resource').map(({ name }) => name).filter((name) => /808/.test(name)).join(' ')`));
	await js(`${pad(rack, 'sd')}.scrollIntoView({ block: 'center' })`);
	check('they fill their card', await js(`(() => { const grid = document.querySelector('${rack} .pads'); const card = grid.closest('.rack-card').getBoundingClientRect(); return card.right - grid.getBoundingClientRect().right < 20; })()`));
	await tap(rack, 'sd');
	check('a tap is heard with the song stopped', await heard());
	check('it waits for the red arrow and writes nothing', (await waits(rack)) && (await text()) === SONG, await text());
	await shot('web-pads-devices');
	await click(`${rack} .capture-button`);
	check('the arrow writes it', await written('sd'), await text());
	check('and nothing waits any more', await shows('no taps', `!document.querySelector('${rack}.tapped')`));

	const from = Date.now();
	for (let beat = 0; beat < 4; beat++) {
		await sleep(Math.max(0, from + beat * BEAT - Date.now()));
		await tap(rack, 'hh');
	}
	await click(`${rack} .capture-button`);
	check('four even taps are four beats', await written('hh*4'), await text());

	await go('session');
	await shows('the clip', `!!document.querySelector('.session .slot')`);
	await js(`document.querySelector('.session .slot').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
	const clip = '.clip-window .clip-editor';
	await shows('the steps', `!!document.querySelector('${clip} .seq')`);
	await click(`([...document.querySelectorAll('.clip-window-views button')].find((one) => one.textContent === 'Pads'))`);
	check('the clip has its pads beside the steps', await shows('the pads', `document.querySelectorAll('${clip} .pad').length === 16 && !document.querySelector('${clip} .seq')`));
	check('they are large', await js(`(() => { const { width, height } = ${pad(clip, 'cp')}.getBoundingClientRect(); return width > 70 && height > 70; })()`));
	await click('.strip .play');
	await shows('the song', `/\\d\\.\\d/.test(document.querySelector('${clip} .readout').textContent)`, 20_000);
	await tap(clip, 'cp');
	check('a tap over the song waits too', (await waits(clip)) && !(await has('cp')), await text());
	const arrow = (place) => js(`getComputedStyle(document.querySelector('${place} .capture-button')).color`);
	check('the arrow is lit in the clip', (await arrow(`${clip}.tapped`)) === (await js(`(() => { const probe = document.body.appendChild(document.createElement('i')); probe.style.color = 'var(--strdltn-rec)'; const { color } = getComputedStyle(probe); probe.remove(); return color; })()`)));
	await shot('web-pads-clip');
	await click(`${clip} .capture-button`);
	check('and goes where it was played', await written('cp'), await text());

	await click(`${clip} .tool.rec`);
	await shows('the recording', `!!document.querySelector('${clip} .rec-status.live')`, 20_000);
	await tap(clip, 'oh');
	check('a take that is armed records the taps', await written('oh'), await text());
	await click('.strip .stop');
	await click('.clip-window-close');

	// No network for one machine, then it is back.
	await js(`{ const real = window.fetch; window.fetch = (...asked) => (/linndrum-/i.test(String(asked[0]?.url ?? asked[0])) ? Promise.reject(new Error('offline')) : real(...asked)); window.fastFetch = () => { window.fetch = real; }; }`);
	await js(`${VIEW}.dispatch({ changes: { from: 0, to: ${VIEW}.state.doc.length, insert: ${JSON.stringify(SONG.replace('RolandTR808', 'LinnDrum'))} } })`);
	await go('devices');
	check('sounds that do not come are named', await notice('could not be loaded'));
	await js('fastFetch()');
	await js(`document.querySelectorAll('.notice .action').forEach((cross) => cross.click())`);
	await shows('the pads', `!!${pad(rack, 'sd')}`);
	await js(`${pad(rack, 'sd')}.scrollIntoView({ block: 'center' })`);
	await tap(rack, 'sd');
	check('and a tap tries again', await shows('the sample', `performance.getEntriesByType('resource').some(({ name }) => /linndrum-sd/i.test(name))`));
}
