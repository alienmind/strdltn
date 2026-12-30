// The strip of controls on top of the song: it plays, and what does not fit in the row is in its menu.
export async function testStrip(tab, { shows, check }) {
	const { js, click, shot, send } = tab;
	const size = (width) => send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
	const inRow = (name) => js(`!!document.querySelector('.strip-row ${name}')?.offsetWidth`);
	const whole = () => js(`(() => { const row = document.querySelector('.strip-row'); return row.scrollWidth <= row.clientWidth; })()`);

	check('the view in sight is lit', await shows('Clips', `document.querySelector('.strip-view.on')?.dataset.view === 'session'`));
	await click('.strip .play');
	check('Play in the strip plays the song', await shows('playing', `!!document.querySelector('.strip .play.on')`));
	check('and the counter runs', await shows('the counter', `!!document.querySelector('.strip .beat-hud.active')`));
	await click('.strip .stop');
	check('Stop stops it', await shows('stopped', `!document.querySelector('.strip .play.on')`));

	await click('.strip-view[data-view="arrangement"]');
	await size(1400);
	check('a wide row has every group and the tools of the view', (await shows('the tools', `!!document.querySelector('.strip-row .arrangement-tools')?.offsetWidth`)) && (await inRow('.undo')) && (await inRow('.song-quantize')) && (await whole()));
	await size(800);
	check('a narrow one folds the tools and keeps Play and Stop', (await shows('the tools gone', `!document.querySelector('.strip-row .arrangement-tools')`)) && (await inRow('.play')) && (await inRow('.stop')) && (await inRow('.strip-more')) && (await whole()));
	await click('.strip-more');
	check('what folded is in the menu, with the rest', (await shows('the menu', `!!document.querySelector('.strip-menu .arrangement-tools')?.offsetWidth`)) && (await js(`['.song-length', '.scale-root', '.rec-input', '.map-btn', '.render'].every((one) => document.querySelector('.strip-menu ' + one)?.offsetWidth)`)));
	await shot('web-strip-menu');
	await js(`document.querySelector('.strip-more').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
	check('Escape closes it', await shows('closed', `!document.querySelector('.strip-menu')`));
	await send('Emulation.clearDeviceMetricsOverride');
}
