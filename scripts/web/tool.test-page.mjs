// The web editor as a user has it: every view, the files in the browser's storage, songs that play, and links.
import { testPushSplit, testSurface } from './surface.test-page.mjs';
import { testStrip } from './strip.test-page.mjs';
import { deflateSync } from 'node:zlib';
import { sleep, until } from './chrome.mjs';
import { testDock } from './dock.test-page.mjs';
import { testCurve } from './curve.test-page.mjs';
import { testPackImport } from './packImport.test-page.mjs';
import { testRows } from './rows.test-page.mjs';
import { testSamples } from './samples.test-page.mjs';
import { testTakes } from './takes.test-page.mjs';
import { testSession } from './session.test-page.mjs';
import { testWords } from './words.test-page.mjs';
import { testFaders } from './faders.test-page.mjs';

const SONG = '// @title First song\nsetcpm(120/4)\n$bass: note("c2*4").s("sawtooth").lpf(400).gain(slider(0.5, 0, 1))\n$hats: s("hh*8").gain(.3)\n';
const LINKED = '// @title From a friend\nsetcpm(120/4)\n$lead: note("c4 e4 g4").s("triangle").gain(.5)\n';
const LIGHT = '// @title Kept from before\n$: s("triangle*4")\n';
const newForm = (song) => `#~${deflateSync(Buffer.from(song)).toString('base64url')}`;

const STARTED = `!document.querySelector('.starting') && document.querySelectorAll('.tab').length > 0`;
const EDITOR = `(document.querySelector('.view-webview .cm-content').cmTile ?? document.querySelector('.view-webview .cm-content').cmView).view`;
const tabOf = (text) => `([...document.querySelectorAll('.tab .tab-name')].find((one) => one.textContent.includes('${text}')))`;
const named = (selector, text) => `([...document.querySelectorAll('${selector}')].find((one) => one.textContent.trim() === '${text}'))`;

