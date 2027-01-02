// Git in the web editor: sign in, clone, commit without a network, push, and the same file changed on both sides. GitHub is
// one in memory (gitServer.mjs); the relay is the real one.
import { readFileSync } from 'node:fs';
import { sleep, until } from './chrome.mjs';
import { serveRelay } from './gitServer.mjs';

const STARTED = `!document.querySelector('.starting') && document.querySelectorAll('.tab').length > 0`;
const EDITOR = `(document.querySelector('.view-webview .cm-content').cmTile ?? document.querySelector('.view-webview .cm-content').cmView).view`;
const GITHUB = '.action[title^="GitHub:"]';
const named = (selector, text) => `([...document.querySelectorAll('${selector}')].findLast((one) => one.textContent.trim().startsWith(${JSON.stringify(text)}) && one.getClientRects().length))`;
const SONG = '// @title One\n$: s("bd*4")\n';

export async function testGit(tab, base, check) {
	const { js, click, shot, load, site, send } = tab;
	const shows = (what, expression, ms = 15_000) => until(what, () => js(expression).catch(() => false), ms).then(() => true, () => false);
	const press = async (text, selector = '.git button') => {
		await until(`the button ${text}`, () => js(`!!${named(selector, text)} && !${named(selector, text)}.disabled`).catch(() => false));
		await click(named(selector, text));
	};
	/** What the host has done shows a moment later. */
	const tap = async (target) => {
		await until(target, () => js(target.startsWith('(') ? `!!${target}` : `!!document.querySelector(${JSON.stringify(target)})?.getClientRects().length`).catch(() => false));
		await click(target);
	};
	const start = async (address) => {
		await load(address);
		await until('the editor', () => js(STARTED).catch(() => false), 30_000);
	};
	const openFiles = async () => {
		if (!(await js(`!!document.querySelector('.files')?.getClientRects().length`)))
			// The bar at the left is hidden until the mouse is there.
			await js(`document.querySelector('.rail-button[title="Files"]').click()`);
		await until('the files', () => js(`!!document.querySelector('.files')?.getClientRects().length`));
	};
	/** The song goes from its page to the file a moment after the last letter. */
	const write = async (text) => {
		await js(`${EDITOR}.dispatch({ changes: { from: 0, to: ${EDITOR}.state.doc.length, insert: ${JSON.stringify(text)} } })`);
		await sleep(1200);
	};
	/** What a check that failed met. */
	const seen = () => js(`({ pages: [...document.querySelectorAll('dialog')].map((one) => one.innerText.slice(0, 300)), notices: [...document.querySelectorAll('.notice')].map((one) => one.innerText), tabs: [...document.querySelectorAll('.tab')].map((one) => one.className + ' ' + one.textContent.trim()), files: [...document.querySelectorAll('.file-row')].map((one) => one.className + ' ' + one.textContent.trim()), song: document.querySelector('.view-webview .cm-content') ? ${EDITOR}.state.doc.toString().slice(0, 200) : 'none' })`).catch(({ message }) => message);
	const dialog = (text) => shows(text, `[...document.querySelectorAll('dialog.git')].some((one) => one.innerText.includes(${JSON.stringify(text)}))`);
	const message = (text) => js(`(() => { const field = [...document.querySelectorAll('.git textarea')].at(-1); field.value = ${JSON.stringify(text)}; })()`);

	// ---- an address of its own, so that nothing is kept for the page with a relay
	const plain = base.replace('127.0.0.1', 'localhost');
	await start(plain);
	await openFiles();
	check('without a relay nothing of git is shown', !(await js(`[...document.querySelectorAll('.action[title^="GitHub:"]')].some((one) => one.getClientRects().length)`)));

	const server = await serveRelay(new URL(base).origin);
	try {
		const mine = server.account.add('me/songs');
		server.account.add('me/secret');
		await mine.commit('main', { 'one.strudel': SONG, 'two.strudel': '$: s("hh*8")\n', 'samples/kick.wav': new Uint8Array([82, 73, 70, 70, 0, 1]) }, 'first songs');
		site.files['index.html'] = readFileSync('dist-web/index.html', 'utf8').replace('<head>', `<head><meta name="git-relay" content="${server.address}">`);

		// ---- sign in and choose
		await start(base);
		await openFiles();
		check('with one there is a button', await shows('the button', `[...document.querySelectorAll('.action[title^="GitHub:"]')].some((one) => one.getClientRects().length)`));
		await click(GITHUB);
		await press('Sign in with GitHub');
		check('the sign-in leads to the page to choose', await shows('the choice', `document.querySelectorAll('input[name=repo]').length === 2`));
		check('with nothing ticked, and no button yet for a tap that was meant for something else', await js(`!document.querySelector('input:checked') && getComputedStyle(document.querySelector('button')).visibility === 'hidden'`));
		await shot('web-git-choose');
		await click('input[value="me/songs"]');
		await shows('the yes', `getComputedStyle(document.querySelector('button')).visibility === 'visible'`);
		await click('button');
		await until('the editor again', () => js(STARTED).catch(() => false), 30_000);
		check('and back to the repositories', await dialog('Signed in as Me'));
		await shot('web-git-repositories');

		// ---- what a song could do
		const asSong = (method, path) => js(`fetch(${JSON.stringify(server.address)} + ${JSON.stringify(path)}, { method: '${method}', credentials: 'include', headers: { 'x-strdltn-git': '1' } }).then((answer) => String(answer.status), () => 'no answer')`);
		check('a script of the page cannot read the page to choose', (await js(`fetch('${server.address}/repos', { credentials: 'include' }).then(() => 'read', () => 'no answer')`)) === 'no answer');
		check('nor reach a repository that was not chosen', (await asSong('GET', '/repos/me/secret')) === '403');
		check('nor remove a branch', (await asSong('DELETE', '/repos/me/songs/git/refs/heads/main')) !== '200' && mine.refs.has('main'));
		check('nor see the sign-in', !(await js('document.cookie')).includes('session'));

		// ---- clone
		await press('Clone');
		check('a clone opens with no changes', await dialog('No changes since the newest commit'));
		await js(`[...document.querySelectorAll('dialog.git')].reverse().forEach((one) => one.close())`);
		await openFiles();
		await tap(named('.file-row .file-name', 'songs'));
		check('its files are in Files', await shows('the files', `!!${named('.file-row .file-name', 'one.strudel')} && !!${named('.file-row .file-name', 'samples')}`));
		await tap(named('.file-row .file-name', 'one.strudel'));
		check('one opens', await shows('the song', `${EDITOR}.state.doc.toString().startsWith('// @title One') && ${EDITOR}.state.doc.toString().includes('bd*4')`), await seen());

		// ---- a commit without a network
		server.state.down = true;
		await write(SONG.replace('bd*4', 'bd*8'));
		await openFiles();
		await tap('.file-clone');
		check('the change is listed', await dialog('one.strudel'), await seen());
		await tap(named('.git-changes .git-name', 'one.strudel'));
		check('with its lines', await shows('the lines', `document.querySelector('.git-line.added')?.textContent.includes('bd*8') && document.querySelector('.git-line.removed')?.textContent.includes('bd*4')`));
		await shot('web-git-diff');
		await js(`[...document.querySelectorAll('dialog.git')].at(-1).close()`);
		await message('faster kick');
		await press('Commit');
		check('a commit needs no network', await dialog('1 not pushed'));
		await shot('web-git-clone');
		check('and GitHub has nothing of it', mine.log('main').length === 1);
		await js(`[...document.querySelectorAll('dialog.git')].reverse().forEach((one) => one.close())`);
		check('the place line says so beside the song', await shows('the sign', `document.querySelector('.place-unpushed')?.textContent === '1 not pushed'`));
		await shot('web-git-not-pushed');

		// ---- the network is back
		await start(base);
		check('after a restart without a network the commit is still here', await shows('the sign', `!!document.querySelector('.place-unpushed')`, 20_000));
		server.state.down = false;
		await tap('.place-unpushed');
		await press('Push now');
		check('a push brings it to GitHub', await until('the commit', () => mine.log('main')[0] === 'faster kick').then(() => true, () => false), mine.log('main'));
		check('and the sign goes', await shows('no sign', `!document.querySelector('.place-unpushed')`));
		check('by the user who signed in', mine.commits.get(mine.refs.get('main')).author.email === '7+Me@users.noreply.github.com');

		// ---- the same file on both sides
		await js(`[...document.querySelectorAll('dialog.git')].reverse().forEach((one) => one.close())`);
		await mine.commit('main', { 'one.strudel': '$: s("cp")\n' }, 'theirs');
		await write(SONG.replace('bd*4', 'bd*2'));
		await openFiles();
		await tap('.file-clone');
		await dialog('one.strudel');
		await message('slower kick');
		await press('Commit');
		const apart = () => [...mine.refs.keys()].find((name) => name.startsWith('strdltn/web-'));
		check('our commit gets a branch of its own', await until('the branch', apart).then(() => true, () => false), [...mine.refs.keys()]);
		check('and theirs stays as it is', mine.text('main', 'one.strudel') === '$: s("cp")\n' && mine.text(apart(), 'one.strudel').includes('bd*2'));
		check('the user is told', await shows('the notice', `[...document.querySelectorAll('.notice')].some((one) => one.textContent.includes('Nothing was overwritten'))`));
		await shot('web-git-apart');

		// ---- on a phone
		await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
		await send('Emulation.setTouchEmulationEnabled', { enabled: true });
		await press('History');
		check('the history has all commits', await dialog('slower kick'));
		await shot('web-git-phone-history');
		await js(`[...document.querySelectorAll('dialog.git')].at(-1).close()`);
		await shot('web-git-phone-clone');
		check('nothing is wider than a phone', await js(`[...document.querySelectorAll('dialog.git .box-body')].every((one) => one.scrollWidth <= one.clientWidth + 1)`));
		check('no error in the page', !tab.problems.length, tab.problems.slice(0, 3));
	} catch (error) {
		await shot('web-git-failed');
		throw new Error(`${error.message} ${JSON.stringify(await seen())}`);
	} finally {
		server.close();
	}
}
