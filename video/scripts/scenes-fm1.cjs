// The FM-1 video's scenes (video/fm1.json), as driver.cjs plays them: one take (capture.mjs, ONE_TAKE) of
// examples/11-fm1-synths.strudel, which plays on from the first scene to the last. Each scene's steps are groups
// spread over the length of its voice, as in the walkthrough. SHRUB is shown through its WASM build from
// shrub.audio, installed and played on camera: it plays in VS Code with its own screen (measured 2026-11-29, -4 dB at
// velocity .9), so the video needs no footage of the hardware.
const RIGHT_PARK = { x: 1840, y: 170 };
const panelTab = (name) => ({ in: 'workbench', css: '.part.panel .action-item', text: `strdltn::${name}` });
const knob = (nth) => ({ css: '.knob-cell:not([hidden]) .knob-dial', nth });
const card = (id, inner = '') => ({ css: `article.card[data-id="firmware:${id}"]${inner ? ` ${inner}` : ''}` });
// The line the SHRUB scene adds to the song, below the pad: SHRUB on its own orbit, so its own Devices panel.
const SHRUB_LINE = '\n// SHRUB from shrub.audio\n$shrub: n("<0 3 5 7>*2").scale("c4:minor")\n  .s("vibefm1:shrub-wasm")\n  .velocity(.6).gain(.4).orbit(6)\n';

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

/** Changes the song's text on camera, as an edit would, then plays the new text. */
async function change(ctx, from, to) {
	const { vscode, uri } = ctx;
	const d = vscode.workspace.textDocuments.find((x) => x.uri.fsPath === uri.fsPath);
	const text = d?.getText() ?? '';
	const at = from === null ? text.length : text.indexOf(from);
	if (!d || at < 0) return false;
	const edit = new vscode.WorkspaceEdit();
	edit.replace(d.uri, new vscode.Range(d.positionAt(at), d.positionAt(at + (from?.length ?? 0))), to);
	await vscode.workspace.applyEdit(edit);
	await d.save();
	await ctx.cmd('strdltn.play');
	return true;
}

exports.setup = async (ctx) => {
	await libraryHome(ctx);
	// The four firmware copies are up before the take: each one's first note loads it.
	const ready = await ctx.until(() => (ctx.api.devices()?.devices?.length ?? 0) >= 4, 30000);
	ctx.say(`setup: devices ${ctx.api.devices()?.devices?.length ?? 0} (${ready})`);
	await ctx.scroll('firmware({', 300);
	await ctx.park(RIGHT_PARK.x, RIGHT_PARK.y);
	await ctx.sleep(1500);
};

