// The import of a sample pack in the Browser: a folder, a zip and a drop, with sounds made here. Chrome's own dialog for
// files does not open: DevTools gives the field its files.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { zipSync } from 'fflate';
import { toneWav as wav } from '../../src/test/m0/toneWav.ts';
import { until } from './chrome.mjs';

const PACK = {
	'Kicks/Kick Deep.wav': wav(60),
	'Kicks/Kick Hard.wav': wav(80),
	'Kicks/Kick Same.wav': wav(60),
	'Snare 01.wav': wav(200),
	'Hats/Closed Hat.wav': wav(900),
	'Loops/Groove 120bpm.wav': wav(150),
	'Mystery.wav': wav(330),
	'readme.txt': Buffer.from('no sound'),
};
const SHEET = '.view-browser .pack-import:not([hidden])';
const named = (selector, text) => `([...document.querySelectorAll('${selector}')].find((one) => one.textContent.trim().startsWith(${JSON.stringify(text)})))`;
/** The files of a pack in the browser's storage, and the list of the samples folder. */
const STORED = (pack) => `new Promise((done, fail) => {
	const open = indexedDB.open('strdltn', 1);
	open.onerror = () => fail(open.error);
	open.onsuccess = () => { const all = open.result.transaction('files').objectStore('files').getAllKeys(); all.onsuccess = () => { open.result.close(); done(all.result.map(String).filter((path) => path.includes('/${pack}_')).map((path) => path.split('samples/')[1]).sort()); }; };
})`;

function makeFolder(files) {
	const folder = mkdtempSync(join(tmpdir(), 'strdltn-pack-'));
	for (const [path, data] of Object.entries(files)) {
		mkdirSync(dirname(join(folder, path)), { recursive: true });
		writeFileSync(join(folder, path), data);
	}
	return folder;
}

/** What each part of the test does with the sheet. */
function sheetOf({ js, click, send, type }, shows) {
	const groups = () => js(`Object.fromEntries([...document.querySelectorAll('${SHEET} .pack-group')].map((one) => [one.dataset.category, Number(one.querySelector('.count').textContent)]))`);
	const notes = () => js(`document.querySelector('${SHEET} .pack-notes').innerText`);
	const phase = (name) => shows(`the phase ${name}`, `document.querySelector('${SHEET}').dataset.phase === '${name}'`);
	const open = async () => {
		await click('.view-browser .page-more');
		await click(named('.menu-item', 'Import a sample pack'));
		await until('the import', () => js(`!!document.querySelector('${SHEET}')`));
	};
	/** A click on a button that asks for files, and the files the user would pick. */
	const give = async (label, paths) => {
		await click(named(`${SHEET} .pack-choose button`, label));
		const field = await until('the field for files', async () => (await send('Runtime.evaluate', { expression: `document.querySelector('.given-files')` })).result.objectId);
		await send('DOM.setFileInputFiles', { files: paths, objectId: field });
	};
	const rename = async (name) => {
		await click(`${SHEET} input[aria-label="Name of the pack"]`);
		await js(`document.activeElement.select()`);
		await js(`window.fieldLeft = 0; document.activeElement.addEventListener('blur', () => window.fieldLeft++)`);
		for (const letter of name) await type(letter);
	};
	const button = (label) => named(`${SHEET} .pack-foot button`, label);
	return { groups, notes, phase, open, give, rename, button };
}

