// The play page: a song to hear and to read, and nothing to change it with.
import { deflateSync } from 'node:zlib';
import { sleep, until } from './chrome.mjs';

const LINKED = '// from a link: \u00f1\nsetcpm(120/4)\n$: s("sawtooth*4").note("c2").gain(slider(.5))\n';
const oldForm = (song) => `#${encodeURIComponent(Buffer.from(song).toString('base64'))}`;
const newForm = (song) => `#~${deflateSync(Buffer.from(song)).toString('base64url')}`;

export async function testPlay(tab, base, check) {
	const { js, click, shot, press } = tab;
	const view = `(document.querySelector('.cm-content').cmTile ?? document.querySelector('.cm-content').cmView).view`;
	const text = () => js(`${view}.state.doc.toString()`);
	const status = () => js(`document.getElementById('status').textContent`);
	const shown = (id) => js(`!document.getElementById('${id}').hidden && document.getElementById('${id}').textContent.trim()`);
	const says = (what) => until(what, async () => (await status()) === what, 30_000).then(() => true, () => false);
	const load = async (address) => {
		await tab.load(address);
		await until('the song', () => js(`!!document.querySelector('.cm-content')`));
	};

	await load(base);
	check('it shows the demo', (await text()).includes('On My Way to Hell'), (await text()).slice(0, 80));
	await says('ready');
	await click('#play');
	check('the demo is heard after one click', await tab.heard(), await status());
	await sleep(3000);
	await shot('web-play');
	check('Source leads to the code of this build', /\/tree\/./.test(await js(`document.getElementById('source').href`)));
	check('the demo has no error', !(await shown('problem')), await shown('problem'));
	check('the readouts follow the song', (await js(`document.getElementById('tempo').textContent`)) === '137');
	await click('#stop');
	check('Stop stops it', await says('stopped'));
	const demo = await text();
	await click('.cm-content');
	await tab.type('x');
	await press('Backspace', 'Backspace');
	check('the code cannot be typed into', (await text()) === demo);
	check('there is nothing to edit or keep a song with', await js(`!document.querySelector('#new, #open, #save, #file, #keep') && !localStorage.getItem('strdltn.song')`));

	await load(base + oldForm(LINKED));
	check('a link in the old form of strudel.cc opens', (await text()) === LINKED, await text());
	check('it says it comes from a link', await shown('from-link'));
	await sleep(1500);
	check('it does not play by itself', (await status()) !== 'playing' && (await js('peak()')) === 0, await status());
	await says('ready');
	await click('#play');
	check('it plays after a click', await tab.heard(), await status());
	await click('#share');
	const links = await js(`[document.getElementById('link-ours').value, document.getElementById('link-strudel').value]`);
	check('Share gives a link here and to strudel.cc', links[0].startsWith(`${base}#~`) && links[1].startsWith('https://strudel.cc/#~'), links);
	await shot('web-play-share');
	await js(`document.getElementById('link-open').value = ${JSON.stringify(`https://strudel.cc/${newForm('// another one\n$: s("bd")\n')}`)}`);
	await click('#link-form button');
	check('a pasted link opens', await until('it', async () => (await text()).startsWith('// another one')).then(() => true, () => false));
	check('and the song before stopped', await says('stopped'), await status());
	await tab.send('Page.reload');
	await sleep(1500);
	check('a reload keeps the song of the address', (await text()).startsWith('// another one'));
	await load(base + newForm(LINKED).slice(0, -20));
	check('a damaged link says so', String(await shown('problem')).includes('was not opened'), await shown('problem'));
	await load(base + newForm('s("bd*4"'));
	await says('ready');
	await click('#play');
	check('a mistake in the code is shown', await until('the error', () => shown('problem'), 5000).catch(() => false));
	check('no error in the page', !tab.problems.length, tab.problems.slice(0, 3));
}