export async function testTool(tab, base, check) {
	const { js, click, shot, press, load } = tab;
	const text = async () => {
		await until('a song', () => js(`!!document.querySelector('.view-webview .cm-content')`));
		return js(`${EDITOR}.state.doc.toString()`);
	};
	const front = () => js(`document.querySelector('.tab.active')?.textContent`);
	const start = async (address) => {
		await load(address);
		await until('the editor', () => js(STARTED), 30_000);
	};
	// What an expression looks at may not be there yet, and then it throws.
	const shows = (what, expression, ms = 10_000) => until(what, () => js(expression).catch(() => false), ms).then(() => true, () => false);
	const replaceText = (song) => js(`${EDITOR}.dispatch({ changes: { from: 0, to: ${EDITOR}.state.doc.length, insert: ${JSON.stringify(song)} } })`);
	/** A double click on the row that a search in the Browser finds first. */
	const fromBrowser = async (title) => {
		await click('.rail-button[title="Browser"]');
		await js(`(() => { const field = document.querySelector('.view-browser .search input'); field.value = ${JSON.stringify(title)}; field.dispatchEvent(new Event('input')); })()`);
		const row = `([...document.querySelectorAll('.view-browser .results .row')].find((one) => one.innerText.includes(${JSON.stringify(title)})))`;
		await until(`the row of ${title}`, () => js(`!!${row}`));
		await js(`${row}.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
	};
	const answer = async (value) => {
		await until('the question', () => js(`!!document.querySelector('dialog .field')`));
		await js(`document.querySelector('dialog .field').select()`);
		await tab.type(value);
		await press('Enter', 'Enter', 0, '\r');
	};
	const play = () => click('.strip .play');
	const stop = async () => {
		await click('.strip .stop');
		return shows('silence', `document.querySelector('.status').textContent.includes('stopped')`);
	};

	// ---- the first visit, by somebody who used the small editor before
	await load(`${base}LICENSE.txt`);
	await js(`localStorage.setItem('strdltn.song', ${JSON.stringify(LIGHT)})`);
	await start(base);
	await testRail(tab, { shows, check });
	check('the song of the small editor is kept as a file and opens', (await until('its tab', async () => (await front()) === 'Kept from before.strudel').catch(() => false)) && (await until('its text', async () => (await text()) === LIGHT).catch(() => false)), [await front(), (await text()).slice(0, 80)]);
	check('its own copy stays', (await js(`localStorage.getItem('strdltn.song')`)) === LIGHT);
	check('nothing else is open: no demo, and no new track beside a song of the user', (await js(`document.querySelectorAll('.tab').length`)) === 1, await js(`[...document.querySelectorAll('.tab')].map((one) => one.textContent).join()`));
	check('there is no frame in the page', (await js(`document.querySelectorAll('iframe,frame,webview').length`)) === 0);
	check('the Browser lists sounds, songs and snippets', await shows('the library', `/Sounds\\s*\\d+/.test(document.querySelector('.view-browser').innerText) && /Snippets\\s*\\d+/.test(document.querySelector('.view-browser').innerText)`, 30_000));
	await shot('web-tool-first');
	await js(`[...document.querySelectorAll('.view-browser :is(.row-place .label, .nav-row .name)')].find((one) => one.textContent === 'Drums').click()`);
	const kit = `[...document.querySelectorAll('.view-browser :is(.row, .nav-row) .machine-photo')].map((photo) => /url\\("([^"]+)"/.exec(getComputedStyle(photo).backgroundImage)?.[1])[0]`;
	check('a kit under Drums has the picture of its machine', (await shows('a picture', `!!(${kit})`, 20_000)) && (await js(`fetch(${kit}).then((answer) => answer.ok)`)), await js(kit));
	await shot('web-tool-drums');
	await click('.view-browser .path .step');

	// ---- files
	await click('.rail-button[title="Files"]');
	check('the demos and examples are under them', await shows('the examples', `[...document.querySelectorAll('.example-row')].some((one) => one.textContent === 'Sea of Souls (club mix)')`), await js(`document.querySelector('.file-examples').innerText`));
	check('their files and samples are a link away', (await js(`document.querySelector('.file-examples a')?.href`)) === 'https://github.com/alienmind/strdltn-demos', await js(`document.querySelector('.file-examples a')?.href ?? 'no link'`));
	await shot('web-tool-examples');
	const rows = () => js(`[...document.querySelectorAll('.file-row')].map((one) => one.dataset.path).join()`);
	check('Files has the user\'s files and nothing else', (await rows()) === 'Kept from before.strudel', await rows());
	await click('.panel-head [title="New file"]');
	await answer('test/first.strudel');
	await until('the new file', async () => (await front()) === 'first.strudel');
	await sleep(500);
	check('a new file is empty', (await text()) === '', await text());
	await replaceText(SONG);
	check('an edit goes into the file', await shows('the dot', `!!document.querySelector('.file-row[data-path="test"]')`));
	await sleep(800);

	// ---- play, the panel
	await click('.rail-button[title="Browser"]');
	await play();
	check('it is heard after a click on Play', await tab.heard());
	check('the canvases of the song are in its own element', await js(`!!document.querySelector('.view-webview > #test-canvas')`));
	await js(`${EDITOR}.dispatch({ selection: { anchor: ${SONG.indexOf('note(')} } })`);
	check('Devices shows a Rack for the part at the cursor', await shows('the Rack', `!!document.querySelector('.view-devices .rack')`));
	await shot('web-tool-devices');
	await click('.panel-name[data-view="strdltn.mixer"]');
	check('Faders shows the part', await shows('the strip', `document.querySelector('.view-mixer').innerText.includes('bass')`), await js(`[document.querySelector('.view-mixer')?.outerHTML.slice(0, 1500), document.querySelector('.output').textContent.slice(-1500)]`));
	await sleep(500);
	await shot('web-tool-faders');
	const fader = await js(`(() => { const node = [...document.querySelectorAll('.view-mixer input[type=range]')].find((one) => one.closest('[data-chain], .strip')?.innerText.includes('bass')); if (!node) return null; const r = node.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()`);
	if (fader) {
		const [x, y, width, height] = fader;
		const upright = height > width;
		await tab.mouse(x + width / 2, y + height / 2, ['mousePressed']);
		await tab.mouse(upright ? x + width / 2 : x + width * 0.8, upright ? y + height * 0.2 : y + height / 2, ['mouseMoved', 'mouseReleased']);
	}
	check('a fader changes the number in the code', await until('the number', async () => !(await text()).includes('slider(0.5,')).then(() => true, () => false), { fader, text: await text() });
	check('the song still plays', (await js(`document.querySelector('.status').textContent`)).includes('playing'));
	const edited = await text();

	// ---- another song in the same page
	await click('.rail-button[title="Files"]');
	await click('.rail-button[title="Manual"]');
	await until('the manual', () => js(`!!document.querySelector('.file-page:not([hidden]) .markdown h1')`));
	check('a Markdown file is shown as a page', await js(`!!document.querySelector('.file-page:not([hidden]) .markdown h1')`));
	check('the song plays on behind it', (await js(`document.querySelector('.status').textContent`)).includes('playing'));
	await fromBrowser('Acid techno');
	await until('the other song', async () => (await text()).toLowerCase().includes('acid'));
	check('an example opens as a song that is not in the files', (await js(`document.querySelector('.tab.active').classList.contains('unsaved')`)) && !(await rows()).toLowerCase().includes('acid'), await rows());
	check('another song stops the one before', await shows('stopped', `document.querySelector('.status').textContent.includes('stopped')`), await js(`document.querySelector('.status').textContent`));
	await click('.rail-button[title="Browser"]');
	await play();
	check('the other song is heard', await tab.heard());
	check('it stops', await stop());
	await click('.tab:not(.active) .tab-name[title="test/first.strudel"]');
	check('the first song comes back as it was left', await until('its text', async () => (await text()) === edited).then(() => true, () => false), (await text()).slice(0, 200));
	await js(`${EDITOR}.focus()`);
	await press('z', 'KeyZ', 2);
	await sleep(400);
	check('Ctrl+Z does not bring the other song into it', !(await text()).toLowerCase().includes('acid'));

	// ---- a song that comes with the page, changed and saved
	const CHANGED = '// @title My acid\n$bass: note("c2*8").s("sawtooth").lpf(700)\n';
	await click(tabOf('Acid'));
	await until('the example', async () => (await text()).toLowerCase().includes('acid'));
	await replaceText(CHANGED);
	await js(`${EDITOR}.focus()`);
	await press('s', 'KeyS', 2);
	await answer('acid/mine');
	check('Ctrl+S puts it in the files, in the same tab', await shows('the file', `document.querySelector('.tab.active .tab-name').title === 'acid/mine.strudel' && !document.querySelector('.tab.active').classList.contains('unsaved')`), await front());
	check('with its text', (await text()) === CHANGED, await text());
	await fromBrowser('Acid techno');
	check('the row opens the example as it was', await until('the example', async () => (await text()).toLowerCase().includes('acid') && (await text()) !== CHANGED).then(() => true, () => false));
	await replaceText(`${CHANGED}// not saved`);
	await click(`(document.querySelector('.tab.active .tab-close') ?? document.querySelector('.tab.active button:last-child'))`);
	check('closing a changed one asks first', await shows('the question', `document.querySelector('dialog').innerText.includes('It is not in your files')`));
	await press('Escape', 'Escape');
	await sleep(300);
	check('and it stays without an answer', (await text()).includes('// not saved'));
	await click('.tab .tab-name[title="test/first.strudel"]');
	await until('the first song', async () => (await text()).includes('First song'));

	// ---- the views of a song
	await click('.strip-view[data-view="arrangement"]');
	check('the Arrangement shows the parts', await shows('the Arrangement', `document.querySelector('.view-webview .viewport-song').innerText.includes('bass')`));
	await shot('web-tool-arrangement');
	await click('.strip-view[data-view="session"]');
	check('the Clips view has its columns and rows', await shows('the grid', `(() => { const at = (selector, n = 0) => document.querySelectorAll('.view-webview .grid > ' + selector)[n].getBoundingClientRect(); return at('.slot').x === at('.title').x && at('.slot').y > at('.title').y && at('.status', 1).x > at('.status').x && at('.status').y > at('.slot').y; })()`));
	await shot('web-tool-session');
	await testStrip(tab, { shows, check });
	await click('.strip-view[data-view="code"]');
	const first = await text();
	await testSession(tab, { text, replaceText, shows, check });
	await testRows(tab, { text, replaceText, shows, check });
	await testCurve(tab, { text, replaceText, shows, check });
	await testSamples(tab, { text, replaceText, shows, check });
	await testPackImport(tab, { replaceText, shows, check, play, stop });
	await testTakes(tab, { text, replaceText, shows, check });
	await testWords(tab, { replaceText, shows, check });
	await testFaders(tab, { text, replaceText, shows, check });
	await testDock(tab, { replaceText, shows, check });
	await replaceText(first);

	// ---- help, settings, commands
	await click('.rail-button[title="Manual"]');
	check('the manual opens with its pictures', await shows('the manual', `[...document.querySelectorAll('.file-page:not([hidden]) .markdown img')].some((one) => one.naturalWidth > 0)`));
	await shot('web-tool-manual');
	await press('F1', 'F1');
	check('F1 lists the commands', await shows('the list', `document.querySelectorAll('dialog .pick-row').length > 30`));
	await tab.type('session');
	await shot('web-tool-commands');
	await press('Escape', 'Escape');
	await click('.rail-button[title="Settings"]');
	check('the settings are there', await shows('settings', `document.querySelectorAll('dialog .setting').length > 15`));
	await press('Escape', 'Escape');
	await click('.panel-name[data-view="strdltn.visuals"]');
	await click('.visuals-note .plain');
	check('the visuals can be turned on', await shows('on', `!document.querySelector('.visuals').classList.contains('off')`));

	await testSurface(tab, { text, replaceText, shows, check, press });

	// ---- the next visit
	await sleep(600);
	await start(base);
	await until('the tabs', () => js(`document.querySelectorAll('.tab').length > 3`));
	check('the open files are open again', (await js(`[...document.querySelectorAll('.tab')].map((one) => one.textContent).join()`)).includes('first.strudel'));
	await click('.tab .tab-name[title="test/first.strudel"]');
	check('a reload keeps the file', await until('the text', async () => (await text()).includes('First song')).then(() => true, () => false), (await text()).slice(0, 100));
	await click(tabOf('Acid techno'));
	check('and a song that was never saved', await until('its text', async () => (await text()).includes('// not saved')).then(() => true, () => false), await text());
	check('the small editor\'s song came once', (await js(`document.querySelectorAll('.tab-name[title^="Kept from before"]').length`)) === 1);

	// ---- links
	await start(base + newForm(LINKED));
	check('a link opens as a file of its own', await until('the link', async () => (await text()) === LINKED).then(() => true, () => false) && (await js(`document.querySelector('.crumbs').innerText`)).includes('shared'), [await front(), (await text()).slice(0, 80)]);
	check('the address is short again', (await js('location.hash')) === '');
	await sleep(1500);
	check('it does not play by itself', (await js('peak()')) === 0);
	await click('.rail-button[title^="Share"]');
	const links = await until('the links', () => js(`(() => { const all = [...document.querySelectorAll('dialog .field')].map((one) => one.value); return all.length > 2 && all; })()`)).catch(() => []);
	check('Share gives a link here and to strudel.cc', links[0]?.startsWith(`${base}#~`) && links[1]?.startsWith('https://strudel.cc/#~'), links);
	check('a button opens the song in strudel.cc, in a tab of its own', await js(`(() => { const go = document.querySelector('dialog .link-go'); return go?.target === '_blank' && go.href === document.querySelectorAll('dialog .field')[1].value; })()`));
	await shot('web-tool-share');
	await press('Escape', 'Escape');
	await js(`location.hash = '#~broken'`);
	check('a damaged link says so', await shows('the notice', `document.querySelector('.notice.error')?.innerText.includes('was not opened')`));

	// ---- the menu of a song in the Browser
	await click('.rail-button[title="Browser"]');
	await js(`(() => { const field = document.querySelector('.view-browser .search input'); field.value = 'Kept from before'; field.dispatchEvent(new Event('input')); })()`);
	const songRow = `[...document.querySelectorAll('.view-browser .results .row')].find((row) => row.innerText.includes('Kept from before'))`;
	if (await shows('the song in the Browser', `!!(${songRow})`)) {
		await js(`(${songRow}).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 200 }))`);
		const entries = await js(`[...document.querySelectorAll('.menu-item')].map((item) => item.textContent.trim())`);
		check('its menu downloads the file, there is no Explorer here', entries.includes('Download') && !entries.some((entry) => entry.startsWith('Reveal')), entries);
		await press('Escape', 'Escape');
	} else check('the song is listed in the Browser', false);

	// ---- delete, and bring back
	await click('.rail-button[title="Files"]');
	await js(`document.querySelector('.file-row[data-path="Kept from before.strudel"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 200 }))`);
	await click(named('.menu-item', 'Delete...'));
	await until('the question', () => js(`!!document.querySelector('dialog .buttons')`));
	await click(named('dialog button', 'Delete'));
	check('a file can be deleted', await shows('gone', `!document.querySelector('.file-row[data-path="Kept from before.strudel"]')`));
	// ---- a song with Hydra
	await fromBrowser('Hydra visuals');
	await until('the example', async () => (await text()).includes('initHydra'));
	await play();
	check('a song with Hydra is heard', await tab.heard(), await js(`document.querySelector('.status').textContent`));
	await shot('web-tool-hydra');
	check('and stops', await stop());

	// ---- nothing open
	for (let open = await js(`document.querySelectorAll('.tab').length`); open; open--) {
		await click('.tab .tab-close');
		const less = `document.querySelectorAll('.tab').length < ${open}`;
		const drop = named('dialog button', 'Do not save');
		// A song that is in no file asks first.
		await shows('one tab less, or the question', `${less} || !!${drop}`);
		if (await js(`!!${drop}`)) await click(drop);
		await shows('one tab less', less);
	}
	await shows('the empty page', `!document.querySelector('.nothing-open').hidden`);
	await shot('web-tool-nothing-open');
	await click(named('.nothing-open button', 'New track'));
	check('with no file open a button makes a new track', (await shows('its tab', `document.querySelectorAll('.tab').length === 1`)) && (await until('its text', async () => (await text()).includes('$')).then(() => true, () => false)), await front());
	check('no error in the page', !tab.problems.length, tab.problems.slice(0, 3));
	const noise = await js(`document.querySelector('.output').textContent.split('\\n').filter((line) => /\\berror\\b/i.test(line) && !line.includes('midi: refused')).slice(0, 5)`);
	check('no error in the output', !noise.length, noise);
	await testPushSplit(tab, base, { start, text, shows, check });
}

/** The bar at the left comes for the hand and goes again. Leaves it kept open: the other steps press its keys. */
async function testRail({ js, click, mouse, shot }, { shows, check }) {
	const OUT = `getComputedStyle(document.querySelector('.rail')).visibility === 'hidden'`;
	const width = () => js(`document.querySelector('.dock').offsetWidth === innerWidth`);
	check('the bar at the left is out of sight, and the views have the whole width', (await js(OUT)) && (await width()) && (await js(`document.querySelector('.rail-handle').offsetWidth > 0`)));
	await shot('web-tool-rail-out');
	await click('.rail-handle');
	check('its key brings it over them', (await shows('the bar', `!(${OUT})`)) && (await width()));
	await shot('web-tool-rail');
	await mouse(700, 400, ['mouseMoved']);
	check('it goes when the mouse leaves', await shows('no bar', OUT));
	check('its key is at the top left, beside Play', await js(`(() => { const [key, play] = ['.rail-handle', '.strip .play'].map((one) => document.querySelector(one).getBoundingClientRect()); return key.left < 12 && key.right <= play.left && Math.abs(key.top + key.height / 2 - play.top - play.height / 2) < 4; })()`));
	// Without a button: with one the mouse drags something past the edge.
	await mouse(1, 400, ['mouseMoved'], 'none');
	check('the mouse at the left edge brings it', await shows('the bar', `!(${OUT})`));
	await mouse(700, 400, ['mouseMoved']);
	await shows('no bar', OUT);
	await click('.rail-handle');
	await shows('the bar', `!(${OUT}) && document.querySelector('.rail').getBoundingClientRect().left === 0`);
	await click('.rail-button[title^="Layout"]');
	await js(`[...document.querySelectorAll('.menu-item')].find((item) => item.textContent === 'Keep this bar open').click()`);
	check('the layout list keeps it beside the views', (await shows('the bar', `!(${OUT})`)) && !(await width()));
}
