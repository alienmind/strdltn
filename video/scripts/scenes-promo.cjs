// The promo's scenes (video/script.json), as driver.cjs plays them. `before` sets a scene up off camera, `run`
// is the scene (at(s) waits for second s of it, S is its length), `after` undoes what the steps did that the
// driver's text restore does not. The song plays from the DROP all along; the promo's music is the bed that
// capture.mjs records once, so the window's own sound is not used.

const RIGHT_PARK = { x: 1840, y: 170 };

/**
 * The thumb of a strip's gain fader, as a point: a press anywhere else on the track makes the fader jump there. The
 * fader is vertical, its value from the bottom (0) to the top (max 1).
 */
async function thumb(find, chain, value = 0.5) {
	const box = await find({ css: `section.strip[data-chain="${chain}"] input[type=range]` });
	if (!box) return null;
	return { x: box.x + box.w / 2, y: box.y + box.h * (1 - Number(value)) };
}
exports.thumb = thumb;

/** The Browser back on everything: no search, no category. */
async function libraryHome({ api }) {
	await api.browserShow({ category: 'all', query: '', chips: [], color: undefined, place: undefined, scope: undefined, group: undefined });
	await api.browserStage({ controls: true, library: true, contents: false, reference: false });
}

exports.setup = async (ctx) => {
	await libraryHome(ctx);
	await ctx.seek(ctx.SECTIONS.DROP);
	await ctx.sleep(1500);
};

