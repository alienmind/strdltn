// The walkthrough's scenes (video/walkthrough.json), as driver.cjs plays them. Each scene's steps are groups
// spread over the length of its voice: group i starts at i/n of the scene (`pace`), or later when the one before
// took longer. The walkthrough is one take (capture.mjs, ONE_TAKE): the song plays on from scene to scene and is
// never sought back between them, so a jump in the music is only one the viewer sees (a click on the song's bar).
// Two songs take turns (the maintainer, 2026-11-29): demo.strudel and the acid techno example. A scene with a
// `song` brings that song to the front on camera before it starts (driver.cjs, switchSong), from bar `bar`.
const fs = require('fs');
const path = require('path');
const { thumb } = require('./scenes-promo.cjs');

const RIGHT_PARK = { x: 1840, y: 170 };
const DEMO = 'demo.strudel';
const TECHNO = 'examples/02-acid-techno.strudel';
// The demo's DROP, in bars (driver.cjs, SECTIONS).
const DROP = 50;
// Bar 12.1 on the song's counter (bar 11 from 0): the singer's "silence" (samples/sos-vocals/00-silence.mp3).
const SILENCE = 11;
const panelTab = (name) => ({ in: 'workbench', css: '.part.panel .action-item', text: `strdltn::${name}` });
const strip = (i, inner = '') => ({ css: `section.strip[data-chain="${i}"]${inner ? ` ${inner}` : ''}` });
const tool = (text) => ({ css: '.toolbar .tool', text });

async function libraryHome({ api }) {
	await api.browserShow({ category: 'all', query: '', chips: [], color: undefined, place: undefined, scope: undefined, group: undefined });
	await api.browserStage({ controls: true, library: true, contents: false, reference: false });
}

/** The groups of a scene, each started at its share of the scene. */
async function steps(ctx, groups) {
	for (let i = 0; i < groups.length; i++) {
		await ctx.at((ctx.S * i) / groups.length);
		try {
			await groups[i]();
		} catch (error) {
			ctx.say(`step ${i}: ${error?.message ?? error}`);
		}
	}
}

exports.setup = async (ctx) => {
	await libraryHome(ctx);
	// OBERVAVE plays only in the FINAL DROP: warmed here, before the take, so its Devices copy is there in 03.
	await ctx.seek(ctx.SECTIONS['FINAL DROP']);
	await ctx.until(() => (ctx.api.devices()?.devices?.length ?? 0) > 0, 20000);
	await ctx.seek(ctx.SECTIONS.DROP);
	await ctx.scroll('$kick:', 300);
	await ctx.park(RIGHT_PARK.x, RIGHT_PARK.y);
	await ctx.sleep(1500);
};