exports.list = [
	{
		id: '01-hook',
		run: async (ctx) => {
			const { full, zoom, click, codeBox } = ctx;
			await steps(ctx, [
				() => full(),
				async () => zoom({ box: await codeBox('firmware({', 1000, 420) }, 0),
				async () => {
					await click(panelTab('Devices'));
					await zoom({ region: 'panel' }, 0);
				},
				() => full(),
			]);
		},
	},
	{
		id: '02-browser',
		before: async (ctx) => {
			await ctx.api.browserShow({ category: 'fm1', query: '', chips: [], group: undefined });
		},
		run: async (ctx) => {
			const { hover, zoom, sleep, wheel } = ctx;
			await steps(ctx, [
				async () => {
					await zoom({ region: 'sidebar' }, 0);
					await hover({ css: '.row.tall', nth: 0 });
					await sleep(800);
					await hover({ css: '.row.tall', nth: 1 });
				},
				async () => {
					await hover({ css: '.badge.runtime-vibe' });
					await sleep(900);
					await hover({ css: '.badge.runtime-fwsc' });
					await sleep(900);
					await hover({ css: '.badge.runtime-hardware' });
				},
				async () => {
					await wheel({ css: '.results' }, 900, 9);
					await sleep(800);
					await wheel({ css: '.results' }, -900, 9);
				},
			]);
		},
	},
	{
		id: '03-gallery',
		run: async (ctx) => {
			const { click, hover, zoom, full, sleep, cmd, wheel } = ctx;
			await steps(ctx, [
				async () => {
					await click({ css: '.gallery-open' });
					await full();
					await sleep(1500);
					await zoom({ region: 'editor' }, 0);
				},
				async () => {
					await click(card('obervave', '.card-stage'));
					await sleep(2200);
					await zoom(card('obervave'), 60);
				},
				async () => {
					await wheel({ in: 'workbench', css: '.part.editor' }, 500, 6);
					await sleep(600);
					await click({ css: 'article.card.is-firmware .card-stage', nth: 3 });
					await sleep(1500);
				},
				async () => {
					await zoom({ region: 'editor' }, 0);
					await click(card('obervave', 'button[title="Open interactive firmware screen"]'));
					await sleep(1200);
					await full();
				},
			]);
		},
		// The gallery and the screen are webview tabs; the song is a custom editor tab. Closing "the active editor"
		// closed the song when the screen had gone first: the song stopped and the rest of the take was silent
		// (2026-11-29). Only the webview tabs are closed, and the song comes back to the front, playing.
		after: async (ctx) => {
			const { vscode } = ctx;
			await ctx.key('Escape');
			const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputWebview);
			if (tabs.length) await vscode.window.tabGroups.close(tabs);
			await ctx.open();
			if (!ctx.api.sessions().some((s) => s.uri === ctx.uri.toString() && s.started)) await ctx.play();
			await ctx.cmd('workbench.action.focusActiveEditorGroup');
		},
	},
	{
		id: '04-engines',
		before: async (ctx) => {
			await ctx.api.browserShow({ category: 'fm1', query: '', chips: [], group: undefined });
		},
		run: async (ctx) => {
			const { click, hover, zoom, sleep, key } = ctx;
			await steps(ctx, [
				async () => {
					await zoom({ region: 'sidebar' }, 0);
					await click({ css: '.info-btn', text: '?' });
					await sleep(800);
				},
				async () => {
					await hover({ css: '.plugin-popover', has: 'WASM' });
				},
				async () => {
					await hover({ css: '.plugin-popover', has: 'FWSC' });
				},
				async () => {
					await hover({ css: '.plugin-popover', has: 'MIDI' });
					await sleep(1500);
					await key('Escape');
				},
			]);
		},
		after: libraryHome,
	},
	{
		id: '05-code',
		before: async (ctx) => {
			await ctx.scroll('firmware({', 300);
		},
		run: async (ctx) => {
			const { zoom, codeBox, scroll, sleep, say } = ctx;
			await steps(ctx, [
				async () => zoom({ box: await codeBox('firmware({', 1100, 300) }, 0),
				async () => {
					await scroll('$bassline:', 800);
					await zoom({ box: await codeBox('$bassline:', 1100, 320) }, 0);
				},
				async () => {
					say(`05 progNum 16: ${await change(ctx, '.progNum(DEEP_BASS)', '.progNum(16)')}`);
					await sleep(3500);
				},
				async () => {
					await change(ctx, '.progNum(16)', '.progNum(DEEP_BASS)');
				},
			]);
		},
	},
	{
		id: '06-synths',
		before: async (ctx) => {
			await ctx.cmd('strdltn.devices.focus').then(undefined, () => ctx.click(panelTab('Devices')));
		},
		run: async (ctx) => {
			const { zoom, hover, drag, click, sleep } = ctx;
			await steps(ctx, [
				async () => {
					await click(panelTab('Devices'));
					await zoom({ region: 'panel' }, 0);
				},
				async () => {
					for (let i = 0; i < 4; i++) {
						await hover({ css: '.bezel canvas', nth: i });
						await sleep(700);
					}
				},
				async () => {
					await drag(knob(1), null, { by: { x: 0, y: -50 } });
					await sleep(1500);
					await click(knob(1), { double: true });
				},
				// Fold two panels: their screens go and their knobs stay. Then open them again.
				async () => {
					await click({ css: '.panel header .fold', nth: 0 });
					await sleep(500);
					await click({ css: '.panel header .fold', nth: 1 });
					await sleep(2000);
					await click({ css: '.panel header .fold', nth: 0 });
					await sleep(400);
					await click({ css: '.panel header .fold', nth: 1 });
				},
			]);
		},
	},
	{
		id: '07-faders',
		run: async (ctx) => {
			const { click, zoom, hover, sleep, api, sliderOf, chain } = ctx;
			const strip = (i, inner = '') => ({ css: `section.strip[data-chain="${i}"]${inner ? ` ${inner}` : ''}` });
			await steps(ctx, [
				async () => {
					await click(panelTab('Faders'));
					await zoom({ region: 'panel' }, 0);
					await hover(strip(chain('bassline'), 'header .name'));
				},
				// The bassline's fader down and back up, as a hand would (its range is 0 to 1.5).
				async () => {
					await hover(strip(chain('bassline'), 'input[type=range]'));
					const bass = sliderOf('BASS');
					for (const v of [0.9, 0.75, 0.6, 0.45, 0.6, 0.75, 0.9, 1]) {
						api.mixerSlider(bass, String(v));
						await sleep(300);
					}
				},
			]);
		},
	},
	{
		id: '08-shrub',
		// Five seconds past the voice: SHRUB's screen, maximized, holds before the next scene.
		extra: 5,
		before: async (ctx) => {
			await ctx.api.browserShow({ category: 'fm1', query: 'shrub', chips: [], group: undefined });
		},
		run: async (ctx) => {
			const { click, hover, zoom, sleep, api, until, say, scroll, codeBox, full } = ctx;
			// SHRUB's panel is the fifth, off the right edge of the Devices view (the take of 2026-11-29 never showed it):
			// maximized, its screen fills the view.
			const shrubPanel = (inner) => ({ css: `section.panel[title*="shrub" i] ${inner}`, reveal: true });
			await steps(ctx, [
				async () => {
					await zoom({ region: 'sidebar' }, 0);
					await hover({ css: '.row.tall', has: 'SHRUB (WASM)' });
					await sleep(500);
					await click({ css: '.row.tall', has: 'SHRUB (WASM)' }, { double: true });
					const done = await until(() => (api.firmware()?.installed ?? []).some((f) => (f.id ?? f) === 'shrub-wasm'), 20000);
					say(`08 SHRUB installed: ${done}`);
				},
				async () => {
					say(`08 SHRUB line: ${await change(ctx, null, SHRUB_LINE)}`);
					await scroll('$shrub:', 600);
					await zoom({ box: await codeBox('$shrub:', 1000, 300) }, 0);
				},
				async () => {
					await click(panelTab('Devices'));
					await full();
					await until(async () => !!(await ctx.find(shrubPanel('.max-button'))), 8000);
					// Maximized, the panel has the class `max`; one click did not take in the take of 2026-11-29.
					for (let i = 0; i < 3 && !(await ctx.find({ css: 'section.panel.max[title*="shrub" i]' })); i++) {
						await click(shrubPanel('.max-button'));
						await sleep(700);
					}
					say(`08 SHRUB maximized: ${!!(await ctx.find({ css: 'section.panel.max[title*="shrub" i]' }))}`);
					// The camera on the screen itself, maximized or not.
					await zoom(shrubPanel('.bezel canvas'), 30);
					await hover(shrubPanel('.bezel canvas'));
				},
			]);
		},
		after: async (ctx) => {
			// Back to the panels side by side.
			await ctx.click({ css: 'section.panel[title*="shrub" i] .max-button', reveal: true }).catch(() => undefined);
			await libraryHome(ctx);
		},
	},
	{
		id: '09-hardware',
		before: async (ctx) => {
			await ctx.api.browserShow({ category: 'fm1', query: 'shrub', chips: [], group: undefined });
		},
		run: async (ctx) => {
			const { click, hover, zoom, sleep, full } = ctx;
			await steps(ctx, [
				async () => {
					await zoom({ region: 'sidebar' }, 0);
					await click({ css: '.row.tall', has: 'FM-1 Hardware' });
					await sleep(700);
					await zoom({ css: '.details' }, 40);
				},
				async () => {
					await hover({ css: '.details button', text: 'Editor' });
					await sleep(1500);
					await full();
				},
			]);
		},
		after: libraryHome,
	},
	{
		id: '10-flash',
		before: async (ctx) => {
			await ctx.cmd('workbench.action.openSettings', 'strdltn.experimental.fm1Flash');
			await ctx.sleep(1200);
		},
		run: async (ctx) => {
			const { click, hover, zoom, sleep, cmd, api, key, vscode } = ctx;
			await steps(ctx, [
				async () => {
					await zoom({ region: 'editor' }, 0);
					await hover({ in: 'workbench', css: '.setting-item-bool .setting-value-checkbox' });
					await sleep(500);
					await click({ in: 'workbench', css: '.setting-item-bool .setting-value-checkbox' });
					await sleep(800);
				},
				async () => {
					// Every tab but the song's: Settings, never the song itself (see 03).
					const song = ctx.uri.toString();
					const others = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => !(t.input instanceof vscode.TabInputCustom && t.input.uri.toString() === song));
					if (others.length) await vscode.window.tabGroups.close(others);
					await api.browserShow({ category: 'fm1', query: 'shrub', chips: [], group: undefined });
					await zoom({ region: 'sidebar' }, 0);
					await sleep(600);
					await click({ css: '.row.tall', has: 'FWSC' }, { right: true });
					await sleep(500);
					await hover({ css: '.menu-item', has: 'Flash to FM-1' });
					await sleep(2000);
					await key('Escape');
				},
			]);
			void vscode;
		},
		after: async (ctx) => {
			await ctx.key('Escape');
			await ctx.vscode.workspace.getConfiguration('strdltn').update('experimental.fm1Flash', false, ctx.vscode.ConfigurationTarget.Global);
			await libraryHome(ctx);
		},
	},
	{
		id: '11-close',
		// Five seconds more than the voice, for the end card over the song.
		extra: 5,
		run: async (ctx) => {
			const { full, park } = ctx;
			await steps(ctx, [
				async () => {
					await full();
					await park(RIGHT_PARK.x, RIGHT_PARK.y);
				},
			]);
		},
	},
];