exports.list = [
	{
		id: '01-hook',
		before: async (ctx) => {
			await ctx.seek(ctx.SECTIONS.DROP);
			await ctx.scroll('$kick:', 300);
			await ctx.park(RIGHT_PARK.x, RIGHT_PARK.y);
			await ctx.sleep(1500);
		},
		run: async ({ at, S, full, zoom, codeBox }) => {
			await full();
			await at(S * 0.45);
			await zoom({ box: await codeBox('$kick:', 1000, 420) }, 0);
		},
	},
	{
		id: '02-browser',
		before: async (ctx) => {
			await libraryHome(ctx);
			await ctx.scroll('// KICK - 4', 300);
		},
		run: async ({ api, at, S, click, type, drag, zoom, full, find, sleep, uri, text, codeBox, scroll }) => {
			await zoom({ box: { x: 48, y: 60, w: 300, h: 560 } }, 0);
			await click({ css: '.search input' });
			await type('bd 909');
			await sleep(700);
			// The TR-909 kick in the results: its row previews on a click.
			const ids = api.browserFind({ category: 'all', query: 'bd 909', chips: [] });
			const id = ids[0];
			const row = { css: '.row', text: 'bd', has: '909' };
			await click(row);
			await at(S * 0.45);
			const blank = '\n// KICK - 4';
			const offset = text().indexOf(blank);
			await zoom({ box: await codeBox(blank, 1100, 420) }, 0);
			await api.browserMessage({ type: 'dragItem', id });
			await drag(row, { code: blank }, { real: false });
			await api.browserMessage({ type: 'dragEnd', outside: true });
			await api.editorMessage(uri, { type: 'pointerEnter', offset });
			await sleep(300);
			// The editor can scroll away when the new line plays: back to it.
			await scroll('// KICK - 4', 400);
			await zoom({ box: await codeBox(blank, 1100, 420) }, 0);
			await at(S - 0.6);
			await full();
		},
		after: async (ctx) => {
			await libraryHome(ctx);
		},
	},
	{
		id: '03-mixer',
		before: async (ctx) => {
			await ctx.api.mixerShow([]);
			await ctx.scroll('const KICK_VOL', 300);
			await ctx.park(1500, 560);
		},
		run: async ({ at, S, chain, drag, hover, zoom, full, sleep, codeBox, api, sliderOf, find }) => {
			const bass = chain('bass');
			await zoom({ region: 'panel' }, 0);
			const before = api.mixer().model?.sliders[sliderOf('BASS_VOL')]?.value;
			await drag(await thumb(find, bass, before), null, { steps: [{ x: 0, y: -22 }, { x: 1, y: 10 }] });
			await sleep(300);
			const after = api.mixer().model?.sliders[sliderOf('BASS_VOL')]?.value;
			// A real drag on the range input; when it did not take, the fader is moved as a drag would.
			if (before === after) api.mixerSlider(sliderOf('BASS_VOL'), '0.3');
			await zoom({ box: await codeBox('const BASS_VOL', 900, 360) }, 0);
			await at(S * 0.62);
			await full();
			await zoom({ region: 'panel' }, 0);
			await hover({ css: `section.strip[data-chain="${chain('kick')}"] .jack` });
		},
	},
	{
		id: '04-knobs',
		before: async (ctx) => {
			await ctx.api.mixerShow([]);
			await ctx.scroll('const KICK_VOL', 300);
		},
		run: async ({ at, S, chain, click, zoom, sleep, cc, codeBox, text, say }) => {
			const knob = { css: `section.strip[data-chain="${chain('bass')}"] button.knob` };
			await zoom(knob, 160);
			await click(knob);
			await sleep(900);
			await cc(74, 40);
			await sleep(120);
			await cc(74, 40);
			await sleep(800);
			say(`04-knobs: .knob(74) in the code: ${text().includes('.knob(74)')}`);
			await zoom({ box: await codeBox('const BASS_VOL', 900, 360) }, 0);
			for (let v = 40; v <= 90; v += 2) {
				await cc(74, v);
				await sleep(40);
			}
			await at(S * 0.7);
			await zoom(knob, 200);
			for (let v = 90; v >= 46; v -= 2) {
				await cc(74, v);
				await sleep(40);
			}
		},
	},
	{
		id: '05-synths',
		before: async (ctx) => {
			// OBERVAVE plays only in the FINAL DROP, and its copy shows in the Devices view from its first note.
			await ctx.seek(ctx.SECTIONS['FINAL DROP']);
			const ready = await ctx.until(() => (ctx.api.devices()?.devices?.length ?? 0) > 0, 20000);
			ctx.say(`05-synths: devices ready ${ready}`);
			await ctx.api.browserShow({ category: 'fm1', query: '', chips: [], group: undefined });
			await ctx.sleep(1500);
		},
		run: async ({ at, S, api, click, hover, zoom, full, sleep, cmd, say, park }) => {
			await zoom({ box: { x: 48, y: 290, w: 300, h: 600 } }, 0);
			await hover({ css: '.row.tall', nth: 1 });
			// A double click on an Available synth installs it.
			await click({ css: '.row.tall .badge', text: 'Available' }, { double: true });
			await sleep(400);
			say(`05-synths: installs ${JSON.stringify(api.firmware().installs)}`);
			await click({ in: 'workbench', css: '.part.panel .action-item', text: 'strdltn::Devices' });
			await full();
			await sleep(300);
			await zoom({ region: 'panel' }, 0);
			await park(900, 900);
			await at(S * 0.7);
			await hover({ css: '.knob-cell .knob-dial', nth: 2 });
		},
		after: async (ctx) => {
			await ctx.seek(ctx.SECTIONS.DROP);
			await libraryHome(ctx);
		},
	},
	{
		id: '06-visuals',
		before: async (ctx) => {
			await ctx.park(RIGHT_PARK.x, RIGHT_PARK.y);
		},
		run: async ({ at, S, cmd, sleep, zoom, full, click }) => {
			await full();
			void cmd('strdltn.toggleMode');
			await sleep(1300);
			void cmd('strdltn.play');
			// Play brings the Faders view to the front: wait for that, then the Visuals tab, where the stage plays.
			await sleep(1800);
			await click({ in: 'workbench', css: '.part.panel .action-item', text: 'strdltn::Visuals' });
			// The stage starts a few seconds after Play and then brings the Faders view forward again: Visuals is put
			// back in front through that (a take on 2026-11-29 showed the Faders view all scene long).
			void (async () => {
				for (let i = 0; i < 12; i++) {
					await sleep(400);
					await cmd('strdltn.visuals.focus');
				}
			})();
			await zoom({ region: 'panel' }, 0);
			await at(S - 0.3);
		},
		after: async ({ cmd, sleep, open, play }) => {
			await cmd('strdltn.toggleMode');
			await sleep(2000);
			await open();
			await play();
		},
	},
	{
		id: '07-record',
		before: async (ctx) => {
			await ctx.toasts(true);
		},
		run: async ({ at, S, click, hover, zoom, until, find }) => {
			const record = { css: 'button', title: '^Record: ' };
			await zoom(record, 220);
			await click(record);
			await at(S * 0.35);
			await click(record);
			// The notification comes once the mp3 is made.
			const toast = { in: 'workbench', css: '.notifications-toasts .notification-toast' };
			await until(async () => !!(await find(toast)), 5000);
			await zoom(toast, 60);
			await hover(toast);
		},
		after: async (ctx) => {
			await ctx.toasts(false);
			await ctx.cmd('notifications.clearAll');
		},
	},
	{
		id: '08-files',
		before: async ({ cmd, vscode, ws, sleep }) => {
			const path = require('path');
			// The recording's notification of 07 stays otherwise.
			await cmd('notifications.clearAll').then(undefined, () => undefined);
			await cmd('workbench.view.explorer');
			await cmd('revealInExplorer', vscode.Uri.file(path.join(ws, 'samples')));
			await cmd('revealInExplorer', vscode.Uri.file(path.join(ws, 'lib')));
			await cmd('workbench.files.action.collapseExplorerFolders').then(undefined, () => undefined);
			await sleep(800);
		},
		run: async ({ at, S, hover, zoom, full, sleep }) => {
			await zoom({ box: { x: 40, y: 30, w: 700, h: 420 } }, 0);
			await hover({ in: 'workbench', css: '.explorer-folders-view .monaco-list-row', has: 'demo.strudel' });
			await sleep(500);
			await hover({ in: 'workbench', css: '.explorer-folders-view .monaco-list-row', text: 'samples' });
			await sleep(500);
			await hover({ in: 'workbench', css: '.explorer-folders-view .monaco-list-row', text: 'lib' });
			await at(S * 0.7);
			await full();
		},
		after: async ({ cmd }) => {
			await cmd('workbench.view.extension.strdltn');
		},
	},
];