async function importsFolder({ js, click, shot }, { groups, notes, phase, open, give, rename, button }, { shows, check }, folder) {
	await open();
	await shot('web-pack-start');
	await give('Choose a folder', [folder]);
	check('a folder is sorted by its names', (await phase('ready')) && JSON.stringify(await groups()) === JSON.stringify({ bd: 3, sd: 1, hh: 1, loop: 1, misc: 1 }), await js(`document.querySelector('.view-browser .pack-import').innerText`));
	check('what is not clear is said', /1 sound not recognised/.test(await notes()) && /1 sound in Loops/.test(await notes()) && /1 sound left out: the pack has the same one/.test(await notes()) && /1 other file left out/.test(await notes()), await notes());
	await rename('tr909');
	check('the name of a drum machine is refused', (await shows('the problem', `/drum machine/.test(document.querySelector('${SHEET} .pack-problem').textContent)`)) && (await js(`${button('Import')}.disabled`)));
	await rename('mykit');
	await phase('ready');
	check('the field keeps the focus while the sheet is drawn again', (await js('window.fieldLeft')) === 0, await js('window.fieldLeft'));
	await click(`(document.querySelector('${SHEET} .pack-group[data-category="misc"] .pack-fold'))`);
	await click(`(document.querySelector('${SHEET} .pack-sound .chip'))`);
	await click(named('.pack-menu .menu-item', 'Clap'));
	check('a sound is moved by hand', await shows('the clap', `!!document.querySelector('${SHEET} .pack-group[data-category="cp"]') && !document.querySelector('${SHEET} .pack-group[data-category="misc"]')`), await groups());
	await shot('web-pack-sorted');
	check('nothing is written before Import', !(await js(STORED('mykit'))).length);
	await click(button('Import'));
	check('the import ends', await phase('done'), await js(`document.querySelector('.view-browser .pack-import').innerText`));
	const files = await js(STORED('mykit'));
	check('the sounds are in the samples folder, each once', files.join() === 'mykit_bd/0000_Kick_Deep.wav,mykit_bd/0001_Kick_Hard.wav,mykit_cp/0000_Mystery.wav,mykit_hh/0000_Closed_Hat.wav,mykit_loop/0000_Groove_120bpm.wav,mykit_sd/0000_Snare_01.wav', files);
	await shot('web-pack-done');
	check('they are listed a moment later', await shows('the button', `!${button('Show them')}.disabled`));
	await click(button('Show them'));
	check('the Browser shows them as a kit', (await shows('the kit', `document.querySelectorAll('.view-browser .results .row').length >= 4`)) && /mykit/i.test(await js(`document.querySelector('.view-browser .path').innerText`)), await js(`document.querySelector('.view-browser').innerText.slice(0, 500)`));
	await shot('web-pack-kit');
}

async function addsZip({ js, click }, { phase, open, give, rename, button }, { shows, check }, zip) {
	await open();
	writeFileSync(zip, zipSync({ 'More/Kick New.wav': wav(70), 'More/Kick Deep.wav': PACK['Kicks/Kick Deep.wav'] }));
	await give('Choose files', [zip]);
	await phase('ready');
	await rename('mykit');
	check('a zip into the same pack brings only what is new', await shows('the plan', `${button('Import 1 sound')} && document.querySelector('${SHEET}').dataset.phase === 'ready'`), await js(`document.querySelector('.view-browser .pack-import').innerText`));
	await click(button('Import 1 sound'));
	await phase('done');
	const kicks = (await js(STORED('mykit'))).filter((path) => path.startsWith('mykit_bd'));
	check('the new one comes after those that are there', kicks.join() === 'mykit_bd/0000_Kick_Deep.wav,mykit_bd/0001_Kick_Hard.wav,mykit_bd/0002_Kick_New.wav', kicks);
	await click(button('Close'));
}

async function takesDrop({ js }, { phase }, { shows, check }) {
	await js(`(() => {
		const data = new DataTransfer(), bytes = Uint8Array.from(atob('${Buffer.from(wav(440)).toString('base64')}'), (one) => one.charCodeAt(0));
		data.items.add(new File([bytes], 'Ride Long.wav', { type: 'audio/wav' }));
		const target = document.querySelector('.view-browser .results') ?? document.querySelector('.view-browser');
		for (const type of ['dragover', 'drop']) target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
	})()`);
	check('a file dropped on the Browser opens the import', (await shows('the ride', `!!document.querySelector('${SHEET} .pack-group[data-category="rd"]')`)) && (await phase('ready')));
	await js(`document.querySelector('${SHEET}').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
	check('Escape closes it, with nothing written', (await shows('closed', `!document.querySelector('${SHEET}')`)) && !(await js(STORED('pack'))).length);
}

/** `replaceText` writes the song in front. Files is in front at the end, and nothing is searched in the Browser. */
export async function testPackImport(tab, { replaceText, shows, check, play, stop }) {
	const folder = makeFolder(PACK);
	const sheet = sheetOf(tab, shows);
	await tab.send('Page.setInterceptFileChooserDialog', { enabled: true });
	try {
		await tab.click('.rail-button[title="Browser"]');
		await importsFolder(tab, sheet, { shows, check }, folder);
		await replaceText('setcpm(120/4)\n$kit: s("bd*4").bank("mykit")\n');
		await play();
		check('a song plays it as a bank', await tab.heard());
		await stop();
		await addsZip(tab, sheet, { shows, check }, join(folder, 'More Hits.zip'));
		await takesDrop(tab, sheet, { shows, check });
	} finally {
		await tab.send('Page.setInterceptFileChooserDialog', { enabled: false });
		rmSync(folder, { recursive: true, force: true });
	}
	// The steps after this one search the whole Browser.
	await tab.js(`(() => { const field = document.querySelector('.view-browser .search input'); field.value = ''; field.dispatchEvent(new Event('input')); document.querySelector('.view-browser .path .step')?.click(); })()`);
	await tab.click('.rail-button[title="Files"]');
}
