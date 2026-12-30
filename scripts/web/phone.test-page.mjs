// The web editor on a phone: one part fills the page, a bar at the bottom changes it, and nothing hides the song by itself.
import { until } from './chrome.mjs';

export async function testPhone(tab, base, check) {
	const { js, click, shot, send, load, press } = tab;
	const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
	const shows = (what, expression, ms = 10_000) => until(what, () => js(expression).catch(() => false), ms).then(() => true, () => false);
	const go = (label) => click(`.rail-button[data-label="${label}"]`);
	/** The parts in sight, and how much of the page's width each has. */
	const parts = () => js(`Object.fromEntries(['songs', 'side', 'panel'].flatMap((name) => { const { width, height } = document.querySelector('.' + name).getBoundingClientRect(); return width * height ? [[name, Math.round(100 * width / innerWidth)]] : []; }))`);
	const only = async (name) => {
		const now = await parts();
		return Object.keys(now).join() === name && now[name] === 100;
	};
	const fits = () => js(`document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.rail-button')].filter((one) => one.offsetWidth).every((one) => { const { left, right, bottom } = one.getBoundingClientRect(); return left >= 0 && right <= innerWidth + 1 && bottom <= innerHeight + 1; })`);

	await send('Emulation.setTouchEmulationEnabled', { enabled: true });
	await size(390, 760);
	await load(base);
	await until('the editor', () => js(`!document.querySelector('.starting') && !!document.querySelector('.view-webview .cm-content')`), 30_000);
	check('a visit starts with the song, over the whole width', await only('songs'), await parts());
	check('the bar fits', await fits());
	check('a song that is not saved has a button for it', await js(`(document.querySelector('.tabs [data-command="strdltn.saveSong"]')?.getBoundingClientRect().right ?? 1e4) <= innerWidth && !!document.querySelector('.tabs [data-command="strdltn.saveSong"] svg')`));
	await shot('web-phone-song');

	await go('Files');
	check('Files fills the page', await only('side'), await parts());
	await shot('web-phone-files');
	await click('.side-head [title="New file"]');
	await until('the question', () => js(`!!document.querySelector('dialog .field')`));
	await js(`document.querySelector('dialog .field').select()`);
	await tab.type('mine.strudel');
	await press('Enter', 'Enter', 0, '\r');
	check('a new file shows', (await until('the file', () => only('songs')).then(() => true, () => false)) && (await shows('its tab', `document.querySelector('.tab.active').textContent.includes('mine')`)));
	await go('Files');
	await until('its row', () => js(`!!document.querySelector('.file-row.active')`));
	await click('.file-row.active .file-name');
	check('a tap on the open file goes to the song', await until('the song', () => only('songs')).then(() => true, () => false));
	await click(`([...document.querySelectorAll('.tab .tab-name')].find((one) => one.textContent.includes('On My Way')))`);
	await shows('the demo again', `document.querySelector('.tab.active').textContent.includes('On My Way')`);

	await go('Browser');
	check('the Browser fills the page and fits', (await only('side')) && (await shows('the library', `/Sounds\\s*\\d+/.test(document.querySelector('.view-browser').innerText)`, 30_000)) && (await js(`document.querySelector('.view-browser').scrollWidth <= innerWidth`)), await parts());
	await shot('web-phone-browser');
	await click(`([...document.querySelectorAll('.view-browser button')].find((one) => one.title.startsWith('Play')))`);
	check('Play is heard', await tab.heard());
	check('Play leaves the Browser in sight', await only('side'), await parts());
	await go('Mix');
	check('the Faders and Devices fill the page', await only('panel'), await parts());
	await click('.panel-name[data-view="strdltn.mixer"]');
	check('the Faders show the parts', await shows('the faders', `document.querySelector('.view-mixer').innerText.length > 20`));
	await shot('web-phone-faders');
	await go('Mix');
	check('a second tap goes back to the song', await only('songs'), await parts());

	await size(760, 360);
	check('held sideways the song still has the page', (await until('the song', () => only('songs')).then(() => true, () => false)) && (await fits()), await parts());
	await shot('web-phone-sideways');
	await size(1400, 900);
	check('a large window has all parts again', await shows('all', `document.querySelector('.side').offsetWidth > 200 && document.querySelector('.panel').offsetHeight > 80 && document.querySelector('.songs').offsetWidth > 300`), await parts());
	check('no error in the page', !tab.problems.length, tab.problems.slice(0, 3));
}
