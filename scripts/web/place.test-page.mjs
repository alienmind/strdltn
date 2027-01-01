// Where the user is and the way back: the place line names it on every size of the page, what opens takes the place of the
// view, and Back returns to the one before.
import { sleep } from './chrome.mjs';

const line = (place) => `[...(document.querySelector('${place} .place')?.querySelectorAll('.place-step') ?? [])].map((step) => step.textContent)`;
const ENDS = (place, names) => `(() => { const steps = ${line(place)}; return ${JSON.stringify(names)}.join() === steps.slice(-${names.length}).join(); })()`;
const OPEN = `!!document.querySelector('.clip-window:not([hidden])')`;
/** The page that is open fills the place of the views, and is not a box over them. */
const FILLS = `(() => { const page = document.querySelector('dialog.page[open]'); const views = document.querySelector('.dock'); if (!page) return false; const a = page.getBoundingClientRect(); const b = views.getBoundingClientRect(); return Math.abs(a.left - b.left) < 2 && Math.abs(a.right - b.right) < 2 && Math.abs(a.bottom - b.bottom) < 2 && !page.matches(':modal'); })()`;

/** On a phone. The song in front has clips; `go` taps a view. */
export async function testPhonePlace({ js, click, shot }, { shows, go, check }) {
	const at = (what, ...names) => shows(what, ENDS('.phone-path', names));
	const back = async () => {
		await click('.phone-path .place-back');
		await sleep(200);
	};
	const row = (label) => click(`([...document.querySelectorAll('dialog[open]')].at(-1)?.querySelectorAll('.pick-row') ? [...[...document.querySelectorAll('dialog[open]')].at(-1).querySelectorAll('.pick-row')].find((one) => one.textContent.includes(${JSON.stringify(label)})) : undefined)`);
	const part = (name) => shows(name, `document.querySelector('.shell').dataset.part === '${name}'`);

	await go('session');
	await shows('the clips', `document.querySelector('.session .slot.filled')?.offsetWidth > 0`);
	check('the place line names the view', await at('Clips', 'Clips'), await js(line('.phone-path')));
	await js(`document.querySelector('.session .slot.filled').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
	await shows('the clip', OPEN);
	check('and the clip that is open', (await shows('the clip in it', `${line('.phone-path')}.length === 3`)) && (await js(`${line('.phone-path')}[1]`)) === 'Clips', await js(line('.phone-path')));
	check('the song stays in sight before it', await js(`(() => { const song = document.querySelector('.phone-path .place-file').getBoundingClientRect(); const rest = document.querySelector('.phone-path .place-steps').getBoundingClientRect(); return song.left >= 0 && song.width > 90 && song.right <= rest.left + 1 && rest.right <= innerWidth; })()`));
	check('the clip says it only once', await js(`document.querySelector('.clip-window-place').offsetWidth === 0`));
	await shot('web-phone-place-clip');
	await go('devices');
	await part('devices');
	check('another view over it is another place', await shows('Devices', `${line('.phone-path')}[1] === 'Devices'`));
	check('with the part it shows', await shows('the part', `${line('.phone-path')}.length === 3`), await js(line('.phone-path')));
	await sleep(400);
	await back();
	check('back from it the clip is still open', (await part('song')) && (await js(OPEN)));
	await go('session');
	check('the key of the view it lies over goes back to the view', (await shows('no clip', `!(${OPEN})`)) && (await at('Clips', 'Clips')));
	await js(`document.querySelector('.session .slot.filled').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
	await shows('the clip', OPEN);
	await go('arrangement');
	check('another view of the song does not stay behind the clip', (await shows('no clip', `!(${OPEN})`)) && (await at('Arrange', 'Arrange')));
	await sleep(400);

	await click('.phone-path .place-file');
	check('the name of the song opens the open ones, the one in front marked', (await at('the songs', 'Arrange', 'Open songs')) && (await js(`[...document.querySelectorAll('dialog .pick-more')].filter((one) => one.textContent.includes('shown now')).length === 1`)));
	await shot('web-phone-place-songs');
	await click('.phone-path .place-file');
	check('and closes them', (await shows('no page', `!document.querySelector('dialog')`)) && (await at('Arrange', 'Arrange')));
	await sleep(400);

	await click('.phone-more');
	check('the list behind the dots is a page', (await shows('the page', FILLS)) && (await at('More', 'Arrange', 'More')));
	check('with the bars in sight', await js(`['.strip .play', '.phone-view'].every((one) => { const { left, top, width, height } = document.querySelector(one).getBoundingClientRect(); return document.elementFromPoint(left + width / 2, top + height / 2)?.closest(one) !== null; })`));
	await shot('web-phone-place-more');
	await row('Settings');
	check('Settings open from it, one step further', (await shows('the settings', `document.querySelectorAll('dialog.settings .setting').length > 15`)) && (await at('Settings', 'More', 'Settings')), await js(line('.phone-path')));
	await shot('web-phone-place-settings');
	await back();
	check('back is the list', (await shows('no settings', `!document.querySelector('dialog.settings')`)) && (await at('More', 'More')));
	await back();
	check('and then the view', (await shows('no page', `!document.querySelector('dialog')`)) && (await at('Arrange', 'Arrange')));
	await click('.phone-more');
	await shows('the page', FILLS);
	await go('code');
	check('a key of the bar leaves the list', (await shows('no page', `!document.querySelector('dialog')`)) && (await at('Code', 'Code')));
	await sleep(400);

	await click('.strip-row .strip-more');
	check('the controls of the song are a page too', (await at('the controls', 'Code', 'Song controls')) && (await js(`(() => { const menu = document.querySelector('.strip-menu').getBoundingClientRect(); const views = document.querySelector('.dock').getBoundingClientRect(); return menu.width === innerWidth && Math.abs(menu.top - views.top) < 3 && Math.abs(menu.bottom - views.bottom) < 3; })()`)));
	await shot('web-phone-place-controls');
	await back();
	check('back closes them and nothing else', (await shows('no controls', `!document.querySelector('.strip-menu')?.offsetWidth`)) && (await at('Code', 'Code')));

	await go('browser');
	// The new track of an earlier check has taken it to the songs.
	await shows('its place', `!!document.querySelector('.view-browser .path .step')`, 30_000);
	await click('.view-browser .path .step');
	await shows('the library', `/Sounds\\s*\\d+/.test(document.querySelector('.view-browser').innerText)`, 30_000);
	const place = `document.querySelector('.view-browser .path .here')?.textContent`;
	const top = await js(place);
	await sleep(400);
	await click(`([...document.querySelectorAll('.view-browser .row-place .label')].find((one) => one.textContent === 'Drums'))`);
	await shows('the drums', `${place} !== ${JSON.stringify(top)}`);
	await back();
	check('back in the Browser is one place up', (await shows('the top', `${place} === ${JSON.stringify(top)}`)) && (await js(`document.querySelector('.shell').dataset.part`)) === 'browser');
	await back();
	check('and one more the place it was at', (await shows('the songs', `${place} !== ${JSON.stringify(top)}`)) && (await js(`document.querySelector('.shell').dataset.part`)) === 'browser');
	await back();
	check('and then the view before: the app took it to the songs, which is no step', await part('song'));
}

/** On a large page, with a song with clips in front. */
export async function testDeskPlace({ js, click, shot, press }, { shows, check }) {
	const at = (what, ...names) => shows(what, ENDS('.crumbs', names));
	await js(`document.querySelector('.strip-view[data-view="session"]').click()`);
	await at('Clips', 'Clips');
	await shows('the clips', `document.querySelector('.session .slot.filled')?.offsetWidth > 0`);
	check('the line under the tabs names the view', await at('Clips', 'Clips'), await js(line('.crumbs')));
	await click('.crumbs .place-file');
	check('the name of the song opens the open ones', await shows('the songs', `[...document.querySelectorAll('dialog .pick-more')].some((one) => one.textContent.includes('shown now'))`));
	await press('Escape', 'Escape', 27);
	await shows('no list', `!document.querySelector('dialog')`);
	await js(`document.querySelector('.session .slot.filled').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
	await shows('the clip', OPEN);
	check('a clip takes the place of the view', await js(`(() => { const clip = document.querySelector('.clip-window-box').getBoundingClientRect(); const view = document.querySelector('.viewport-song').getBoundingClientRect(); return view.width > 300 && Math.abs(clip.width - view.width) < 2 && Math.abs(clip.height - view.height) < 2; })()`));
	check('and the line says which', (await js(`${line('.crumbs')}.at(-2)`)) === 'Clips', await js(line('.crumbs')));
	await shot('web-place-clip');
	await js('history.back()');
	check('Back of the browser closes it', (await shows('no clip', `!(${OPEN})`)) && (await at('Clips', 'Clips')));
	await click('.rail-button[data-opens="settings"]');
	check('Settings take the place of the views', await shows('the page', FILLS));
	await shot('web-place-settings');
	await press('Escape', 'Escape');
	check('Escape leaves them', await shows('no page', `!document.querySelector('dialog')`));
	check('and the views work again', await js(`!document.querySelector('.dock').inert`));
	await js(`document.querySelector('.strip-view[data-view="code"]').click()`);
	await at('Code', 'Code');
}
