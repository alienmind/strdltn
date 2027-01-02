// The web editor on a phone: one thing fills the page, the bar at the bottom changes it, Play is always in sight, and a
// finger launches clips and turns knobs.
import { until } from './chrome.mjs';
import { testPads } from './pads.test-page.mjs';
import { testPhonePlace } from './place.test-page.mjs';
import { testPiano } from './piano.test-page.mjs';
import { testPhoneTakes } from './takes.test-page.mjs';
import { testShareDevices } from './share.test-page.mjs';

export async function testPhone(tab, base, check) {
	const { js, click, shot, send, load, press } = tab;
	const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
	const shows = (what, expression, ms = 10_000) => until(what, () => js(expression).catch(() => false), ms).then(() => true, () => false);
	const go = (view) => click(`.phone-view[data-view="${view}"]`);
	const lit = () => js(`document.querySelector('.phone-view.active')?.dataset.view`);
	/** A row of a list of the page (the dots, the song's name). */
	const row = async (list, label) => {
		await click(list);
		await until('the list', () => js(`!!document.querySelector('dialog .pick-row')`));
		await click(`([...document.querySelectorAll('dialog .pick-row')].find((one) => one.textContent.includes(${JSON.stringify(label)})))`);
	};
	const touch = (type, ...points) => send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
	const middle = (element) => js(`(() => { const { left, top, width, height } = (${element}).getBoundingClientRect(); return [left + width / 2, top + height / 2]; })()`);
	const slide = async ([x, y], [dx, dy]) => {
		await touch('touchStart', [x, y]);
		for (let i = 1; i <= 10; i++) await touch('touchMove', [x + (dx * i) / 10, y + (dy * i) / 10]);
		await touch('touchEnd');
	};
	/** The parts in sight, and how much of the page's width each has. */
	const parts = () => js(`Object.fromEntries([...document.querySelectorAll('.dock > .pane')].flatMap((pane) => { const { width, height } = pane.getBoundingClientRect(); const { view } = pane.dataset; const name = view === 'song' ? 'songs' : view === 'browser' || view === 'files' ? 'side' : 'panel'; return width * height ? [[name, Math.round(100 * width / innerWidth)]] : []; }))`);
	const only = async (name) => {
		const now = await parts();
		return Object.keys(now).join() === name && now[name] === 100;
	};
	const fits = () => js(`document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.phone-view, .phone-button')].filter((one) => one.offsetWidth).every((one) => { const { left, right, bottom } = one.getBoundingClientRect(); return left >= 0 && right <= innerWidth + 1 && bottom <= innerHeight + 1; })`);

	await send('Emulation.setTouchEmulationEnabled', { enabled: true });
	await size(390, 760);
	await load(base);
	await until('the editor', () => js(`!document.querySelector('.starting') && !!document.querySelector('.view-webview .cm-content')`), 30_000);
	check('a first visit starts with a new track', await shows('its name', `document.querySelector('.place-file').textContent.includes('New Track')`), await js(`document.querySelector('.place-file').textContent`));
	check('on its clips', await shows('the clips', `document.querySelector('.phone-view.active')?.dataset.view === 'session' && !!document.querySelector('.slot')`), await lit());
	await row('.phone-more', 'All files');
	await until('the demos', () => js(`!!document.querySelector('.example-row')`));
	await click(`([...document.querySelectorAll('.example-row .file-name')].find((one) => one.textContent.includes('(Session)')))`);
	check('a song with sections opens on its clips, over the whole width', (await only('songs')) && (await shows('the clips', `document.querySelectorAll('.slot').length > 10`)) && (await lit()) === 'session', await parts());
	check('the bars fit, with Play and Undo at the top', (await fits()) && (await shows('the strip', `['.play', '.stop', '.undo', '.strip-more'].every((one) => { const { width, height, right } = document.querySelector('.strip-row ' + one).getBoundingClientRect(); return width >= 38 && height >= 38 && right <= innerWidth; })`)));
	check('its views are only at the bottom', await js(`document.querySelector('.strip-views').offsetWidth === 0`));
	check('the Browser is the first of the bar', (await js(`document.querySelector('.phone-view').dataset.view`)) === 'browser');
	await go('browser');
	await shows('its menu', `!!document.querySelector('.view-browser .page-more')?.offsetWidth`, 30_000);
	await click('.view-browser .page-more');
	await click(`([...document.querySelectorAll('.menu-item')].find((one) => one.textContent.startsWith('Import a sample pack')))`);
	check('the import of a pack opens over it, and its buttons fit a finger', await shows('the buttons', `(() => { const all = [...document.querySelectorAll('.pack-import:not([hidden]) .pack-choose button')].map((one) => one.getBoundingClientRect()); return all.length > 0 && all.every(({ left, right, height }) => left >= 0 && right <= innerWidth && height >= 38); })()`), await js(`[...document.querySelectorAll('.pack-import button')].map((one) => JSON.stringify(one.getBoundingClientRect())).join()`));
	await shot('web-phone-pack');
	await click('.pack-import .pack-head button');
	await go('session');
	check('a song that is not saved has a button for it', await js(`document.querySelector('.phone-save').offsetWidth > 30`));
	await shot('web-phone-clips');

	const slot = `document.querySelector('.slot.filled')`;
	await touch('touchStart', await middle(slot));
	await touch('touchEnd');
	check('a tap on a clip starts the song with it', (await shows('Play lit', `!!document.querySelector('.strip .play.on')`)) && (await shows('the clip', `!!document.querySelector('.slot.launched')`, 20_000)));
	check('it is heard', await tab.heard());
	await touch('touchStart', await middle(slot));
	check('a long press opens the menu of the clip', await shows('the menu', `!!document.querySelector('.menu .menu-item')`));
	await touch('touchEnd');
	check('the end of the press does not launch', await js(`!!document.querySelector('.menu')`));
	check('nor does it open the clip', await js(`!document.querySelector('.clip-window:not([hidden])')`));
	await click(`([...document.querySelectorAll('.menu-item')].find((one) => one.textContent === 'Devices'))`);
	check('its Devices fill the page', (await shows('the devices', `document.querySelectorAll('.view-devices .panel.rack').length === 1`)) && (await only('panel')) && (await lit()) === 'devices', await parts());

	const choose = (part) => row('.phone-path .place-parts', part);
	await choose('growl');
	check('the place line says whose they are', await shows('the part', `document.querySelector('.phone-path .place-step.here').textContent === 'growl'`));
	const knob = `document.querySelector('.view-devices .knob-cell:not(.disabled)')`;
	await shows('a knob', `!!${knob}`);
	await js(`${knob}.scrollIntoView({ block: 'center', inline: 'center' })`);
	const value = () => js(`Number(${knob}.getAttribute('aria-valuenow'))`);
	const before = await value();
	await slide(await middle(knob), [0, -60]);
	check('a finger turns a knob', (await value()) > before, [before, await value()]);
	await shot('web-phone-devices');
	await choose('All parts');
	check('every part shows its devices', await shows('all', `document.querySelectorAll('.view-devices .panel.rack').length > 5`));
	check('and the line says so', await shows('all', `document.querySelector('.phone-path .place-step.here').textContent === 'All parts'`));
	await choose('growl');
	check('and one again', await shows('one', `document.querySelectorAll('.view-devices .panel.rack').length === 1`));
	await testShared({ js, click, shot }, { shows, check, choose });
	await testShareDevices({ js, click, shot }, { shows, check });

	await go('mixer');
	check('the Faders fill the page with every part', (await shows('the faders', `document.querySelectorAll('.view-mixer .strip').length > 5`)) && (await only('panel')), await parts());
	await shot('web-phone-faders');
	await go('arrangement');
	check('the timeline is one tap away', (await shows('the timeline', `document.querySelector('.timeline')?.offsetWidth > 100`)) && (await only('songs')) && (await shows('its button', `document.querySelector('.phone-view.active')?.dataset.view === 'arrangement'`)));
	check('Undo and the menu stay in the strip while a clip is launched', await js(`['.undo', '.strip-more'].every((one) => { const button = document.querySelector('.strip-row ' + one); return !!button && button.getBoundingClientRect().right <= document.querySelector('.strip-row').getBoundingClientRect().right + 1; })`));
	await shot('web-phone-arrangement');
	await go('code');
	check('so is the code', (await shows('the code', `document.querySelector('.view-webview .cm-content').offsetWidth > 100`)) && (await shows('its button', `document.querySelector('.phone-view.active')?.dataset.view === 'code'`)));
	check('it starts near the left edge', (await js(`document.querySelector('.view-webview .cm-content').getBoundingClientRect().left`)) < 60);
	// CodeMirror keeps a hidden button for the width, and draws only the lines in sight: the parts are further down.
	await js(`__strdltnTest.scrollTo('// @color', 100)`);
	const mute = `[...document.querySelectorAll('.strdltn-act-m')].find((one) => one.checkVisibility({ visibilityProperty: true }))`;
	await shows('a part', `!!${mute}`);
	await shows('the scroll to end', `new Promise((done) => setTimeout(() => done(true), 300))`);
	check('the buttons of a part lie over its line number', await js(`(() => { const number = document.querySelector('.cm-lineNumbers').getBoundingClientRect(); const { left, right } = ${mute}.getBoundingClientRect(); return left < number.right && right > number.left; })()`));
	await touch('touchStart', await middle(mute));
	await touch('touchEnd');
	check('and mute it with a finger', await shows('the mute', `!!document.querySelector('.strdltn-act-m.on')`));
	await touch('touchStart', await middle(`document.querySelector('.strdltn-act-m.on')`));
	await touch('touchEnd');
	await shows('the part again', `!document.querySelector('.strdltn-act-m.on')`);
	const color = () => js(`/@color (.+)/.exec(__strdltnTest.text())[1]`);
	const tap = async (element) => {
		await touch('touchStart', await middle(element));
		await touch('touchEnd');
	};
	check('a color shows as a square, without its hex code', await js(`/^#/.test(/@color (.+)/.exec(__strdltnTest.text())[1]) && ![...document.querySelectorAll('.cm-line')].some((line) => /@color #/.test(line.textContent))`));
	await tap(`document.querySelector('.color-square')`);
	check('a tap on it opens the colors', await shows('the colors', `!!document.querySelector('.color-field')`));
	await tap(`document.querySelector('.color-field')`);
	const shade = await color();
	check('a shade goes into the song as a hex code', /^#[0-9a-f]{6}$/.test(shade) && (await js(`!!document.querySelector('.color-field')`)), shade);
	await tap(`document.querySelector('.color-swatch')`);
	check('a swatch goes in by its name and closes', (await shows('closed', `!document.querySelector('.color-field')`)) && (await color()) === 'coral');
	check('the line numbers go with the code', await js(`getComputedStyle(document.querySelector('.view-webview .cm-gutters')).position !== 'sticky'`));
	await click('.strip .stop');
	check('Stop stops the song', await shows('stopped', `!document.querySelector('.strip .play.on')`));

	await go('browser');
	check('the Browser fills the page and fits', (await only('side')) && (await shows('the library', `/Sounds\\s*\\d+/.test(document.querySelector('.view-browser').innerText)`, 30_000)) && (await js(`document.querySelector('.view-browser').scrollWidth <= innerWidth`)), await parts());
	await shot('web-phone-browser');
	await row('.phone-more', 'All files');
	// The Browser fills the same place, so the wait is for the head of the files.
	check('the files fill the page', await until('the files', async () => (await js(`document.querySelector('.panel-head [title="New file"]')?.offsetWidth > 0`)) && (await only('side'))).then(() => true, () => false), await parts());
	await click('.panel-head [title="New file"]');
	await until('the question', () => js(`!!document.querySelector('dialog .field')`));
	await js(`document.querySelector('dialog .field').select()`);
	await tab.type('mine.strudel');
	await press('Enter', 'Enter', 0, '\r');
	check('a new file shows, as code: it has no clips', (await shows('its name', `document.querySelector('.place-file').textContent.includes('mine')`)) && (await only('songs')) && (await shows('code', `document.querySelector('.phone-view.active')?.dataset.view === 'code'`)));
	await testPads(tab, { touch, middle, shows, go, check });
	await testPiano(tab, { touch, middle, shows, go, check, newTrack: () => row('.place-file', 'New track') });
	await testPhoneTakes(tab, { touch, middle, shows, go, check });
	await row('.place-file', 'On My Way');
	check('the line says how many songs are open', await js(`Number(document.querySelector('.phone-path .place-file').dataset.open) > 2`));
	check('the list of open files goes back to the demo', await shows('the demo', `document.querySelector('.place-file').textContent.includes('On My Way')`));

	await testPhonePlace(tab, { shows, go, check });

	await size(760, 360);
	check('held sideways the song still has the page', (await until('the song', () => only('songs').then((yes) => yes || js(`document.querySelector('.pane[data-view="song"]').offsetWidth >= innerWidth - 92`))).then(() => true, () => false)) && (await fits()), await parts());
	check('sideways the strip keeps Play, Stop and its menu', await js(`['.play', '.stop', '.strip-more'].every((one) => document.querySelector('.strip-row ' + one)?.offsetWidth >= 38)`));
	await shot('web-phone-sideways');
	await size(1400, 900);
	check('a large window has all parts again', await shows('all', `document.querySelector('.pane[data-view="browser"]').offsetWidth > 200 && document.querySelector('.pane[data-view="strdltn.devices"]').offsetHeight > 80 && document.querySelector('.pane[data-view="song"]').offsetWidth > 300`), await parts());
	// A tablet: the views are beside each other, and a finger moves the line between them.
	const line = `[...document.querySelectorAll('.dock-line[data-dir="column"]')].find((one) => !one.hidden)`;
	const tall = () => js(`document.querySelector('.pane[data-view="strdltn.devices"]').offsetHeight`);
	const low = await tall();
	// The window has just grown: the views take their places over some frames.
	let last = '';
	await until('the line to stand still', async () => {
		const now = (await middle(line)).join();
		const still = now === last;
		last = now;
		return still;
	});
	const [lineX, lineY] = await middle(line);
	await slide([lineX, lineY - 8], [0, -100]);
	check('a finger beside the line makes the Devices taller', await until('the height', async () => (await tall()) > low + 60).then(() => true, () => false), [low, await tall()]);
	check('no error in the page', !tab.problems.length, tab.problems.slice(0, 3));
}

/** A function that no part calls yet: written from the list, added to a part, and its knobs there. Leaves the song as it was. */
async function testShared({ js, click, shot }, { shows, check, choose }) {
	const card = `document.querySelector('.view-devices .shared-card[data-function="trancegate"]')`;
	await choose('Shared');
	check('the functions of the song are one more choice', await shows('the shared devices', `document.querySelector('.view-devices .shared .rack-add')?.offsetWidth > 0 && document.querySelectorAll('.view-devices .panel.rack').length === 1`));
	await click('.view-devices .shared .rack-add');
	await click(`([...document.querySelectorAll('.menu-item')].find((one) => one.textContent.startsWith('trancegate')))`);
	check('a ready-made one is there, in no part', await shows('the card', `${card}?.classList.contains('unused')`));
	check('its button has room for its words', await js(`(() => { const button = ${card}.querySelector('.shared-use'); return button.offsetWidth > 100 && button.scrollWidth <= button.clientWidth; })()`));
	await shot('web-phone-shared');
	await click(`(${card}.querySelector('.shared-use'))`);
	await shows('the parts', `[...document.querySelectorAll('dialog .pick-row')].some((one) => one.textContent.includes('growl'))`);
	await click(`([...document.querySelectorAll('dialog .pick-row')].find((one) => one.textContent.includes('growl')))`);
	check('a part takes it', await shows('its user', `${card}?.querySelector('.shared-users').textContent === 'In growl'`));
	await choose('growl');
	const knobs = `[...document.querySelectorAll('.view-devices [data-card]')].find((one) => one.querySelector('.card-head .title')?.textContent.startsWith('trancegate'))?.querySelectorAll('.rack-knob')`;
	check('and has its knobs, each with its name', await shows('the knobs', `${knobs}?.length === 3 && ${knobs}[0].textContent.includes('density')`), await js(`${knobs}?.length`));
	await js(`${knobs}?.[0]?.scrollIntoView({ block: 'center', inline: 'center' })`);
	await shot('web-phone-shared-knobs');
	await click('.strip-row .undo');
	await click('.strip-row .undo');
	check('two undos take both back', await shows('no card', `!(${knobs})`));
}
