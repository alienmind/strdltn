// Runs inside the capture's VS Code (extensionTestsPath). It sets each scene up through the extension's API, plays
// the scene's steps (scenes-promo.cjs or scenes-walkthrough.cjs) and asks the runner (capture.mjs) for everything
// that must be seen: a click, a drag, typing, a zoom. A request is a file `<n>.req` in the signal folder; the
// runner answers `<n>.res`. Every scene ends with the song as it began: its text is put back and saved (the
// workspace is a copy of music/, see capture.mjs), the Browser and the Faders view back to the stage.
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { cues } = require('./cues.cjs');
const { scenesOf } = require('./scenes.cjs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const signals = process.env.CAP_SIGNALS;
const ws = process.env.CAP_WS;
const only = process.env.CAP_ONLY || '';
const recording = process.env.CAP_RECORDING || 'promo';
const seconds = JSON.parse(process.env.CAP_SCENES);
// When each word of each scene's voice is said (words.json), for the scenes with cues.
const words = process.env.CAP_WORDS ? JSON.parse(fs.readFileSync(process.env.CAP_WORDS, 'utf8')) : {};
// What the hand and the camera did, with the time each showed: a gesture without a `seen` of its own is timed by it.
const acts = [];
const ACTS = ['click', 'drag', 'hover', 'type', 'key', 'wheel', 'zoom'];
// The song of the recording (its script's `song`); a scene with a `song` of its own opens that one (one take).
const SONG = process.env.CAP_SONG || 'demo.strudel';
const ONE_TAKE = process.env.CAP_ONE_TAKE === '1';
// How long two songs overlap at a switch, in ms: four bars at 133 BPM.
const CROSSFADE = 4 * ((60 / 133) * 4) * 1000;
// One bar of the demo: 133 BPM, four beats.
const BAR = (60 / 133) * 4;
// The demo's sections, in bars (the runs of its clip selectors in demo.strudel).
const SECTIONS = { COUNTDOWN: 0, INTRO: 10, VERSE: 26, BUILD: 42, DROP: 50, BREAKDOWN: 66, 'FINAL DROP': 74, OUTRO: 90 };
// The loopback port the knobs come through: loopMIDI on the maintainer's PC.
const MIDI_PORT = 'loopMIDI Port';

let n = 0;
async function rpc(op, body = {}) {
	const id = String(++n).padStart(5, '0');
	const asked = Date.now() / 1000;
	fs.writeFileSync(path.join(signals, `${id}.req.tmp`), JSON.stringify({ op, ...body }));
	fs.renameSync(path.join(signals, `${id}.req.tmp`), path.join(signals, `${id}.req`));
	const res = path.join(signals, `${id}.res`);
	while (!fs.existsSync(res)) await sleep(25);
	await sleep(5);
	const text = fs.readFileSync(res, 'utf8');
	fs.rmSync(res);
	const answer = JSON.parse(text);
	// A click and a drag say when they pressed; a rest shows at its end, the camera, a key and typing from their start.
	if (ACTS.includes(op) && answer !== null) acts.push({ op, t: answer?.t ?? (op === 'hover' ? Date.now() / 1000 : asked) });
	return answer;
}
const say = (line) => fs.appendFileSync(path.join(signals, 'driver.log'), `[driver] ${line}\n`);

exports.run = async () => {
	const api = await vscode.extensions.getExtension('alienmind.strdltn').activate();
	let song = SONG;
	let uri = vscode.Uri.file(path.join(ws, song));
	const doc = () => vscode.workspace.textDocuments.find((d) => d.uri.fsPath === uri.fsPath);
	const until = async (test, ms = 20000) => {
		const end = Date.now() + ms;
		while (Date.now() < end) {
			if (await test()) return true;
			await sleep(200);
		}
		return false;
	};

	const ctx = {
		api,
		vscode,
		ws,
		get uri() {
			return uri;
		},
		get song() {
			return song;
		},
		rpc,
		say,
		acts,
		sleep,
		until,
		BAR,
		MIDI_PORT,
		SECTIONS,
		text: () => doc()?.getText() ?? '',
		hover: (target, o = {}) => rpc('hover', { target, ...o }),
		click: (target, o = {}) => rpc('click', { target, ...o }),
		drag: (from, to, o = {}) => rpc('drag', { from, to, ...o }),
		find: (target) => rpc('find', { target }),
		type: (text) => rpc('type', { text }),
		key: (key, modifiers = []) => rpc('key', { key, modifiers }),
		zoom: (target, pad) => rpc('zoom', { target, pad }),
		full: () => rpc('zoom', { target: null }),
		park: (x, y) => rpc('move', { x, y }),
		scroll: (text, ms = 1500) => rpc('scroll', { text, ms }),
		toasts: (on) => rpc('toasts', { on }),
		wheel: (target, dy, steps) => rpc('wheel', { target, dy, steps }),
		cmd: (id, ...args) => vscode.commands.executeCommand(id, ...args),
		/** A box around the code that holds `text`: from its start, `w` wide and `h` high, with it a third down. */
		codeBox: async (text, w = 900, h = 360) => {
			// The line on screen, from the DOM: CodeMirror's coordsAtPos can be off by the height of the scope and
			// pianoroll widgets above (measured: 80 px low near the end of the demo).
			const line = text.trim().split('\n')[0];
			const at = await rpc('find', { target: { css: '.cm-line', has: line, start: true } });
			return at ? { x: at.x - 10, y: at.y + at.h / 2 - h / 3, w, h } : null;
		},
		cc: (number, value) => api.midiSend(MIDI_PORT, [0xb0, number, Math.max(0, Math.min(127, Math.round(value)))]),
		chain: (name) => api.mixer().model?.chains.findIndex((c) => c.name === name) ?? -1,
		sliderOf: (constant) => api.mixer().model?.sliders.findIndex((s) => s.constant === constant) ?? -1,
		seek: (bar) => api.arrangementMessage({ type: 'seek', cycle: bar }),
		/** Set by a recording's setup when its song starts from bar 0; songBar() is where the song is now, in bars. */
		songStart: 0,
		songBar: () => (ctx.songStart ? (Date.now() - ctx.songStart) / 1000 / BAR : 0),
		/**
		 * Another song in front, on camera: the one playing stops, the other opens in the Strudel editor and plays from
		 * `bar`. The take's sound is cut around it, since each song has its own engine.
		 */
		switchSong: async (file, bar) => {
			if (file === song) return;
			// The promo cuts. A one take crossfades (the maintainer, 2026-11-29: the music halted at every switch): the
			// old song plays on while the new one starts, both are recorded for CROSSFADE, the composition fades one
			// into the other over that overlap, and only then the old song stops.
			if (!ONE_TAKE) await vscode.commands.executeCommand('strdltn.stop');
			song = file;
			uri = vscode.Uri.file(path.join(ws, song));
			await rpc('useSong', { file });
			await ctx.open();
			await ctx.play();
			if (bar !== undefined) await ctx.seek(bar);
			if (ONE_TAKE) {
				say(`song ${file}: ${JSON.stringify(await rpc('audioResume'))}`);
				await sleep(CROSSFADE);
				say(`song ${file}, the old one: ${JSON.stringify(await rpc('audioCut', { stopSong: true }))}`);
			}
			await ctx.stage();
		},
		open: async () => {
			await vscode.commands.executeCommand('vscode.openWith', uri, 'strdltn.editor');
			await until(() => api.sessions().some((s) => s.uri === uri.toString() && s.mode === 'editor'), 20000);
		},
		play: async () => {
			await vscode.commands.executeCommand('strdltn.play');
			await until(() => api.sessions().some((s) => s.uri === uri.toString() && s.started), 30000);
		},
		/** The song as it was before the scene, saved, and played again if it plays. */
		restore: async (original) => {
			const d = doc();
			if (!d || d.getText() === original) return;
			const edit = new vscode.WorkspaceEdit();
			edit.replace(d.uri, new vscode.Range(0, 0, d.lineCount, 0), original);
			await vscode.workspace.applyEdit(edit);
			await d.save();
			if (api.sessions().some((s) => s.uri === uri.toString() && s.started)) await vscode.commands.executeCommand('strdltn.play');
		},
		/** The window as every scene starts: the demo in front, the Browser on Controls and the Library, the Faders view. */
		stage: async ({ panel = 'strdltn.mixer.focus' } = {}) => {
			await vscode.commands.executeCommand('notifications.clearAll');
			await vscode.commands.executeCommand('workbench.view.extension.strdltn');
			await api.browserStage({ controls: true, library: true, contents: false, reference: false });
			await vscode.commands.executeCommand(panel);
			await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
		},
	};

	// An extension host that stands still makes a scene late: how long, and in which scene.
	let current = 'start';
	let tick = Date.now();
	const watch = setInterval(() => {
		const late = Date.now() - tick - 50;
		if (late > 400) say(`${current}: the extension host stood still for ${(late / 1000).toFixed(1)} s`);
		tick = Date.now();
	}, 50);

	const { scenes, translated } = scenesOf(recording);
	const want = (id) => !only || only.split(',').includes(id) || (only === 'scenes' && id !== 'song');
	try {
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
		await until(() => fs.existsSync(path.join(signals, 'attached')), 60000);
		await vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar').then(undefined, () => undefined);
		await ctx.open();
		await ctx.stage();
		// A first MIDI message opens the loopback port, so the first knob mapped later is not the one that pays for it.
		await ctx.cc(127, 0);
		await ctx.play();
		// The first run fetches the sample packs and the firmware; later runs have them in the cache.
		await sleep(8000);
		const slow = await rpc('slow');
		if (slow) {
			(0, eval)(fs.readFileSync(process.env.CAP_SLOW_SHIM, 'utf8'));
			globalThis.__slow.set(slow.at, slow.factor);
		}
		await scenes.setup?.(ctx);
		// `probe`: the stage is set and the window stays open until the file `probe-done` appears, to look at the pages.
		if (only === 'probe') while (!fs.existsSync(path.join(signals, 'probe-done'))) await sleep(500);

		if (recording === 'promo' && want('song')) {
			await ctx.seek(0);
			await sleep(1000);
			await rpc('song', { seconds: Number(process.env.CAP_SONG_SECONDS) });
		}
		for (const scene of scenes.list) {
			if (!want(scene.id) || only === 'song') continue;
			const S = (seconds[scene.id] ?? 6) + (scene.extra ?? 0);
			// A scene of another song: that song comes to the front first (one take: on camera, between the scenes).
			let mark = Date.now();
			const took = (what) => {
				say(`${scene.id} ${what}: ${((Date.now() - mark) / 1000).toFixed(1)} s`);
				mark = Date.now();
			};
			if (scene.song) {
				await ctx.switchSong(scene.song, scene.bar);
				took('song switch');
			}
			current = scene.id;
			const original = ctx.text();
			try {
				await scene.before?.(ctx);
				took('before');
				await vscode.commands.executeCommand('notifications.clearAll');
				// One take: no pause between the scenes, the camera is rolling.
				if (!ONE_TAKE) await sleep(600);
				const { t0 } = await rpc('sceneStart', { id: scene.id });
				const at = async (s) => {
					const ms = t0 * 1000 + s * 1000 - Date.now();
					if (ms > 0) await sleep(ms);
				};
				const now = () => Date.now() / 1000 - t0;
				const own = { ...ctx, id: scene.id, S, t0, at, now, original, voice: words[scene.id], translated };
				if (scene.cues) await cues(own, scene.cues(own));
				else await scene.run(own);
				await at(S);
				await rpc('sceneEnd', { id: scene.id });
			} catch (error) {
				say(`${scene.id}: ${error?.stack ?? error}`);
				await rpc('sceneEnd', { id: scene.id }).catch(() => undefined);
			}
			mark = Date.now();
			await scene.after?.(ctx);
			took('after');
			// `keep`: what the scene did to the song stays for the next one.
			if (!scene.keep) await ctx.restore(original);
			took('restore');
			await (scenes.stage ?? ctx.stage)(ctx);
			took('stage');
		}
		// The song plays on under the end card.
		if (ONE_TAKE && scenes.outro) await sleep(scenes.outro * 1000);
		if (ONE_TAKE) await rpc('takeEnd');
		await vscode.commands.executeCommand('strdltn.stop');
	} catch (error) {
		fs.writeFileSync(path.join(signals, 'error.txt'), String(error?.stack ?? error));
	}
	clearInterval(watch);
	// The copy of music/ may have been written; nothing of the template is.
	fs.writeFileSync(path.join(signals, 'finished'), '');
	await sleep(500);
};
