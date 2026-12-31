// The web editor as an app: Chrome would install it, it starts without its server, and a new version comes without a loss.
import { readFileSync } from 'node:fs';
import { until } from './chrome.mjs';

const EDITOR = `document.querySelector('.view-webview .cm-content')`;
const SIGN = `([...document.querySelectorAll('.status-item')].find((one) => one.textContent.includes('New version')))`;

export async function testApp(tab, base, check) {
	const { js, click, press, type, load, send, site, shot } = tab;
	const holds = (what, expression, ms = 10_000) => until(what, () => js(expression).catch(() => false), ms).then(() => true, () => false);
	const started = () => holds('the editor', `!document.querySelector('.starting') && !!${EDITOR}`, 30_000);
	const write = async (text) => {
		await js(`${EDITOR}.focus()`);
		await press('End', 'End', 2);
		await type(text);
	};

	await load(base);
	check('it starts', await started());
	const { errors } = await send('Page.getAppManifest');
	const { installabilityErrors } = await send('Page.getInstallabilityErrors');
	check('Chrome would install it', !errors.length && !installabilityErrors.length, { errors, installabilityErrors });
	check('all its files are kept', await holds('the service worker', `navigator.serviceWorker.getRegistration().then((one) => one?.active?.state === 'activated')`, 30_000));
	check('the first visit has no new version', !(await js(`!!${SIGN}`)));

	site.down = true;
	// The whole song: the editor draws only the lines in view.
	await js(`${EDITOR}.focus()`);
	await press('a', 'KeyA', 2);
	await type('// written before the network went');
	await holds('the save', `new Promise((done) => setTimeout(() => done(true), 600))`);
	await load(base);
	check('it starts without the server', await started());
	check('with the song as it was left', await holds('the line', `${EDITOR}.innerText.includes('before the network went')`));
	check('the Browser has its sounds', await holds('the library', `/Sounds\\s*\\d+/.test(document.querySelector('.view-browser').innerText)`, 30_000));
	await js(`${EDITOR}.focus()`);
	await press('a', 'KeyA', 2);
	await type('$: note("c3 e3 g3").s("sawtooth").lpf(900)');
	await press('Enter', 'Enter', 2);
	check('a synth is heard without the server', await tab.heard());
	await press('.', 'Period', 2);
	await shot('web-app-offline');

	site.down = false;
	site.signIn = true;
	await load(base);
	check('a server that wants a sign-in is let through', await holds('the form', `document.body.innerText.includes('Sign in')`));
	site.signIn = false;
	await load(base);
	await started();

	// A page in use keeps its version until its user takes the new one.
	await js(`${EDITOR}.focus()`);
	await press('End', 'End', 2);
	const version = (name) => {
		const [, own] = /version:"(\w+)"/.exec(readFileSync('dist-web/service-worker.js', 'utf8'));
		for (const file of ['service-worker.js', 'index.html']) site.files[file] = readFileSync(`dist-web/${file}`, 'utf8').replace(own, name);
	};
	const TAG = `([...document.querySelectorAll('.status-item')].find((one) => /^v\\d/.test(one.textContent)))`;
	check('the status line has the version', await js(`!!${TAG}`));
	await click(TAG);
	check('a click on it says that it is the newest', await holds('the notice', `[...document.querySelectorAll('.notice')].some((one) => one.textContent.includes('is the newest version'))`));
	version('thenextone');
	site.files['editor.css'] = `${readFileSync('dist-web/editor.css', 'utf8')}\n:root { --next-version: yes; }`;
	await js(`navigator.serviceWorker.getRegistration().then((one) => one.update())`);
	check('a new version says so', await holds('the sign', `!!${SIGN}`, 30_000));
	await shot('web-app-new-version');
	const isNew = `getComputedStyle(document.documentElement).getPropertyValue('--next-version').trim() === 'yes'`;
	check('and waits', !(await js(isNew)));
	await write('\n// written just before the restart');
	// Chrome does not let the old service worker go while it waits for an answer.
	await js(`void fetch('http://localhost:' + location.port + '/hangs.wav').catch(() => 0)`);
	await click(SIGN);
	check('a click restarts with it, also while a sound still loads', (await holds('the new file', isNew, 15_000)) && (await started()));
	check('the last letters are there', await holds('the line', `${EDITOR}.innerText.includes('just before the restart')`), await js(`${EDITOR}.innerText`));
	check('one version is kept', await holds('the old one gone', `caches.keys().then((all) => all.filter((name) => name.startsWith('strdltn-app-')).join() === 'strdltn-app-thenextone')`, 60_000));
	site.files['editor.css'] = `${readFileSync('dist-web/editor.css', 'utf8')}\n:root { --next-version: again; }`;
	version('thethirdone');
	await load(base);
	check('a page that was only opened takes the next version by itself', (await holds('the third version', `getComputedStyle(document.documentElement).getPropertyValue('--next-version').trim() === 'again'`, 30_000)) && (await started()));
	check('with the song', await holds('the line', `${EDITOR}.innerText.includes('just before the restart')`));
	site.files['editor.css'] = `${readFileSync('dist-web/editor.css', 'utf8')}\n:root { --next-version: last; }`;
	version('thefourthone');
	await click(TAG);
	check('a click on the version gets the newest', (await holds('the fourth version', `getComputedStyle(document.documentElement).getPropertyValue('--next-version').trim() === 'last'`, 30_000)) && (await started()));
	check('no error in the page', !tab.problems.length, tab.problems.slice(0, 3));
}