exports.list = [
	{
		id: '01-intro',
		run: async (ctx) => {
			await steps(ctx, [
				() => ctx.full(),
				async () => ctx.zoom({ box: await ctx.codeBox('$kick:', 1000, 440) }, 0),
				() => ctx.zoom({ region: 'panel' }, 0),
				() => ctx.full(),
			]);
		},
	},
	{
		id: '02-mixer',
		before: async (ctx) => {
			await ctx.api.mixerShow([]);
			await ctx.scroll('const KICK_VOL', 300);
			await ctx.park(1500, 600);
		},
		run: async (ctx) => {
			const { api, chain, sliderOf, find, hover, click, drag, zoom, full, sleep, key, codeBox, say, text } = ctx;
			const hh = chain('hh');
			const bass = chain('bass');
			const kick = chain('kick');
			const acid = chain('acid');
			const pad = chain('pad');
			await steps(ctx, [
				// The strips: Master, then across.
				async () => {
					await zoom({ region: 'panel' }, 0);
					await hover({ css: 'section.strip', text: 'Master' });
					await sleep(600);
					for (const name of ['vocals', 'kick', 'hh', 'bass', 'pad', 'fm']) {
						await hover(strip(chain(name), 'header .name'), { rest: false });
						await sleep(250);
					}
				},
				// A fader: hh down a little; the number in the code follows. Ctrl+Z.
				async () => {
					const before = api.mixer().model?.sliders[sliderOf('HH_VOL')]?.value;
					await drag(await thumb(find, hh, before), null, { steps: [{ x: 0, y: -14 }, { x: 0, y: 8 }] });
					await sleep(900);
					await zoom({ box: await codeBox('const HH_VOL', 900, 300) }, 0);
					await sleep(2500);
					say(`02 fader: HH_VOL ${before} -> ${api.mixer().model?.sliders[sliderOf('HH_VOL')]?.value}`);
				},
				async () => {
					await ctx.restore(ctx.original);
					await zoom({ region: 'panel' }, 0);
					await click(strip(hh, '.badge.m'));
					await sleep(700);
					await click(strip(bass, '.badge.s'));
					await sleep(500);
					await ctx.scroll('$hh:', 800);
					await zoom({ box: await codeBox('$hh:', 1000, 700) }, 0);
					await sleep(2500);
					await ctx.restore(ctx.original);
				},
				// The meters and the numbers on Master.
				async () => {
					await zoom({ region: 'panel' }, 0);
					await hover({ css: 'section.strip', text: 'Master', inner: true });
					await hover({ css: '.peak, .meter-peak, [data-meter]', nth: 0 });
					await sleep(800);
					await hover(strip(kick, '.meter-well'));
				},
				// A color: the pad's color bar, another color; // @color in the code. Undone.
				async () => {
					await click(strip(pad, '.color-bar'));
					await sleep(600);
					await click({ css: '.color-popover .color-swatch', nth: 9 });
					await sleep(800);
					await ctx.scroll('$pad:', 800);
					await zoom({ box: await codeBox('$pad:', 1000, 360) }, 0);
					await sleep(2000);
					await ctx.restore(ctx.original);
					await zoom({ region: 'panel' }, 0);
				},
				// The cables: a new one from the kick's jack onto the acid strip, then pulled off onto nothing.
				async () => {
					await hover(strip(kick, '.jack'));
					await sleep(500);
					await drag(strip(kick, '.jack'), strip(acid, 'header'), { modifiers: ['alt'] });
					await sleep(800);
					say(`02 cable: ${(text().match(/\.duck\("[^"]*"\)/) ?? [''])[0]}`);
					await zoom({ box: await codeBox('$kick:', 1000, 360) }, 0);
					await sleep(1800);
					await zoom({ region: 'panel' }, 0);
					await drag(strip(acid, '.jack'), { x: 1700, y: 960 });
					await sleep(500);
					await ctx.restore(ctx.original);
				},
				// Expand all: every strip open; the bass's sliders. Collapse all.
				async () => {
					await click(tool('Expand all'));
					await sleep(800);
					await hover(strip(bass, '.fader:not(.metered)'));
					await sleep(1200);
					await hover(strip(bass, '.fader:not(.metered)', 1));
					await sleep(1000);
					await click(tool('Collapse all'));
				},
				// The Faders view in its own window, then docked again.
				async () => {
					await full();
					await click({ in: 'workbench', css: '.part.panel .title-actions .action-item a', title: 'Float' });
					await sleep(2500);
					await api.mixerPlace('dock');
					await sleep(1200);
					await ctx.cmd('strdltn.mixer.focus');
				},
			]);
		},
		after: async (ctx) => {
			await ctx.api.mixerPlace('dock').catch(() => undefined);
			await ctx.api.mixerShow([]);
		},
	},
	{
		id: '03-synths',
		before: async (ctx) => {
			// The FM-1 list first; OBERVAVE was warmed in setup.
			await ctx.api.browserShow({ category: 'fm1', query: '', chips: [], group: undefined });
			await ctx.sleep(600);
		},
		run: async (ctx) => {
			const { api, hover, click, drag, zoom, full, sleep, key, type, wheel, seek, SECTIONS, say, cmd, codeBox, text } = ctx;
			const knob = (nth) => ({ css: '.knob-cell:not([hidden]) .knob-dial', nth });
			await steps(ctx, [
				async () => {
					await zoom({ region: 'sidebar' }, 0);
					await hover({ css: '.badge.runtime-vibe' });
					await sleep(700);
					await hover({ css: '.badge.runtime-fwsc' });
					await sleep(700);
					await hover({ css: '.badge.runtime-hardware' });
				},
				async () => {
					await wheel({ css: '.results' }, 900, 9);
					await sleep(500);
					await wheel({ css: '.results' }, -900, 6);
					const pick = { css: '.row.tall', has: 'Available' };
					await click(pick, { double: true });
					await sleep(1500);
					say(`03 installs: ${JSON.stringify(api.firmware().installs)}`);
				},
				async () => {
					await hover({ css: '.repos-btn' });
					await sleep(1200);
					await hover({ css: '.batch-install' });
				},
				async () => {
					await click({ css: '.gallery-open' });
					await full();
					await sleep(2500);
					await wheel({ in: 'workbench', css: '.part.editor' }, 600, 6);
					await sleep(1500);
					await cmd('workbench.action.closeActiveEditor');
					await sleep(500);
					await cmd('workbench.action.focusActiveEditorGroup');
				},
				async () => {
					await libraryHome(api ? ctx : ctx);
					await hover({ css: '.arrange-seg', title: '^FINAL DROP' });
					await seek(SECTIONS['FINAL DROP']);
					await click({ css: '.arrange-seg', title: '^FINAL DROP' });
					await sleep(600);
					await click(panelTab('Devices'));
					await zoom({ region: 'panel' }, 0);
				},
				// Fold the panel: the screen goes, the knobs stay. Then open it again.
				async () => {
					await click({ css: '.panel header .fold', nth: 0 });
					await sleep(1800);
					await click({ css: '.panel header .fold', nth: 0 });
				},
				async () => {
					await hover({ css: '.bezel canvas' });
					await sleep(500);
					await click({ css: '.key', text: 'F3' });
					await sleep(700);
					await click({ css: '.key', text: 'F4' });
				},
				async () => {
					await drag(knob(1), null, { by: { x: 0, y: -60 } });
					await sleep(500);
					await drag(knob(2), null, { by: { x: 0, y: -40 }, modifiers: ['shift'] });
					await sleep(500);
					await click(knob(1), { double: true });
				},
				async () => {
					await click({ css: '.params-search input' });
					await type('cut');
					await sleep(1200);
					await click({ css: '.params-clear' });
					await click({ css: '.pg-pill', text: 'FLT' });
					await sleep(1200);
					await click({ css: '.pg-pill', text: 'ALL' });
				},
				async () => {
					await click(knob(0), { right: true });
					await sleep(500);
					await hover({ css: '.knob-menu-item', has: 'Copy' });
					await sleep(900);
					await key('Escape');
				},
				async () => {
					await ctx.scroll('$fm:', 800);
					await zoom({ box: await codeBox('$fm:', 1000, 300) }, 0);
					// The line's box spans the editor: a click right of the text puts the cursor at its end.
					await click({ css: '.cm-line', has: '.orbit(7)._scope()', ibeam: true });
					await key('End');
					await type('.lpf(800).room(.5)');
					await sleep(300);
					await key('Enter', ['ctrl']);
					await sleep(3500);
					say(`03 fm line: ${text().includes('.lpf(800).room(.5)')}`);
					await ctx.restore(ctx.original);
				},
			]);
		},
		after: async (ctx) => {
			await ctx.cmd('strdltn.mixer.focus');
			await libraryHome(ctx);
		},
	},
	{
		id: '04-browser',
		song: TECHNO,
		bar: 0,
		before: async (ctx) => {
			await libraryHome(ctx);
			await ctx.scroll('// rolling hats', 300);
		},
		run: async (ctx) => {
			const { api, hover, click, drag, zoom, full, sleep, key, type, uri, text, codeBox, say } = ctx;
			// The blank line above the rolling hats of the techno example: where a drop puts its new line.
			const blank = '\n// rolling hats';
			const dropInto = async (id, trim) => {
				await api.browserMessage({ type: 'dragItem', id, trim });
				return async (from) => {
					await drag(from, { code: blank }, { real: false });
					await api.browserMessage({ type: 'dragEnd', outside: true });
					await api.editorMessage(uri, { type: 'pointerEnter', offset: text().indexOf(blank) });
				};
			};
			await steps(ctx, [
				async () => {
					await zoom({ box: { x: 48, y: 60, w: 300, h: 140 } }, 20);
					for (const title of ['^Play', '^Stop', '^Record: ', '^Render']) {
						await hover({ css: 'button', title });
						await sleep(350);
					}
					await hover({ css: '.beat-hud' });
				},
				async () => {
					for (let i = 0; i < 4; i++) {
						await click({ css: '.tap-btn' });
						await sleep(330);
					}
					await sleep(1200);
					await api.mixerTempo(133);
				},
				async () => {
					await hover({ css: '.lim-btn' });
					await sleep(700);
				},
				async () => {
					await zoom({ region: 'sidebar' }, 0);
					await api.browserShow({ category: 'drums', query: '', chips: [] }, ['RolandTR909']);
					await sleep(800);
					for (const name of ['bd', 'sd', 'hh']) {
						await click({ css: '.row', text: name });
						await sleep(700);
					}
				},
				async () => {
					await click({ css: '.search input' });
					await type('909 bd');
					await sleep(1000);
					await click({ css: '.nav-buttons button', nth: 0 });
					await sleep(900);
					await click({ css: '.nav-buttons button', nth: 1 });
				},
				async () => {
					await click({ css: 'button', title: '^Filter by tags' });
					await sleep(700);
					await click({ css: '.filter-pop .chip', text: 'Kick' });
					await sleep(500);
					await click({ css: '.filter-pop .chip', has: 'Roland' }, { modifiers: ['ctrl'] });
					await sleep(800);
					await key('Escape');
					await sleep(1000);
				},
				async () => {
					await api.browserShow({ category: 'all', query: '909 bd', chips: [] });
					await sleep(500);
					await click({ css: '.row', text: 'bd' });
					await sleep(500);
					await click({ css: '.details .collect button', nth: 3 });
					await sleep(700);
					await click({ css: '.colors-row > *', nth: 3 });
					await sleep(1500);
					await click({ css: '.colors-row > *', nth: 3 });
					await sleep(500);
					await api.browserMessage({ type: 'color', id: api.browserFind({ category: 'all', query: '909 bd', chips: [] })[0], color: 0 }).catch(() => undefined);
				},
				async () => {
					await api.browserShow({ category: 'samples', query: 'sos', chips: [] });
					await sleep(700);
					await click({ css: '.row', nth: 1 });
					await sleep(800);
					await zoom({ css: '.details canvas' }, 80);
					await drag({ css: '.details canvas' }, null, { by: { x: 60, y: 0 } });
					await sleep(400);
					await click({ css: '.details button', title: '^Play' });
				},
				async () => {
					const ids = api.browserFind({ category: 'samples', query: 'sos', chips: [] });
					const go = await dropInto(ids[1] ?? ids[0], '.begin(0.25).end(0.6)');
					await zoom({ box: await codeBox(blank, 1100, 420) }, 0);
					await go({ css: '.details canvas' });
					await sleep(2500);
					say(`04 trimmed: ${text().includes('.begin(0.25).end(0.6)')}`);
					await ctx.restore(ctx.original);
				},
				async () => {
					await api.browserShow({ category: 'drums', query: '', chips: [] }, ['RolandTR909']);
					await sleep(600);
					const id = api.browserFind({ category: 'all', query: '909 bd', chips: [] })[0];
					const go = await dropInto(id);
					await go({ css: '.row', text: 'bd' });
					await sleep(2500);
					await ctx.restore(ctx.original);
				},
				async () => {
					await api.browserShow({ category: 'sounds', query: 'sawtooth', chips: [] });
					await sleep(600);
					await zoom({ region: 'panel' }, 0);
					await api.browserMessage({ type: 'dragItem', id: 'sound:sawtooth' });
					await drag({ css: '.row', text: 'sawtooth' }, strip(ctx.chain('acid'), 'header'), { real: false });
					await api.browserMessage({ type: 'dragEnd', outside: true });
					api.mixerMessage({ type: 'pointerEnter', onStrips: true });
					await sleep(2500);
					await ctx.restore(ctx.original);
				},
			]);
		},
		after: async (ctx) => {
			await ctx.api.mixerTempo(133).catch(() => undefined);
			await libraryHome(ctx);
		},
	},
	{
		id: '05-editor',
		song: TECHNO,
		before: async (ctx) => {
			await ctx.scroll('$snare:', 300);
			await ctx.park(1500, 500);
		},
		run: async (ctx) => {
			const { hover, click, drag, zoom, sleep, key, type, codeBox, say } = ctx;
			await steps(ctx, [
				async () => {
					await zoom({ box: await codeBox('$snare:', 1000, 420) }, 0);
					await hover({ css: '.strdltn-act-m', nth: 1 });
					await sleep(400);
					await click({ css: '.strdltn-act-m', nth: 1 });
					await sleep(2000);
					await click({ css: '.strdltn-act-m', nth: 1 });
				},
				async () => {
					await ctx.scroll('const KICK =', 800);
					await zoom({ box: await codeBox('const KICK =', 900, 360) }, 0);
					await drag({ css: '.cm-slider input', nth: 4 }, null, { steps: [{ x: 18, y: 0 }, { x: -10, y: 0 }] });
					await sleep(1500);
					await ctx.restore(ctx.original);
				},
				async () => {
					await ctx.scroll('$clap:', 800);
					await zoom({ box: await codeBox('$clap:', 1100, 420) }, 0);
					await click({ css: '.cm-line', has: '.room(.2).gain(DRUMS)', ibeam: true });
					await key('End');
					await type(')');
					await sleep(400);
					await key('Enter', ['ctrl']);
					await sleep(1500);
					await zoom({ css: '#error-toast' }, 120);
				},
				async () => {
					await click({ css: '#error-toast .err-jump' });
					await sleep(800);
					await key('Z', ['ctrl']);
					await sleep(400);
					await key('Enter', ['ctrl']);
					await sleep(1000);
					say(`05 error toast gone: ${!(await ctx.find({ css: '#error-toast.visible' }))}`);
					await ctx.restore(ctx.original);
				},
			]);
		},
	},
	{
		id: '06-midi',
		song: DEMO,
		bar: DROP,
		before: async (ctx) => {
			await ctx.api.mixerShow([]);
			await ctx.scroll('const KICK_VOL', 300);
		},
		run: async (ctx) => {
			const { api, chain, click, hover, zoom, sleep, cc, codeBox, text, say } = ctx;
			const knob = strip(chain('bass'), 'button.knob');
			await steps(ctx, [
				async () => {
					await zoom(knob, 200);
					await click(knob);
				},
				async () => {
					await cc(74, 40);
					await sleep(120);
					await cc(74, 40);
					await sleep(800);
					say(`06 .knob(74): ${text().includes('.knob(74)')}`);
					await zoom({ box: await codeBox('const BASS_VOL', 900, 360) }, 0);
				},
				async () => {
					await zoom(knob, 260);
					for (let v = 40; v <= 100; v += 2) {
						await cc(74, v);
						await sleep(45);
					}
					for (let v = 100; v >= 46; v -= 2) {
						await cc(74, v);
						await sleep(45);
					}
				},
				async () => {
					await zoom({ region: 'panel' }, 0);
					await click(tool('MIDI Mappings'));
					await sleep(2500);
					await click({ css: '.modal .close' });
				},
				async () => {
					await zoom({ region: 'sidebar' }, 0);
					await click({ css: '.nav-row', text: 'MIDI' });
					await sleep(800);
					await hover({ css: '.row', nth: 0 });
					await sleep(1500);
					await ctx.restore(ctx.original);
				},
			]);
		},
		after: libraryHome,
	},
	{
		id: '07-visuals',
		before: async (ctx) => {
			await ctx.park(RIGHT_PARK.x, RIGHT_PARK.y);
		},
		run: async (ctx) => {
			const { cmd, sleep, zoom, full, click, rpc, say } = ctx;
			await steps(ctx, [
				async () => {
					// Two seconds of the song before the switch: the engine of the Strudel editor goes with it, so the
					// scene's sound is cut here and taken again from the engine that plays next.
					await full();
					await sleep(2000);
					say(`07 sound: ${JSON.stringify(await rpc('audioCut'))}`);
					await cmd('strdltn.toggleMode');
					await sleep(1200);
					void cmd('strdltn.play');
					// Play brings the Faders view to the front: wait for that, then the Visuals tab, where the stage plays.
					await sleep(1800);
					await click(panelTab('Visuals'));
					// The stage starts a few seconds after Play and brings the Faders view forward again: Visuals back in front.
					void (async () => {
						for (let i = 0; i < 12; i++) {
							await sleep(400);
							await cmd('strdltn.visuals.focus');
						}
					})();
					say(`07 native sound: ${JSON.stringify(await rpc('audioResume'))}`);
					await zoom({ region: 'panel' }, 0);
				},
				async () => {
					await sleep(4000);
				},
				async () => {
					await full();
					say(`07 sound: ${JSON.stringify(await rpc('audioCut'))}`);
					await cmd('strdltn.toggleMode');
					await sleep(2000);
					await ctx.play();
					// A new start plays from bar 0, the COUNTDOWN: that was the quiet, half-time sound in the takes of
					// 2026-11-29. Back to the DROP at once.
					await ctx.seek(DROP);
					await click(panelTab('Faders'));
					say(`07 back: ${JSON.stringify(await rpc('audioResume'))}`);
					await sleep(3000);
				},
			]);
		},
		after: async (ctx) => {
			const { api, uri, open, play } = ctx;
			if (!api.sessions().some((s) => s.uri === uri.toString() && s.mode === 'editor')) {
				await open();
				await play();
				await ctx.seek(DROP);
			}
		},
	},
	{
		id: '08-recording',
		song: TECHNO,
		bar: 0,
		before: async (ctx) => {
			await ctx.toasts(true);
		},
		run: async (ctx) => {
			const { click, hover, zoom, sleep, find, until, rpc, ws, api, say, song } = ctx;
			// Record saves its takes next to the song: <name>.rec-<time>.wav.
			const dir = path.join(ws, path.dirname(song));
			const stem = path.basename(song, '.strudel');
			const record = { css: 'button', title: '^Record: ' };
			const toast = { in: 'workbench', css: '.notifications-toasts .notification-toast' };
			let mark;
			await steps(ctx, [
				async () => {
					await zoom(record, 220);
					// The song's Record and the scene's sound share the engine's recorder: the scene's part ends here and
					// the take itself is laid in its place.
					await rpc('audioCut');
					mark = await rpc('audioMark');
					await click(record);
					await sleep(4500);
					await click(record);
					await rpc('audioResume');
				},
				async () => {
					await until(async () => !!(await find(toast)), 6000);
					const takes = fs.readdirSync(dir).filter((f) => f.startsWith(`${stem}.rec-`) && f.endsWith('.wav')).sort();
					if (takes.length) say(`08 take: ${JSON.stringify(await rpc('audioAdd', { path: path.join(dir, takes[takes.length - 1]), offset: mark.t + 0.15 }))}`);
					await zoom(toast, 60);
					await hover(toast);
					await sleep(1500);
					await click({ in: 'workbench', css: '.notifications-toasts .codicon-notifications-clear' });
				},
				async () => {
					await zoom({ box: { x: 48, y: 60, w: 300, h: 140 } }, 20);
					await hover({ css: 'button', title: '^Render' });
				},
				async () => {
					await zoom({ region: 'sidebar' }, 0);
					await click({ css: '.nav-row', text: 'Render' });
					await sleep(800);
					await hover({ css: '.row', nth: 0 });
					void api;
				},
			]);
		},
		after: async (ctx) => {
			await ctx.toasts(false);
			await ctx.cmd('notifications.clearAll');
			await libraryHome(ctx);
		},
	},
	{
		id: '09-help',
		song: TECHNO,
		before: async (ctx) => {
			await ctx.api.browserStage({ controls: true, library: false, contents: true, reference: true });
		},
		run: async (ctx) => {
			const { hover, click, zoom, sleep, type, cmd, full } = ctx;
			await steps(ctx, [
				async () => {
					await zoom({ region: 'sidebar' }, 0);
					await click({ css: '.search input' });
					await type('lpf');
					await sleep(1000);
					await click({ css: '.row', text: 'lpf' });
					await sleep(800);
					await hover({ css: '.details button', title: 'example' });
				},
				async () => {
					await hover({ css: '.manual-link' });
				},
				async () => {
					await click({ in: 'workbench', css: '.part.sidebar .title-actions .action-item a', title: 'Welcome' });
					await full();
					await sleep(2500);
					await cmd('workbench.action.closeActiveEditor');
				},
			]);
		},
		after: libraryHome,
	},
	{
		id: '10-end',
		song: DEMO,
		bar: DROP,
		// Five seconds more than the voice: the stop comes about 4 s before the end, so the echo rings under the end card.
		extra: 5,
		before: async ({ cmd, vscode, ws, sleep }) => {
			await cmd('workbench.view.explorer');
			await cmd('revealInExplorer', vscode.Uri.file(path.join(ws, 'lib')));
			await cmd('workbench.files.action.collapseExplorerFolders').then(undefined, () => undefined);
			await sleep(800);
		},
		run: async (ctx) => {
			const { hover, zoom, full, sleep, ws, api, seek, SECTIONS, cmd, click } = ctx;
			const extra = path.join(ws, 'samples', 'zz-new-take.wav');
			await steps(ctx, [
				async () => {
					await zoom({ box: { x: 40, y: 30, w: 700, h: 420 } }, 0);
					await hover({ in: 'workbench', css: '.explorer-folders-view .monaco-list-row', has: 'demo.strudel' });
					await sleep(500);
					await hover({ in: 'workbench', css: '.explorer-folders-view .monaco-list-row', text: 'samples' });
					await sleep(500);
					await hover({ in: 'workbench', css: '.explorer-folders-view .monaco-list-row', text: 'lib' });
				},
				async () => {
					const wav = fs.readdirSync(path.join(ws, 'samples'), { recursive: true }).find((f) => String(f).endsWith('.wav'));
					await cmd('workbench.view.extension.strdltn');
					await api.browserShow({ category: 'samples', query: 'zz-new', chips: [] });
					if (wav) fs.copyFileSync(path.join(ws, 'samples', String(wav)), extra);
					await zoom({ region: 'sidebar' }, 0);
					await sleep(2500);
					await hover({ css: '.row', nth: 0 });
				},
				// The end (the maintainer, 2026-11-29): bar 12.1 of the demo, where the singer says "silence"; one bar
				// later the song stops and its echo rings out under the end card.
				async () => {
					fs.rmSync(extra, { force: true });
					await libraryHome(ctx);
					await full();
					await ctx.park(RIGHT_PARK.x, RIGHT_PARK.y);
					await seek(SILENCE);
					await sleep(ctx.BAR * 1000);
					await cmd('strdltn.stop');
				},
			]);
		},
		after: async (ctx) => {
			fs.rmSync(path.join(ctx.ws, 'samples', 'zz-new-take.wav'), { force: true });
		},
	},
];
