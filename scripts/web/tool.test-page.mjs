// The web editor as a user has it: every view, the files in the browser's storage, songs that play, and links.
import { deflateSync } from 'node:zlib';
import { sleep, until } from './chrome.mjs';

const SONG = '// @title First song\nsetcpm(120/4)\n$bass: note("c2*4").s("sawtooth").lpf(400).gain(slider(0.5, 0, 1))\n$hats: s("hh*8").gain(.3)\n';
const LINKED = '// @title From a friend\nsetcpm(120/4)\n$lead: note("c4 e4 g4").s("triangle").gain(.5)\n';
const LIGHT = '// @title Kept from before\n$: s("triangle*4")\n';
const newForm = (song) => `#~${deflateSync(Buffer.from(song)).toString('base64url')}`;

const STARTED = `!document.querySelector('.starting') && document.querySelectorAll('.tab').length > 0`;
const EDITOR = `(document.querySelector('.view-webview .cm-content').cmTile ?? document.querySelector('.view-webview .cm-content').cmView).view`;
const button = (view, title) => `([...document.querySelectorAll('${view} button')].find((one) => one.title.startsWith('${title}')))`;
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
	const open = async (path) => {
		await until(`the row of ${path}`, () => js(`!!document.querySelector('.file-row[data-path="${path}"]')`));
		await click(`.file-row[data-path="${path}"] .file-name`);
		await until(path, async () => (await js(`document.querySelector('.crumbs').innerText.replace(/\\s*\\u203a\\s*/g, '/')`)).replace(/\n/g, '/') === path);
	};
	const replaceText = (song) => js(`${EDITOR}.dispatch({ changes: { from: 0, to: ${EDITOR}.state.doc.length, insert: ${JSON.stringify(song)} } })`);
	const answer = async (value) => {
		await until('the question', () => js(`!!document.querySelector('dialog .field')`));
		await js(`document.querySelector('dialog .field').select()`);
		await tab.type(value);
		await press('Enter', 'Enter', 0, '\r');
	};
	const play = () => click(button('.view-browser', 'Play'));
	const stop = async () => {
		await click(button('.view-browser', 'Stop'));
		return shows('silence', `document.querySelector('.status').textContent.includes('stopped')`);
	};

	// ---- the first visit, by somebody who used the small editor before
	await load(`${base}LICENSE.txt`);
	await js(`localStorage.setItem('strdltn.song', ${JSON.stringify(LIGHT)})`);
	await start(base);
	check('the song of the small editor is kept as a file and opens', (await until('its tab', async () => (await front()) === 'Kept from before.strudel').catch(() => false)) && (await until('its text', async () => (await text()) === LIGHT).catch(() => false)), [await front(), (await text()).slice(0, 80)]);
	check('its own copy stays', (await js(`localStorage.getItem('strdltn.song')`)) === LIGHT);
	check('the demo is open too', (await js(`[...document.querySelectorAll('.tab')].map((one) => one.textContent).join()`)).includes('demo'));
	check('there is no frame in the page', (await js(`document.querySelectorAll('iframe,frame,webview').length`)) === 0);
	check('the Browser lists sounds, songs and snippets', await shows('the library', `/Sounds\\s*\\d+/.test(document.querySelector('.view-browser').innerText) && /Snippets\\s*\\d+/.test(document.querySelector('.view-browser').innerText)`, 30_000));
	await shot('web-tool-first');

	// ---- files
	await click('.rail-button[title="Files"]');
	check('the files of the template are there', await js(`['reference', 'help', 'lib', 'examples', 'samples'].every((name) => document.querySelector('.file-row[data-path="' + name + '"]'))`));
	await click('.side-head [title="New file"]');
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
	await open('README.md');
	check('a Markdown file is shown as a page', await js(`!!document.querySelector('.file-page:not([hidden]) .markdown h1')`));
	check('the song plays on behind it', (await js(`document.querySelector('.status').textContent`)).includes('playing'));
	await click('.file-row[data-path="examples"] .file-name');
	await open('examples/02-acid-techno.strudel');
	await until('the other song', async () => (await text()).includes('acid') || (await text()).includes('Acid'));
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

	// ---- the views of a song
	await click('.tabs [data-command="strdltn.view.arrangement"]');
	check('the Arrangement shows the parts', await shows('the Arrangement', `document.querySelector('.view-webview .viewport-song').innerText.includes('bass')`));
	await shot('web-tool-arrangement');
	await click('.tabs [data-command="strdltn.view.session"]');
	check('the Session has its columns and rows', await shows('the grid', `(() => { const at = (selector, n = 0) => document.querySelectorAll('.view-webview .grid > ' + selector)[n].getBoundingClientRect(); return at('.slot').x === at('.title').x && at('.slot').y > at('.title').y && at('.status', 1).x > at('.status').x && at('.status').y > at('.slot').y; })()`));
	await shot('web-tool-session');
	await click('.tabs [data-command="strdltn.view.code"]');

	// ---- help, settings, commands
	await click('.rail-button[title="Manual"]');
	check('the manual opens with its pictures', await shows('the manual', `[...document.querySelectorAll('.file-page:not([hidden]) .markdown img')].some((one) => one.naturalWidth > 0)`));
	await shot('web-tool-manual');
	await click('.rail-button[title="Files"]');
	await click('.file-row[data-path="reference"] .file-name');
	await open('reference/strudel-functions.md');
	check('the reference opens', await js(`document.querySelector('.file-page:not([hidden])').innerText.length > 50000`));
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

	// ---- the next visit
	await sleep(600);
	await start(base);
	await until('the tabs', () => js(`document.querySelectorAll('.tab').length > 3`));
	check('the open files are open again', (await js(`[...document.querySelectorAll('.tab')].map((one) => one.textContent).join()`)).includes('first.strudel'));
	await click('.tab .tab-name[title="test/first.strudel"]');
	check('a reload keeps the file', await until('the text', async () => (await text()).includes('First song')).then(() => true, () => false), (await text()).slice(0, 100));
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
	await shot('web-tool-share');
	await press('Escape', 'Escape');
	await js(`location.hash = '#~broken'`);
	check('a damaged link says so', await shows('the notice', `document.querySelector('.notice.error')?.innerText.includes('was not opened')`));

	// ---- delete, and bring back
	await click('.rail-button[title="Files"]');
	await js(`document.querySelector('.file-row[data-path="README.md"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 200 }))`);
	await click(named('.menu-item', 'Delete...'));
	await until('the question', () => js(`!!document.querySelector('dialog .buttons')`));
	await click(named('dialog button', 'Delete'));
	check('a file can be deleted', await shows('gone', `!document.querySelector('.file-row[data-path="README.md"]')`));
	check('no error in the page', !tab.problems.length, tab.problems.slice(0, 3));
	const noise = await js(`document.querySelector('.output').textContent.split('\\n').filter((line) => /\\berror\\b/i.test(line) && !line.includes('midi: refused')).slice(0, 5)`);
	check('no error in the output', !noise.length, noise);
}
