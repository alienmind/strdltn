// Integration test that runs inside a real VS Code (see scripts/test-vscode.mjs).
// It drives the extension through its commands and reads what the webviews logged.
// It records facts rather than asserting them: the result file is the M0 report.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import type { StrdltnApi } from '../extension/extension';
import { diffText } from '../shared/protocol';
import { readSmf } from '../shared/smf';
import { setEuclid, toggleStep } from '../shared/steps';
import type { ClipGesture } from '../shared/clipEdit';
import { STAGES } from '../shared/levels';

const EDITOR = 'strdltn.editor';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function run(): Promise<void> {
	const out = process.env.VSTRUDEL_TEST_OUT;
	const result: Record<string, unknown> = { vscode: vscode.version, steps: {} };
	const steps = result.steps as Record<string, unknown>;
	const save = () => out && writeFileSync(out, JSON.stringify(result, null, 2));
	try {
		const extension = vscode.extensions.getExtension<StrdltnApi>('alienmind.strdltn')!;
		const api = await extension.activate();
		result.identity = api.identity;
		// MIDI support is a download behind a modal warning, which would stop the test: it comes from the repo's
		// node_modules instead, before any song with MIDI plays.
		steps.midiInstalledForTest = api.midiInstallForTest();
		// The side bar shows [str]dltn's Browser, not the Explorer a new window opens with: the pictures
		// and the video show our views. The focus goes back to the editors.
		await vscode.commands.executeCommand('strdltn.browser.focus');
		await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
		const folder = vscode.workspace.workspaceFolders![0].uri;
		const demo = vscode.Uri.joinPath(folder, 'demo.strudel');
		const hydra = vscode.Uri.joinPath(folder, 'examples', '04-hydra-visuals.strudel');

		const session = (mode: string, uri: vscode.Uri) => api.sessions().find((s) => s.mode === mode && s.uri === uri.toString());
		const until = async (test: () => boolean, ms: number) => {
			const end = Date.now() + ms;
			while (Date.now() < end) {
				if (test()) return true;
				await sleep(200);
			}
			return false;
		};
		const has = (mode: string, uri: vscode.Uri, text: string) => !!session(mode, uri)?.logs.some((line) => line.includes(text));
		const last = (mode: string, uri: vscode.Uri, text: string) =>
			session(mode, uri)
				?.logs.filter((line) => line.includes(text))
				.at(-1);
		const problems = (mode: string, uri: vscode.Uri) =>
			session(mode, uri)?.logs.filter((line) => /\] (error|warn): /.test(line)) ?? [];
		// Asks the runner (scripts/test-vscode.mjs) for a picture of the whole window.
		const shots = process.env.VSTRUDEL_TEST_SHOTS;
		const shot = async (name: string) => {
			if (!shots) return;
			// A toast of an earlier step (an install, a render) would sit over the Mixer in every picture after it.
			await vscode.commands.executeCommand('notifications.clearAll').then(undefined, () => undefined);
			await sleep(300);
			writeFileSync(join(shots, `${name}.request`), '');
			await until(() => existsSync(join(shots, `${name}.png`)), 8000);
		};
		const text = async (uri: vscode.Uri) => (await vscode.workspace.openTextDocument(uri)).getText();
		const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;
		const restore = async (uri: vscode.Uri, original: string) => {
			const document = await vscode.workspace.openTextDocument(uri);
			const edit = new vscode.WorkspaceEdit();
			edit.replace(uri, new vscode.Range(0, 0, document.lineCount, 0), original);
			await vscode.workspace.applyEdit(edit);
			await sleep(300);
		};
		/**
		 * Real clicks and keys, sent by the runner through the DevTools protocol (see
		 * "real input" in scripts/test-vscode.mjs). Resolves to what the editor holds after.
		 */
		let inputCount = 0;
		const input = async (match: string, actions: unknown[]): Promise<{ log?: { click: number; head?: number; focused?: boolean; error?: string }[]; text?: string; head?: number; error?: string }> => {
			if (!shots) return { error: 'no runner' };
			const name = `input-${++inputCount}`;
			writeFileSync(join(shots, `${name}.input`), JSON.stringify({ match, actions }));
			const done = join(shots, `${name}.done`);
			if (!(await until(() => existsSync(done), 60000))) return { error: 'the runner did not answer' };
			await sleep(100);
			return JSON.parse(readFileSync(done, 'utf8'));
		};

		/**
		 * One case: real input, then the facts. `expect` gets the text before and gives the
		 * text that should result. `during` runs on the host while the keys are typed.
		 */
		/** Text with every line ending as `\n`, as the Strudel editor holds it. Offsets of a click are in it. */
		const lf = (value: string) => value.replace(/\r\n/g, '\n');
		const textLf = async (uri: vscode.Uri) => lf(await text(uri));
		const typingCase = async (uri: vscode.Uri, actions: unknown[], expect: (before: string) => string, during?: () => Promise<void>) => {
			const before = await textLf(uri);
			const eol = (await text(uri)).includes('\r\n');
			const running = input('written by the integration test', actions);
			if (during) {
				// Starts once the first typed key has reached the document.
				await until(() => vscode.workspace.textDocuments.some((d) => d.uri.toString() === uri.toString() && lf(d.getText()) !== before), 20000);
				await during();
			}
			const done = await running;
			// The last edit travels from the editor to the host after the runner has read it.
			await sleep(800);
			const after = await textLf(uri);
			// The editor read again now, when everything in flight has arrived.
			const editor = (await input('written by the integration test', [])).text;
			const wanted = expect(before);
			const clicks = (done.log ?? []).map((c) => ({ ...c, landed: c.head === c.click }));
			const difference = (a: string, b: string) => {
				const change = diffText(a, b);
				return change && { at: change.from, expected: a.slice(change.from, change.to).slice(0, 60), got: change.insert.slice(0, 60) };
			};
			return {
				clicks,
				documentAsExpected: after === wanted,
				editorSameAsDocument: editor === after,
				lineEndingsKept: (await text(uri)).includes('\r\n') === eol,
				...(after !== wanted ? { documentDiff: difference(wanted, after) } : {}),
				...(editor !== undefined && editor !== after ? { editorDiff: difference(after, editor) } : {}),
				...(done.error ? { error: done.error } : {}),
			};
		};

		/** The cases on a song with `eol` as its line ending. A file checked out on Windows can have `\r\n`. */
		async function typingCases(eol: '\n' | '\r\n'): Promise<Record<string, unknown>> {
			const song = [
				'// typing test, written by the integration test and deleted after it',
				'const VOL = slider(0.5, 0, 1)',
				'$drums: s("bd sd [~ bd] sd").gain(VOL)',
				'  .room(.2)._scope()',
				'$hats: s("hh*8").gain(.4)',
				'',
			].join('\n');
			const uri = vscode.Uri.joinPath(folder, eol === '\n' ? 'zz-typing-test.strudel' : 'zz-typing-test-crlf.strudel');
			await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(song.replace(/\n/g, eol)));
			const cases: Record<string, unknown> = {};
			try {
				await vscode.commands.executeCommand('vscode.openWith', uri, EDITOR);
				await until(() => has('editor', uri, 'local samples'), 30000);
				await vscode.commands.executeCommand('strdltn.play');
				await until(() => has('editor', uri, 'report:'), 30000);
				await sleep(1000);
				const at = (needle: string, after = 0) => song.indexOf(needle) + after;
				const insertAt = (offset: number, what: string) => (before: string) => before.slice(0, offset) + what + before.slice(offset);

				// Into a string, while the mini-notation there is highlighted on every beat.
				const sd = at('sd [');
				cases.clickIntoString = await typingCase(uri, [{ click: sd }, { type: 'hh ' }], insertAt(sd, 'hh '));
				// At the end of a line, right after an inline scope (a widget the editor draws there).
				const scopeEnd = (await textLf(uri)).indexOf('._scope()') + '._scope()'.length;
				cases.afterInlineScope = await typingCase(uri, [{ click: scopeEnd }, { type: '.lpf(800)' }], insertAt(scopeEnd, '.lpf(800)'));
				// Fast, as a person types: no pause between keys.
				const end = (await textLf(uri)).length;
				const fast = '$extra: s("cp*2").gain(.3) // fast typing check 0123456789';
				cases.fastTyping = await typingCase(uri, [{ click: end }, { type: fast }], insertAt(end, fast));
				// Typing while the host changes the file somewhere else: an agent, a save that
				// trims spaces, an insert from the Browser into the native editor.
				const firstLineEnd = (await textLf(uri)).indexOf('\n');
				const typed = ' and more words typed slowly here';
				const fromHost = '// a line from the host\n';
				// VS Code may refuse the edit while the document moves under it (`applyEdit` gives
				// false, seen once in 8 runs); then only the typed text is expected.
				let hostEditTaken = false;
				cases.typingWhileTheHostEdits = await typingCase(
					uri,
					[{ click: firstLineEnd }, { type: typed, delay: 30 }],
					(before) => (hostEditTaken ? fromHost : '') + insertAt(firstLineEnd, typed)(before),
					async () => {
						const edit = new vscode.WorkspaceEdit();
						edit.insert(uri, new vscode.Position(0, 0), fromHost);
						hostEditTaken = await vscode.workspace.applyEdit(edit);
					},
				);
				(cases.typingWhileTheHostEdits as Record<string, unknown>).hostEditTaken = hostEditTaken;
				// Typing while a fader of the Mixer writes its number.
				const hats = (await textLf(uri)).indexOf('$hats');
				cases.typingWhileAFaderMoves = await typingCase(
					uri,
					[{ click: hats }, { type: '// ', delay: 60 }],
					(before) => insertAt(hats, '// ')(before).replace('slider(0.5,', 'slider(0.75,'),
					async () => api.mixerSlider(0, '0.75'),
				);
				// Harder: ten host edits 20 ms apart while keys come with no pause.
				const lastLine = (await textLf(uri)).lastIndexOf('\n');
				const burst = 'abcdefghijklmnopqrstuvwxyz0123456789';
				// VS Code refuses an edit made for a version of the document that has moved on
				// (`applyEdit` gives false), so only the edits it took are expected.
				let hostEditsTaken = 0;
				cases.typingWhileTheHostEditsOften = await typingCase(
					uri,
					[{ click: lastLine }, { type: burst }],
					(before) => '// host\n'.repeat(hostEditsTaken) + insertAt(lastLine, burst)(before),
					async () => {
						for (let i = 0; i < 10; i++) {
							const edit = new vscode.WorkspaceEdit();
							edit.insert(uri, new vscode.Position(0, 0), '// host\n');
							if (await vscode.workspace.applyEdit(edit)) hostEditsTaken++;
							await sleep(20);
						}
					},
				);
				(cases.typingWhileTheHostEditsOften as Record<string, unknown>).hostEditsTaken = hostEditsTaken;
				// Undo takes back what was typed.
				const vol = (await textLf(uri)).indexOf('VOL =');
				cases.undo = await typingCase(uri, [{ click: vol }, { type: 'zz' }, { wait: 300 }, { key: 'z', ctrl: true }], (before) => before);
				// Clicks in demo.strudel while it plays with its full page visuals (Hydra, scopes,
				// the piano roll), the closest to real use. Nothing is typed: only
				// where the cursor goes.
				if (eol !== '\n') return cases;
				const demoNow = await text(demo);
				await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
				await vscode.commands.executeCommand('strdltn.play');
				await sleep(3000);
				const spots = ['$kick:', 'bank("tr909")', '.gain(BASS_VOL)', '.mask(arrange(', '$riser:', '.kaleid('].map((needle) => demoNow.indexOf(needle) + 2);
				const clicks = await input('@title Sea of Souls', spots.map((click) => ({ click })));
				cases.clicksInPlayingDemo = {
					landed: (clicks.log ?? []).map((c) => `${c.click}->${c.head}${c.head === c.click ? '' : ' MISSED'}${c.focused ? '' : ' unfocused'} ${JSON.stringify(c).slice(0, 300)}`),
					untouched: (await text(demo)) === demoNow,
					error: clicks.error,
				};
			} finally {
				await vscode.commands.executeCommand('strdltn.stop');
				// Saved first: closing a changed file asks "Save?" in a dialog nobody answers.
				await (await vscode.workspace.openTextDocument(uri)).save();
				const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === uri.toString());
				await vscode.window.tabGroups.close(open, true);
				await vscode.workspace.fs.delete(uri);
			}
			return cases;
		}

		const tabs = (uri: vscode.Uri) =>
			vscode.window.tabGroups.all.flatMap((group) =>
				group.tabs
					.filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === uri.toString())
					.map((tab) => (tab.input instanceof vscode.TabInputCustom ? 'custom' : tab.input instanceof vscode.TabInputText ? 'text' : 'other')),
			);

		// 1. The Strudel editor opens and loads the document and the local samples.
		await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
		steps.editorLoaded = await until(() => has('editor', demo, 'local samples'), 30000);
		steps.environment = session('editor', demo)?.logs.slice(0, 5);
		save();

		// 2. Play from a command, with no click inside the webview.
		await vscode.commands.executeCommand('strdltn.play');
		steps.editorPlayed = await until(() => has('editor', demo, 'report:'), 30000);
		steps.editorReport = last('editor', demo, 'report:');
		steps.editorNeedsClick = has('editor', demo, 'click inside the webview');
		await sleep(4000);
		steps.editorStartedAfter4s = session('editor', demo)?.started;
		steps.statusPlaying = api.status()?.text;
		save();

		// 2a. An error in the code: a problem of the file, and the status bar says so.
		// The old pattern keeps playing, as on strudel.cc.
		const clean = await text(demo);
		const problemList = () =>
			vscode.languages.getDiagnostics(demo).map((d) => `${d.range.start.line}:${d.range.start.character}-${d.range.end.character} ${d.source}: ${d.message}`);
		const breakWith = async (line: string) => {
			const edit = new vscode.WorkspaceEdit();
			edit.insert(demo, new vscode.Position(0, 0), `${line}\n`);
			await vscode.workspace.applyEdit(edit);
			await sleep(500);
			await vscode.commands.executeCommand('strdltn.play');
			await until(() => vscode.languages.getDiagnostics(demo).length > 0, 10000);
			const seen = problemList();
			const status = api.status();
			await restore(demo, clean);
			return { seen, status, goneAfterEdit: vscode.languages.getDiagnostics(demo).length === 0 };
		};
		steps.errorUnknownFunction = await breakWith('$: s("bd").lfpx(200)');
		steps.errorSyntax = await breakWith('$: s("bd"))');
		steps.errorMini = await breakWith('$: s("bd [sd")');
		await vscode.commands.executeCommand('strdltn.play');
		steps.errorGoneAfterGoodPlay = await until(() => session('editor', demo)?.error === undefined, 10000);
		steps.statusAfterFix = api.status()?.text;
		save();

		// 2a2. Theme and font size from the settings, without a reload.
		const configuration = vscode.workspace.getConfiguration('strdltn');
		const settingsLine = () => last('editor', demo, 'settings:') ?? '';
		steps.settingsAtStart = settingsLine();
		await configuration.update('editor.theme', 'githubLight', vscode.ConfigurationTarget.Global);
		await configuration.update('editor.fontSize', 22, vscode.ConfigurationTarget.Global);
		steps.settingsApplied = await until(() => settingsLine().includes('theme=githubLight') && settingsLine().includes('size=22'), 5000);
		steps.settingsAfter = settingsLine();
		await sleep(1000);
		await shot('theme');
		await configuration.update('editor.theme', undefined, vscode.ConfigurationTarget.Global);
		await configuration.update('editor.fontSize', undefined, vscode.ConfigurationTarget.Global);
		steps.settingsBack = await until(() => settingsLine() === steps.settingsAtStart, 5000);
		save();

		// 2a3. The Mixer: the model of demo.strudel, every strip folded, then bass unfolded.
		const mixer = api.mixer();
		const sliderName = (i?: number) => (i === undefined ? undefined : mixer.model?.sliders[i].label);
		steps.mixerSong = mixer.song;
		steps.mixerModel = mixer.model && {
			chains: mixer.model.chains.map((c) => `${c.name} gain=${sliderName(c.gain)} controls=${c.controls.map(sliderName).join('+')} orbit=${c.orbit}`),
			ducks: mixer.model.ducks.map((d) => `${mixer.model!.chains[d.from].name}->${d.to === undefined ? 'empty' : mixer.model!.chains[d.to].name}@${d.orbit}`),
			global: mixer.model.global.length,
		};
		// The panel tall enough for the whole Mixer, cables included: the editor is made lower, a step at a time, until
		// the Mixer's strips stop scrolling. The panel's height is not the same from run to run (about 290 px in a full
		// run, 420 in a quick one, at 1920x1200), and VS Code has no command that sets it. Growing the focused panel
		// with workbench.action.increaseViewSize was tried and dropped: in a full run it grew the editor instead.
		{
			let state = await api.mixerShow([]);
			let shrinks = 0;
			for (; shrinks < 10 && state?.scrolls; shrinks++) {
				await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
				await vscode.commands.executeCommand('workbench.action.decreaseViewHeight');
				await sleep(300);
				state = await api.mixerShow([]);
			}
			steps.panelFits = { shrinks, scrolls: state?.scrolls, fits: state?.fits };
		}
		steps.mixerFolded = await api.mixerShow([]);
		// Every sidechain cable in its own color (the color of the strip it plugs into), and every strip whole in the panel.
		steps.mixerCables = (() => {
			const state = api.mixer().state;
			const colors = state?.cableColors ?? [];
			return { cables: state?.cables, colors, distinct: new Set(colors).size, fits: state?.fits };
		})();
		// Music Controls while demo.strudel plays: the arrangement, then a seek back by the arrangement bar, then MIDI map mode.
		{
			const controls = () => api.controls();
			await until(() => (controls()?.clock?.cycle ?? 0) > 6, 20000);
			const before = controls()?.clock?.cycle;
			await api.browserMessage({ type: 'seek', cycle: 2 });
			await sleep(1500);
			const after = controls()?.clock?.cycle;
			await api.browserMessage({ type: 'midiMap', on: true });
			await sleep(800);
			const midiMapOn = controls()?.midiMap;
			await api.browserMessage({ type: 'midiMap', on: false });
			await sleep(500);
			steps.controlsWhilePlaying = {
				lengthCycles: controls()?.lengthCycles,
				sections: controls()?.sections?.map((s) => `${s.label}@${s.start}+${s.cycles}`),
				seek: { before, after, landed: before !== undefined && after !== undefined && after >= 2 && after < 4.5 },
				midiMapOn,
				midiMapOff: controls()?.midiMap,
			};
		}
		await sleep(800);
		await shot('mixer');
		steps.mixerBass = await api.mixerShow(['bass']);
		await sleep(800);
		await shot('mixer-bass');
		// Spike W1: the Mixer moves to an editor tab, into a window of its own and back.
		// Each move should give a new page that unfolds bass again, from the host's memory.
		const mixerMove = async (where: 'tab' | 'float' | 'dock') => {
			const before = api.mixer().pages;
			const place = await api.mixerPlace(where);
			const newPage = await until(() => api.mixer().pages > before, 8000);
			await sleep(1500);
			const state = api.mixer().state;
			return { ...place, newPage, strips: state?.strips.length, unfolded: state?.strips.filter((s) => s.unfolded).map((s) => s.name) };
		};
		steps.mixerTab = await mixerMove('tab');
		await shot('mixer-tab');
		steps.mixerFloat = await mixerMove('float');
		steps.mixerDock = await mixerMove('dock');
		await shot('mixer-docked');
		save();

		// 2a3b. M, S and G of the Mixer, on a scratch song, so demo.strudel stays as it is.
		{
			const uri = vscode.Uri.joinPath(folder, 'zz-mixer-test.strudel');
			const song = '// mixer test, written by the integration test and deleted after it\n$kick: s("bd*4").gain(slider(0.7, 0, 1))\n$riser: s("pulse").orbit(4)\n';
			await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(song));
			const results: Record<string, unknown> = {};
			try {
				await vscode.commands.executeCommand('vscode.openWith', uri, 'default');
				await until(() => api.mixer().song?.endsWith('zz-mixer-test.strudel') === true && api.mixer().model?.chains.length === 2, 5000);
				const click = async (name: string, chain: number, button: 'mute' | 'solo' | 'gain' | 'scope') => {
					await api.mixerToggle(chain, button);
					await sleep(600);
					results[name] = (await textLf(uri)).split('\n').slice(1, 3);
				};
				await click('muteKick', 0, 'mute');
				await click('soloKick', 0, 'solo');
				await click('unmuteKick', 0, 'mute');
				await click('gainOnRiser', 1, 'gain');
				await click('gainOffRiser', 1, 'gain');
				await click('unsoloKick', 0, 'solo');
				await click('scopeOnRiser', 1, 'scope');
				await click('scopeOffRiser', 1, 'scope');
				results.model = api.mixer().model?.chains.map((c) => `${c.label} muted=${c.muted} solo=${c.solo} gain=${c.gain !== undefined}`);
				// The BPM box: typed, then a double click back to Strudel's default.
				await api.mixerTempo(128);
				await sleep(600);
				results.tempo128 = { line: (await textLf(uri)).split('\n')[1], bpm: api.mixer().model?.tempo?.bpm };
				await api.mixerTempo(undefined);
				await sleep(600);
				// Cables, as a drop sends them: kick onto riser (orbit 4, its own), then pulled off.
				const cable = async (name: string, drop: { to: number; move?: number } | { orbit: number }) => {
					await api.mixerCable(0, drop);
					await sleep(600);
					results[name] = { lines: (await textLf(uri)).split('\n').slice(1, 3), ducks: api.mixer().model?.ducks.map((d) => `${d.from}>${d.to}@${d.orbit}`) };
				};
				await cable('duckRiser', { to: 1 });
				await cable('pullOff', { orbit: 4 });
				results.tempoDefault = { lines: (await textLf(uri)).split('\n').length, tempo: api.mixer().model?.tempo ?? 'none' };
				await api.mixerShow([]);
				await shot('mixer-buttons');
			} finally {
				await (await vscode.workspace.openTextDocument(uri)).save();
				const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === uri.toString());
				await vscode.window.tabGroups.close(open, true);
				await vscode.workspace.fs.delete(uri);
			}
			steps.mixerButtons = results;
			save();
		}

		// 2a3c. Browser drops by the drop relay, and Render with the limiter on, on a scratch song in the Strudel editor.
		// A real drag never reaches the editor (see "Drop relay" in doc/ARCHITECTURE.md), so the test sends what the
		// pages send: the Browser's dragItem and dragEnd, and the editor's or Mixer's pointerEnter.
		{
			const uri = vscode.Uri.joinPath(folder, 'zz-relay-test.strudel');
			const song = '// relay test, written by the integration test and deleted after it\n// @length 2\nsetcpm(240/4)\n$hats: s("hh*8").gain(slider(0.5, 0, 1))\n';
			await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(song));
			const results: Record<string, unknown> = {};
			const made: vscode.Uri[] = [];
			try {
				await vscode.commands.executeCommand('vscode.openWith', uri, EDITOR);
				await until(() => has('editor', uri, 'local samples'), 30000);
				const lines = async () => (await textLf(uri)).split('\n').filter((line) => line.startsWith('$')).length;
				const drag = async (id: string, end: () => Promise<void>, trim?: string) => {
					const before = await lines();
					const at = (await textLf(uri)).length;
					await api.browserMessage({ type: 'dragItem', id, trim });
					await end();
					const enter = () => api.editorMessage(uri, { type: 'pointerEnter', offset: at });
					return { before, enter };
				};
				// Let go outside the Browser, then the pointer comes into the editor: one new line.
				{
					const { before, enter } = await drag('sound:bd', () => api.browserMessage({ type: 'dragEnd', outside: true }));
					await enter();
					await sleep(800);
					results.dropped = { linesBefore: before, linesAfter: await lines() };
				}
				// Let go inside the Browser (a cancel, or a drop on itself): nothing.
				{
					const { before, enter } = await drag('sound:bd', () => api.browserMessage({ type: 'dragEnd', outside: false }));
					await enter();
					await sleep(800);
					results.cancelled = { linesBefore: before, linesAfter: await lines() };
				}
				// The pointer comes in long after the drag ended elsewhere: nothing.
				{
					const { before, enter } = await drag('sound:bd', () => api.browserMessage({ type: 'dragEnd', outside: true }));
					await sleep(1000);
					await enter();
					await sleep(800);
					results.late = { linesBefore: before, linesAfter: await lines() };
				}
				// The pointer comes in first, then the drag's end arrives: one new line, with the trim of the waveform.
				{
					const { before, enter } = await drag('sound:bd', async () => undefined, '.begin(0.1).end(0.5)');
					await enter();
					await api.browserMessage({ type: 'dragEnd', outside: true });
					await sleep(800);
					const text = await textLf(uri);
					results.trimmedFirstEnter = { linesBefore: before, linesAfter: await lines(), trimmed: text.includes('.begin(0.1).end(0.5)') };
				}
				// Onto the Mixer's strips.
				{
					const before = await lines();
					await api.browserMessage({ type: 'dragItem', id: 'sound:sawtooth' });
					await api.browserMessage({ type: 'dragEnd', outside: true });
					api.mixerMessage({ type: 'pointerEnter', onStrips: true });
					await sleep(800);
					results.mixer = { linesBefore: before, linesAfter: await lines() };
				}
				await (await vscode.workspace.openTextDocument(uri)).save();
				// Audio starts only after a click in the page: play once so the runner clicks the overlay.
				await vscode.commands.executeCommand('strdltn.play');
				results.playedBeforeRender = await until(() => session('editor', uri)?.started === true, 30000);
				await vscode.commands.executeCommand('strdltn.stop');
				await sleep(500);
				// Render with LIM on: before the fix the render threw (the output was on the limiter) or was audible.
				api.mixerMessage({ type: 'limiter', on: true });
				const start = Date.now();
				await vscode.commands.executeCommand('strdltn.render');
				const renders = async () =>
					(await vscode.workspace.fs.readDirectory(folder)).filter(([name]) => name.startsWith('zz-relay-test') && /\.(wav|mp3)$/.test(name)).map(([name]) => name);
				let found: string[] = [];
				const end = Date.now() + 40000;
				while (Date.now() < end && !found.some((name) => name.endsWith('.mp3'))) {
					found = await renders();
					await sleep(500);
				}
				made.push(...found.map((name) => vscode.Uri.joinPath(folder, name)));
				results.renderWithLimiter = {
					files: found,
					seconds: Math.round((Date.now() - start) / 1000),
					errors: problems('editor', uri),
					log: session('editor', uri)?.logs.filter((line) => /render/.test(line)).slice(-4),
				};
				api.mixerMessage({ type: 'limiter', on: false });
			} finally {
				await vscode.commands.executeCommand('strdltn.stop');
				const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === uri.toString());
				await vscode.window.tabGroups.close(open, true);
				await vscode.workspace.fs.delete(uri).then(undefined, () => undefined);
				for (const file of made) await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
			}
			steps.dropRelay = results;
			save();
		}

		// 2a3d. The Welcome tab opens by itself once, then never again (it opened on every start before).
		{
			const at = api.welcome();
			const first = api.welcomeStartup();
			await sleep(800);
			const second = api.welcomeStartup();
			steps.welcomeOnce = { before: at, first, second, after: api.welcome() };
			const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => /Welcome to/.test(tab.label));
			await vscode.window.tabGroups.close(open, true);
			save();
		}

		// 2a3e. The line's effects reach a firmware's stream (src/webview/streamBus.ts). Before the bus,
		// `.gain()` on a vibefm1 line changed nothing. `.gain(0)` on OBERVAVE's pad in example 07 (a held chord, so
		// it is loud all the time; the bass is sparse and ducked) must silence its meter while the rest plays. The
		// loudest reading over 3 s of every meter is recorded, to tell a missing meter from silence.
		{
			const file = vscode.Uri.joinPath(folder, 'examples', '07-vibefm1-obervave.strudel');
			const original = await text(file);
			const results: Record<string, unknown> = {};
			const level = (value?: [number | null, number | null]) => (value ? Math.max(value[0] ?? -200, value[1] ?? -200) : undefined);
			const snapshot = async () => {
				const loudest: Record<string, number> = {};
				for (let i = 0; i < 12; i++) {
					for (const [key, value] of Object.entries(api.mixer().meterPeaks)) loudest[key] = Math.max(loudest[key] ?? -200, level(value) ?? -200);
					await sleep(250);
				}
				return loudest;
			};
			try {
				await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
				await until(() => has('editor', file, 'local samples'), 30000);
				await vscode.commands.executeCommand('strdltn.play');
				results.started = await until(() => session('editor', file)?.started === true, 30000);
				results.firmwareRunning = await until(() => api.devices().devices.some((device) => device.id === 'obervave'), 40000);
				await vscode.commands.executeCommand('strdltn.mixer.focus');
				await sleep(3000);
				results.song = api.mixer().song;
				results.loud = await snapshot();
				await restore(file, original.replace('.velocity(.6).orbit(3)', '.velocity(.6).orbit(3).gain(0)'));
				await vscode.commands.executeCommand('strdltn.play');
				await sleep(2000);
				results.quiet = await snapshot();
				const loud = (results.loud as Record<string, number | undefined>).$pad;
				const quiet = (results.quiet as Record<string, number | undefined>).$pad;
				results.silenced = loud !== undefined && quiet !== undefined && loud > -60 && quiet < -60;
				results.logs = session('editor', file)?.logs.filter((line) => /firmware|error/i.test(line)).slice(-6);
			} catch (error) {
				results.error = String(error);
			} finally {
				await vscode.commands.executeCommand('strdltn.stop');
				await restore(file, original);
				await (await vscode.workspace.openTextDocument(file)).save();
				const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
				await vscode.window.tabGroups.close(open, true);
			}
			steps.firmwareGainBus = results;
			save();
		}

		// 2a3f. UX-12: the Faders, Devices and Visuals tabs hide while other code is in front and nothing plays.
		{
			await vscode.commands.executeCommand('strdltn.stop');
			await sleep(1000);
			const notes = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(folder, 'AGENTS.md'));
			await vscode.window.showTextDocument(notes, { preview: false });
			await sleep(800);
			const onMarkdown = api.panelsShown();
			const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === notes.uri.toString());
			await vscode.window.tabGroups.close(open, true);
			await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
			await sleep(800);
			steps.panelsAutoHide = { onMarkdown, onSong: api.panelsShown() };
			// The next steps want the demo playing again.
			await vscode.commands.executeCommand('strdltn.play');
			await sleep(2000);
			save();
		}

		// 2a3g. The song tab's Arrangement and Session modes (DAW-10): demo.strudel while it plays, then
		// examples/12-video.strudel. The sections and their names, the lanes and clips the engine sampled, the playhead, and
		// a scene launch in Session mode that should land on the start of its section at the next bar line. Pictures of
		// both modes.
		{
			const results: Record<string, unknown> = {};
			steps.arrangement = results;
			const video = vscode.Uri.joinPath(folder, 'examples', '12-video.strudel');
			try {
				const sampledFor = (song: string) =>
					until(() => {
						const now = api.arrangement();
						return now.song?.endsWith(song) === true && now.sampled && now.lanes.some((lane) => lane.clips > 0);
					}, 40000);
				const summary = () => {
					const now = api.arrangement();
					return {
						song: now.song,
						sections: now.sections,
						tracks: now.tracks.length,
						lanes: now.lanes.length,
						clips: now.lanes.reduce((sum, lane) => sum + lane.clips, 0),
						perLane: now.lanes.map((lane) => `${lane.chain}:${lane.clips}`),
						sampleMs: now.ms,
					};
				};
				const playhead = async () => {
					const first = (await api.arrangementShow('arrangement'))?.playhead;
					await sleep(2000);
					const second = (await api.arrangementShow('arrangement'))?.playhead;
					return { first, second, moves: first !== undefined && second !== undefined && second !== first };
				};
				await api.arrangementShow('arrangement');
				await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
				results.demoSampled = await sampledFor('demo.strudel');
				results.demo = summary();
				results.demoPlayhead = await playhead();
				results.demoState = api.arrangement().state;
				await shot('arrangement-demo');
				await vscode.commands.executeCommand('strdltn.stop');

				await vscode.commands.executeCommand('vscode.openWith', video, EDITOR);
				await until(() => has('editor', video, 'local samples'), 30000);
				await vscode.commands.executeCommand('strdltn.play');
				await until(() => has('editor', video, 'report:'), 30000);
				// The new tab opens on the code: its viewport goes to the Arrangement.
				await api.arrangementShow('arrangement');
				await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
				results.videoSampled = await sampledFor('12-video.strudel');
				results.video = summary();
				results.videoPlayhead = await playhead();
				results.videoState = api.arrangement().state;
				await shot('arrangement');

				// A launch of scene 5 (DROP, from bar 51): queued until the next bar line, then the song plays from the
				// section's start. `jump.at` is the bar line on the old timeline; the clock after it is in the section.
				const target = 4;
				results.session = await api.arrangementShow('session');
				const clockBefore = api.controls()?.clock?.cycle;
				api.arrangementMessage({ type: 'launch', section: target });
				const queued = await until(() => api.arrangement().jumps.some((jump) => jump.state === 'queued' && jump.section === target), 5000);
				const queuedState = await api.arrangementShow('session');
				await shot('session');
				const landed = await until(() => api.arrangement().jumps.some((jump) => jump.state === 'landed' && jump.section === target), 10000);
				await sleep(1500);
				const jump = api.arrangement().jumps.find((j) => j.state === 'queued' && j.section === target);
				const clockAfter = api.controls()?.clock?.cycle;
				const section = /@(\d+(?:\.\d+)?)\+(\d+(?:\.\d+)?)$/.exec(api.arrangement().sections[target] ?? '');
				const start = section ? Number(section[1]) : undefined;
				const length = section ? Number(section[2]) : undefined;
				const landedState = await api.arrangementShow('session');
				results.launch = {
					clockBefore,
					queued,
					queuedScene: queuedState?.queued,
					jump,
					// The bar line it waited for is the next one, or the one after when the scheduler had already queried past it.
					nextBar: jump !== undefined && clockBefore !== undefined && jump.at > clockBefore && jump.at - clockBefore <= 2.5,
					landed,
					clockAfter,
					inSection: clockAfter !== undefined && start !== undefined && length !== undefined && clockAfter >= start && clockAfter < start + length,
					playingScene: landedState?.playingScene,
				};
				await shot('session-landed');

				// One cell: the first part loops scene 1 from the next bar, the others follow the song; the same cell stops
				// it; a scene launch clears the launches.
				api.arrangementMessage({ type: 'launchClip', chain: 0, section: 1 });
				const launched = await until(() => api.arrangement().launches.some((l) => l.section === 1), 5000);
				const launchedState = await api.arrangementShow('session');
				await shot('session-clip');
				api.arrangementMessage({ type: 'launchClip', chain: 0 });
				const stopped = await until(() => api.arrangement().launches.some((l) => l.section === undefined), 5000);
				api.arrangementMessage({ type: 'launch', section: 0 });
				const cleared = await until(() => api.arrangement().launches.length === 0, 5000);
				results.clipLaunch = { launched, stopped, cleared, launches: api.arrangement().launches, healthy: launchedState?.mode === 'session' };
				await api.arrangementShow('arrangement');
			} catch (error) {
				results.error = String(error);
			} finally {
				await vscode.commands.executeCommand('strdltn.stop');
				const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === video.toString());
				await vscode.window.tabGroups.close(open, true);
				await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
				await sleep(800);
				// The next steps want the demo's code in its tab, and the demo playing again.
				await vscode.commands.executeCommand('strdltn.view.strudel');
				await vscode.commands.executeCommand('strdltn.play');
				await sleep(2000);
			}
			save();
		}

		// 2a3h. Clip editors (DAW-11): a small song with a melody part and a drum part. The piano roll and the step
		// sequencer open through the API as their gutter buttons open them (a popup over the song tab), an edit goes in through each as their page
		// sends it, and we record the line after each write, that the song still plays without an error, and pictures.
		{
			const results: Record<string, unknown> = {};
			steps.clips = results;
			const file = vscode.Uri.joinPath(folder, 'zz-clip-test.strudel');
			const song = ['setcpm(120/4)', 'const SCALE = "c:major"', '$lead: note("c3 e3 g3 b3").s("sawtooth").lpf(1200).gain(.5)', '$drums: s("bd*4, ~ sd ~ sd")', ''].join('\n');
			const lineOf = async (label: string) => (await textLf(file)).split('\n').find((line) => line.startsWith(`${label}:`));
			const clip = (label: string) => api.clips().find((c) => c.label === label);
			const healthy = () => {
				const s = session('editor', file);
				return { started: s?.started, error: s?.error, problems: problems('editor', file).slice(-5) };
			};
			try {
				await vscode.commands.executeCommand('strdltn.stop');
				await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(song));
				await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
				await until(() => has('editor', file, 'local samples'), 30000);
				await vscode.commands.executeCommand('strdltn.play');
				await until(() => !!session('editor', file)?.started, 20000);
				await sleep(1500);

				results.leadOpened = await api.clipOpen(file, '$lead');
				// The tab asks the engine what the part plays; the answer comes with the next model.
				await until(() => (clip('$lead')?.model?.played?.length ?? 0) > 0, 8000);
				const lead = clip('$lead');
				results.lead = { visible: lead?.visible, editable: lead?.model?.editable, reason: lead?.model?.reason, notes: lead?.model?.melody?.notes.length, played: lead?.model?.played?.length, cycles: lead?.model?.cycles };
				await shot('pianoroll');
				// Shorten b3 to an eighth and add d4 after it: "c3 e3 g3 b3" becomes "c3@2 e3@2 g3@2 b3 d4".
				const notes = (lead?.model?.melody?.notes ?? []).map((n) => (n.pitch === 59 ? { ...n, length: 0.125 } : n));
				notes.push({ start: 0.875, length: 0.125, pitch: 62, velocity: 1, chance: 1 });
				await api.clipMessage('$lead', { type: 'notes', notes, velocity: false });
				await sleep(1500);
				results.leadLine = await lineOf('$lead');
				results.leadWrites = clip('$lead')?.writes;
				results.leadRefused = clip('$lead')?.refused;
				results.leadAfter = await api.clipShow('$lead');
				results.leadHealthy = healthy();
				await shot('pianoroll-edited');

				// Scale lock: the line to degrees of the song scale (`.scale(SCALE)`), then back to note names.
				await api.clipMessage('$lead', { type: 'scaleLock', scale: 'c:major', follow: true });
				await sleep(1500);
				results.scaleLine = await lineOf('$lead');
				results.scaleAfter = await api.clipShow('$lead');
				results.scaleHealthy = healthy();
				await shot('pianoroll-scale');
				await api.clipMessage('$lead', { type: 'scaleLock' });
				await sleep(1000);
				results.unscaleLine = await lineOf('$lead');
				results.scaleRefused = clip('$lead')?.refused;

				results.drumsOpened = await api.clipOpen(file, '$drums');
				await until(() => (clip('$drums')?.model?.played?.length ?? 0) > 0, 8000);
				const drums = clip('$drums')?.model?.drums;
				// `groups`: every drum part of the song, as the step sequencer shows them together.
				results.drums = { rows: drums?.rows.map((r) => r.sound), steps: drums?.steps, played: clip('$drums')?.model?.played?.length, groups: clip('$drums')?.model?.groups?.map((g) => g.label) };
				if (drums) {
					// The snare on step 15 too, then the kick as an Euclid ring of 3 over 8 turned by 2.
					await api.clipMessage('$drums', { type: 'drums', drums: toggleStep(drums, 1, 14) });
					await sleep(800);
					results.drumsToggled = await lineOf('$drums');
					const now = clip('$drums')?.model?.drums;
					if (now) await api.clipMessage('$drums', { type: 'drums', drums: setEuclid(now, 0, 3, 8, 2) });
					await sleep(1500);
					results.drumsEuclid = await lineOf('$drums');
				}
				results.drumsWrites = clip('$drums')?.writes;
				results.drumsRefused = clip('$drums')?.refused;
				results.drumsAfter = await api.clipShow('$drums');
				results.drumsHealthy = healthy();
				await shot('stepsequencer');
			} catch (error) {
				results.error = String(error);
			} finally {
				api.clipCloseAll();
				await vscode.commands.executeCommand('strdltn.stop');
				const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
				await vscode.window.tabGroups.close(open, true);
				await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
				await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
				await sleep(800);
				await vscode.commands.executeCommand('strdltn.play');
				await sleep(2000);
			}
			save();
		}

		// 2a3h2. Several clips per part (step 5 of the redesign): a plain part turned into clip form by its first gesture in
		// the Arrangement, a run moved, a clip added with no run and launched from the Session. We record the line after each
		// write, the runs the view draws, the launch, and that the song still plays without an error.
		{
			const results: Record<string, unknown> = {};
			steps.partClips = results;
			const file = vscode.Uri.joinPath(folder, 'zz-part-clips.strudel');
			const song = ['setcpm(120/4)', '// @length 8', '$bass: note("c2 eb2 g2 bb2").s("sawtooth").lpf(800).gain(.5)', '$drums: s("bd*4, hh*8")', ''].join('\n');
			const text = async () => (await textLf(file)).split('\n').filter((line) => /^(const BASS|\$bass)/.test(line));
			const healthy = () => {
				const s = session('editor', file);
				return { started: s?.started, error: s?.error, problems: problems('editor', file).slice(-5) };
			};
			const gesture = async (gesture: ClipGesture) => {
				api.arrangementMessage({ type: 'clipEdit', chain: 0, gesture });
				await sleep(1500);
				return text();
			};
			try {
				await vscode.commands.executeCommand('strdltn.stop');
				await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(song));
				await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
				await until(() => has('editor', file, 'local samples'), 30000);
				await vscode.commands.executeCommand('strdltn.play');
				await until(() => !!session('editor', file)?.started, 20000);
				await api.arrangementShow('arrangement');
				await sleep(1500);
				results.converted = await gesture({ op: 'delete', start: 4, bars: 4 });
				results.moved = await gesture({ op: 'move', start: 0, bars: 4, to: 2 });
				results.added = await gesture({ op: 'add', text: 'g2 bb2 c3 bb2' });
				results.lane = api.arrangement().lanes.find((lane) => lane.chain === '$bass');
				results.afterEdits = healthy();
				await shot('arrangement-clips');
				results.session = await api.arrangementShow('session');
				api.arrangementMessage({ type: 'launchClip', chain: 0, clip: 'B' });
				results.launched = await until(() => api.arrangement().launches.some((l) => l.clip === 'B'), 8000);
				await sleep(2000);
				results.launches = api.arrangement().launches;
				results.bassLevel = api.mixer().meterPeaks['$bass'];
				results.afterLaunch = healthy();
				await shot('session-clips');
			} catch (error) {
				results.error = String(error);
			} finally {
				await vscode.commands.executeCommand('strdltn.stop');
				const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
				await vscode.window.tabGroups.close(open, true);
				await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
				await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
				await sleep(800);
				await vscode.commands.executeCommand('strdltn.play');
				await sleep(2000);
			}
			save();
		}

		// 2a3i. MIDI clips (#17, #18): a small song with a melody part and a drum part. Render to .mid of the whole song
		// (while stopped: the engine evaluates without playing) and of one part, read back with our SMF reader; then a
		// recording into each clip, with note ons injected through the MIDI bridge as a MIDI input would send them
		// (`midiInject`), and we record the lines after the writes and that the song still plays without an error.
		{
			const results: Record<string, unknown> = {};
			steps.midiClips = results;
			const file = vscode.Uri.joinPath(folder, 'zz-midi-test.strudel');
			const mids = [vscode.Uri.joinPath(folder, 'zz-midi-test.mid'), vscode.Uri.joinPath(folder, 'zz-midi-test.lead.mid')];
			const song = ['setcps(0.5)', '$lead: note("c3 e3 g3 b3").s("sawtooth").lpf(1200).gain(.5)', '$drums: s("bd*4, ~ sd ~ sd")', ''].join('\n');
			const lineOf = async (label: string) => (await textLf(file)).split('\n').find((line) => line.startsWith(`${label}:`));
			const clip = (label: string) => api.clips().find((c) => c.label === label);
			const healthy = () => {
				const s = session('editor', file);
				return { started: s?.started, error: s?.error, problems: problems('editor', file).slice(-5) };
			};
			const inspect = async (uri: vscode.Uri) => {
				try {
					const bytes = await vscode.workspace.fs.readFile(uri);
					const smf = readSmf(bytes);
					return { bytes: bytes.length, header: [...bytes.slice(0, 14)], format: smf.format, ppq: smf.ppq, tracks: smf.tracks.map((t) => ({ name: t.name, noteOns: t.noteOns })) };
				} catch (error) {
					return { error: String(error) };
				}
			};
			/** Waits, in short steps, until the recording of `label` hears cycle `target`. */
			const heardAt = async (label: string, target: number) => {
				const end = Date.now() + 6000;
				while (Date.now() < end) {
					const r = clip(label)?.record;
					if (!r || r.phase === 'off' || (r.now ?? -1) >= target) return r?.now;
					await sleep(15);
				}
				return undefined;
			};
			/** Arms the recording of `label`, plays `notes` ([cycle in the recording, pitch]) into it, and waits for the write. */
			const recordInto = async (label: string, overdub: boolean, snap: number, notes: [number, number][]) => {
				const out: Record<string, unknown> = {};
				await api.browserMessage({ type: 'overdub', on: overdub });
				await api.browserMessage({ type: 'recordInput', input: 'all' });
				await api.clipMessage(label, { type: 'record', on: true, snap });
				out.armed = clip(label)?.record.phase;
				// In short steps: the first note is due a sixteenth after the recording starts.
				const armedUntil = Date.now() + 15000;
				while (clip(label)?.record.phase !== 'recording' && clip(label)?.record.phase !== 'off' && Date.now() < armedUntil) await sleep(15);
				out.recording = clip(label)?.record.phase === 'recording';
				const r = clip(label)?.record;
				out.window = { start: r?.start, end: r?.end };
				const sent: number[] = [];
				for (const [at, pitch] of notes) {
					const heard = await heardAt(label, (r?.start ?? 0) + at);
					if (heard !== undefined) sent.push(Math.round(heard * 1000) / 1000);
					api.midiInject('strdltn test', [0x90, pitch, 100]);
					await sleep(120);
					api.midiInject('strdltn test', [0x80, pitch, 0]);
				}
				out.sentAt = sent;
				out.heard = (clip(label)?.record.notes.length ?? 0) + (clip(label)?.record.hits.length ?? 0);
				out.ended = await until(() => clip(label)?.record.phase === 'off', 10000);
				await sleep(1200);
				out.result = clip(label)?.record.result;
				out.line = await lineOf(label);
				out.writes = clip(label)?.writes;
				out.refused = clip(label)?.refused;
				return out;
			};
			try {
				await vscode.commands.executeCommand('strdltn.stop');
				await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(song));
				await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
				await until(() => has('editor', file, 'local samples'), 30000);

				// The whole song, 4 bars: 16 lead notes, 24 drum hits. Then the lead alone, 2 bars: 8 notes.
				results.song = await api.midiRender(file, undefined, 4);
				results.songFile = await inspect(mids[0]);
				results.part = await api.midiRender(file, '$lead', 2);
				results.partFile = await inspect(mids[1]);

				await vscode.commands.executeCommand('strdltn.play');
				await until(() => !!session('editor', file)?.started, 20000);
				await sleep(1500);
				results.leadOpened = await api.clipOpen(file, '$lead');
				// d4 f4 a4 c5, one on each beat of the recorded bar: replaces "c3 e3 g3 b3".
				results.lead = await recordInto('$lead', false, 4, [
					[0.02, 62],
					[0.27, 65],
					[0.52, 69],
					[0.77, 72],
				]);
				results.drumsOpened = await api.clipOpen(file, '$drums');
				// Overdub: a kick on the second sixteenth and a snare on the last one, added to "bd*4, ~ sd ~ sd".
				results.drums = await recordInto('$drums', true, 16, [
					[0.0625, 36],
					[0.9375, 38],
				]);
				results.healthy = healthy();
				await shot('clip-recorded');
			} catch (error) {
				results.error = String(error);
			} finally {
				api.clipCloseAll();
				await vscode.commands.executeCommand('strdltn.stop');
				const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
				await vscode.window.tabGroups.close(open, true);
				for (const uri of [file, ...mids]) await vscode.workspace.fs.delete(uri).then(undefined, () => undefined);
				await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
				await sleep(800);
				await vscode.commands.executeCommand('strdltn.play');
				await sleep(2000);
			}
			save();
		}

		// 2a3j. Automation (DAW-9): a small song whose drums play through `const VOL = slider(...)`. Record Automation is
		// armed through the API, the slider is moved through the path of the Faders view (`mixerSlider`) for about two
		// cycles, and when Record goes off the take is written into the song as an `arrange()` curve in place of VOL
		// (`/*auto VOL*/`). We record the line written, that the engine plays it without an error, that a move by hand
		// turns the curve off (`/*auto off`), that Re-enable writes it back, and what the Arrangement view draws. No
		// side file may appear.
		{
			const results: Record<string, unknown> = {};
			steps.automation = results;
			const file = vscode.Uri.joinPath(folder, 'zz-auto-test.strudel');
			const json = vscode.Uri.joinPath(folder, 'zz-auto-test.arrangement.json');
			const exists = (uri: vscode.Uri) => vscode.workspace.fs.stat(uri).then(() => true, () => false);
			const song = ['setcps(0.5)', 'const VOL = slider(0.5, 0, 1)', '$drums: s("bd*4, hh*8").gain(VOL)', ''].join('\n');
			const healthy = () => {
				const s = session('editor', file);
				return { started: s?.started, error: s?.error, problems: problems('editor', file).slice(-5) };
			};
			const lane = async () => (await api.automation(file)).view.lanes.find((l) => l.key === 'VOL');
			try {
				await vscode.commands.executeCommand('strdltn.stop');
				await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(song));
				await vscode.workspace.fs.delete(json).then(undefined, () => undefined);
				await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
				await until(() => has('editor', file, 'local samples'), 30000);
				await vscode.commands.executeCommand('strdltn.play');
				await until(() => !!session('editor', file)?.started, 20000);
				await sleep(1500);

				// Record: up from 0.1 to 0.9 in 2 s (one cycle at 0.5 cps), then down to 0.3 in 1 s, then held 1 s.
				api.automationRecord(true);
				results.armed = api.controls()?.automation;
				const startClock = api.controls()?.clock;
				const moves: number[] = [];
				for (let i = 0; i <= 20; i++) {
					const value = Math.round((0.1 + (0.8 * i) / 20) * 100) / 100;
					api.mixerSlider(0, String(value));
					moves.push(value);
					await sleep(100);
				}
				for (let i = 1; i <= 10; i++) {
					api.mixerSlider(0, String(Math.round((0.9 - (0.6 * i) / 10) * 100) / 100));
					await sleep(100);
				}
				await sleep(1000);
				api.automationRecord(false);
				await until(() => api.controls()?.automation?.armed === false, 3000);
				await sleep(500);
				const recorded = await api.automation(file);
				const vol = recorded.view.lanes.find((l) => l.key === 'VOL');
				results.recorded = {
					// False when the take kept nothing: no lane VOL with points, or no curve in the code.
					ok: (recorded.lanes.find((l) => l.key === 'VOL')?.points ?? 0) > 1 && recorded.code.some((line) => line.includes('/*auto VOL*/')),
					hostCounts: (({ automationLanes, automationPoints }) => ({ automationLanes, automationPoints }))(api.arrangement()),
					code: recorded.code,
					lanes: recorded.view.lanes.map((l) => ({ key: l.key, points: l.points.length, on: l.on, color: l.color })),
					first: vol?.points[0],
					last: vol?.points.at(-1),
					points: vol?.points,
					moves: moves.length + 10,
					clockAtArm: startClock && Math.round(startClock.cycle * 1000) / 1000,
					takes: recorded.takes,
					sideFile: await exists(json),
				};

				// The curve plays: the engine evaluated the written line without an error.
				await sleep(3000);
				results.playback = { ...healthy(), laneOn: (await lane())?.on };

				// A move by hand while the curve plays turns it off; Re-enable turns it on again.
				api.mixerSlider(0, '0.33');
				await sleep(1200);
				const after = await api.automation(file);
				results.override = {
					laneOn: after.view.lanes.find((l) => l.key === 'VOL')?.on,
					overridden: after.view.overridden,
					controls: api.controls()?.automation,
					overrides: after.overrides,
					code: after.code,
				};
				results.view = await api.arrangementShow('arrangement');
				await shot('automation-lane');
				api.arrangementMessage({ type: 'automationReenable' });
				await sleep(600);
				results.reenabled = { laneOn: (await lane())?.on, controls: api.controls()?.automation, code: (await api.automation(file)).code };
				results.healthy = healthy();
			} catch (error) {
				results.error = String(error);
			} finally {
				api.automationRecord(false);
				await vscode.commands.executeCommand('strdltn.stop');
				await (await vscode.workspace.openTextDocument(file)).save();
				const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
				await vscode.window.tabGroups.close(open, true);
				for (const uri of [file, json]) await vscode.workspace.fs.delete(uri).then(undefined, () => undefined);
				await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
				await sleep(800);
				await vscode.commands.executeCommand('strdltn.play');
				await sleep(2000);
			}
			save();
		}

		// 2a3k. MIDI strips, LFO drawer, macros and snapshots (DAW-5, DAW-11 LFO, UX-9) on a small song with two sliders
		// and a part that sends MIDI to "strdltn test", a port no machine has, so its notes go nowhere (`findPort` gives
		// undefined) but still pass the bridge and light the strip's LED. Through the API, as the page sends it: the MIDI
		// view's strips and cables, a cable dropped and pulled off (the line after each), an LFO applied and removed (the
		// line after each, and that the song still plays), a macro on both sliders turned, a snapshot stored, the sliders
		// moved, recalled, and a morph at 50%, each read back from the song's code. strdltn.index.json must not appear.
		{
			const results: Record<string, unknown> = {};
			steps.macros = results;
			const file = vscode.Uri.joinPath(folder, 'zz-macro-test.strudel');
			// The project file this step writes into; taken away again at the end when the workspace had none before.
			const indexFile = vscode.Uri.joinPath(folder, 'strdltn.index.json');
			const indexBefore = await vscode.workspace.fs.stat(indexFile).then(() => true, () => false);
			const song = [
				'setcps(0.5)',
				'const VOL = slider(0.5, 0, 1)',
				'const CUT = slider(1200, 200, 4000)',
				'$drums: s("bd*4, hh*8").gain(VOL)',
				'$synth: note("c3 e3 g3 b3").s("sawtooth").lpf(CUT).gain(.4).midi("strdltn test").midichan(2)',
				'',
			].join('\n');
			const lineOf = async (label: string) => (await textLf(file)).split('\n').find((line) => line.startsWith(`${label}:`));
			const healthy = () => {
				const s = session('editor', file);
				return { started: s?.started, error: s?.error, problems: problems('editor', file).slice(-5) };
			};
			const values = async () => (await api.mixerPerformance()).values;
			try {
				await vscode.commands.executeCommand('strdltn.stop');
				await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(song));
				await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
				await until(() => has('editor', file, 'local samples'), 30000);
				await until(() => api.mixer().song?.endsWith('zz-macro-test.strudel') === true && api.mixer().model?.chains.length === 2, 5000);
				await vscode.commands.executeCommand('strdltn.play');
				await until(() => !!session('editor', file)?.started, 20000);
				await sleep(2500);

				// The LFO drawer on CUT where $synth uses it, then Remove LFO.
				await api.mixerLfo({ slider: 1, chain: 1 }, { shape: 'sine', period: 4, min: 300, max: 3000 });
				await sleep(1500);
				results.lfoOn = { line: await lineOf('$synth'), lfos: api.mixerLfos().lfos, healthy: healthy() };
				await api.mixerLfo({ lfo: 0 });
				await sleep(1500);
				results.lfoOff = { line: await lineOf('$synth'), lfos: api.mixerLfos().lfos.length, healthy: healthy() };

				// Macro 1 on VOL and on CUT turned the other way, renamed BUILDUP, then turned to a quarter. All of it is
				// code: the macro is a slider constant, VOL and CUT read it through `.range()` where the parts used them.
				// The Faders view in front, for the macro bar.
				await api.mixerShow([]);
				const index = async (key: string) => (await api.mixerPerformance()).keys.indexOf(key);
				await api.mixerMacro(0, { map: await index('VOL') });
				await api.mixerMacro(0, { map: await index('CUT') });
				await api.mixerMacro(0, { key: 'CUT', min: 4000, max: 200 });
				await api.mixerMacro(0, { name: 'BUILDUP' });
				await sleep(800);
				await api.mixerMacro(0, { value: 0.25 });
				await sleep(1200);
				const turned = await api.mixerPerformance();
				results.macro = { macro: turned.macros[0], buildup: turned.values.BUILDUP, code: turned.code, healthy: healthy() };
				results.macroBar = (await api.mixerShow([]))?.macros;
				await shot('mixer-macros');
				// The mappings off: VOL and CUT come back where they were.
				await api.mixerMacro(0, { key: 'VOL', remove: true });
				await api.mixerMacro(0, { key: 'CUT', remove: true });
				await sleep(600);
				results.unmapped = { drums: await lineOf('$drums'), synth: await lineOf('$synth'), mappings: (await api.mixerPerformance()).macros[0].mappings.length };

				// Snapshot 1 with VOL 0.2 and CUT 800 as a `// @snapshot` line; the sliders moved; recalled; moved again;
				// morph 50%: VOL 0.5, CUT 1900.
				const vol = await index('VOL');
				const cut = await index('CUT');
				api.mixerSlider(vol, '0.2');
				api.mixerSlider(cut, '800');
				await sleep(800);
				await api.mixerSnapshot(0, 'store');
				api.mixerSlider(vol, '0.8');
				api.mixerSlider(cut, '3000');
				await sleep(800);
				results.beforeRecall = await values();
				await api.mixerSnapshot(0, 'recall');
				await sleep(1000);
				results.recalled = await values();
				api.mixerSlider(vol, '0.8');
				api.mixerSlider(cut, '3000');
				await sleep(800);
				api.mixerMorph(0, 0.5);
				await sleep(1000);
				results.morphed = await values();
				results.code = (await api.mixerPerformance()).code;
				results.indexFileMade = !indexBefore && (await vscode.workspace.fs.stat(indexFile).then(() => true, () => false));
				results.page = api.mixerLfos().page;
				results.healthy = healthy();
			} catch (error) {
				results.error = String(error);
			} finally {
				await vscode.commands.executeCommand('strdltn.stop');
				await (await vscode.workspace.openTextDocument(file)).save();
				const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
				await vscode.window.tabGroups.close(open, true);
				await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
				await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
				await sleep(800);
				await vscode.commands.executeCommand('strdltn.play');
				await sleep(2000);
			}
			save();
		}

		// 2a3l. Batch B (UX-4, #5, UX-6 runtime) through the API, as the Browser's and the Devices view's pages send it.
		// Hot-swap: a lock on the kick of `s("bd*4").bank("RolandTR909")`, two steps down (the line each time), Escape (the
		// line back, and no Undo step left in Music Controls), again with Enter (kept, one Undo step). Songs as files: a new
		// track (the file and its starter), renamed (old name gone, new there, the editor on the new name), deleted. A Place
		// from `strdltn.browser.folders` under .strdltn/tmp (where the workspace search does not look). Firmware: `.vp()`
		// on OBERVAVE moves its parameter as the Devices view sees it, Insert slider writes the part, the store folder, and
		// `.midi("vibefm1:obervave")` reaches the copy. The cache clear runs at the end of the test (`firmwareCacheClear`),
		// so the later steps keep their downloads.
		{
			const results: Record<string, unknown> = {};
			steps.batchB = results;
			const swapFile = vscode.Uri.joinPath(folder, 'zz-hotswap-test.strudel');
			const vpFile = vscode.Uri.joinPath(folder, 'zz-vp-test.strudel');
			const placeDir = vscode.Uri.joinPath(folder, '.strdltn', 'tmp', 'zz-place');
			const closeTabs = async (uri: vscode.Uri) => {
				const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === uri.toString());
				await vscode.window.tabGroups.close(open, true).then(undefined, () => undefined);
			};
			const exists = (uri: vscode.Uri) => vscode.workspace.fs.stat(uri).then(
				() => true,
				() => false,
			);
			const made: vscode.Uri[] = [];
			try {
				await vscode.commands.executeCommand('strdltn.stop');
				// Hot-swap.
				const song = ['setcps(0.5)', '$kick: s("bd*4").bank("RolandTR909")', '$hats: s("hh*8").gain(.3)', ''].join('\n');
				await vscode.workspace.fs.writeFile(swapFile, new TextEncoder().encode(song));
				await vscode.commands.executeCommand('vscode.openWith', swapFile, EDITOR);
				await until(() => has('editor', swapFile, 'local samples'), 30000);
				await vscode.commands.executeCommand('strdltn.play');
				await until(() => !!session('editor', swapFile)?.started, 20000);
				await sleep(2000);
				const kick = song.indexOf('bd*4') + 1;
				results.lock = await api.hotSwap(swapFile, kick);
				await sleep(800);
				await shot('browser-hotswap');
				results.down1 = await api.hotSwapStep(1);
				await sleep(600);
				results.down2 = await api.hotSwapStep(1);
				await sleep(600);
				results.escape = await api.hotSwapEnd(false);
				results.lineAfterEscape = (await textLf(swapFile)).split('\n')[1];
				results.again = await api.hotSwap(swapFile, kick);
				results.againDown = await api.hotSwapStep(1);
				await sleep(600);
				results.enter = await api.hotSwapEnd(true);
				results.lineAfterEnter = (await textLf(swapFile)).split('\n')[1];
				results.swapHealthy = { started: session('editor', swapFile)?.started, error: session('editor', swapFile)?.error, problems: problems('editor', swapFile).slice(-5) };
				await vscode.commands.executeCommand('strdltn.stop');

				// Songs as files: a new track at the workspace root, renamed, then deleted.
				const track = await api.newTrack('.');
				const trackUri = track && vscode.Uri.parse(track.uri);
				if (trackUri) made.push(trackUri);
				results.newTrack = track && { path: track.path, id: track.id, text: track.text, exists: await exists(trackUri!), listed: api.files().includes(track.path ?? '') };
				await sleep(1500);
				if (track?.id) {
					const renamed = await api.songRename(track.id, 'zz-renamed-track');
					await sleep(1500);
					const renamedUri = 'uri' in renamed ? vscode.Uri.parse(renamed.uri) : undefined;
					if (renamedUri) made.push(renamedUri);
					results.rename = {
						result: renamed,
						oldGone: !(await exists(trackUri!)),
						newExists: renamedUri ? await exists(renamedUri) : false,
						listed: 'path' in renamed ? api.files().includes(renamed.path ?? '') : false,
						editorOnNewName: renamedUri ? !!session('editor', renamedUri) : false,
						tabsOnNewName: renamedUri ? tabs(renamedUri) : [],
						sessions: api.sessions().filter((s) => /zz-renamed-track|New%20Track/.test(s.uri)).map((s) => s.uri.split('/').pop()),
					};
					// The Songs menu of that row, for the picture.
					if ('path' in renamed && renamed.path) {
						await api.browserShow({ query: '', chips: [], color: undefined, place: undefined, scope: undefined, builtin: undefined, category: 'songs', group: '.' });
						results.songsMenu = await api.browserStage({ controls: true, library: false, contents: true, reference: false }, `song:${renamed.path}`, true);
						await sleep(800);
						await shot('browser-songs-menu');
						await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
						results.delete = { deleted: await api.songDelete(`song:${renamed.path}`), gone: renamedUri ? !(await exists(renamedUri)) : undefined, listed: api.files().includes(renamed.path) };
					}
				}

				// A Place: a folder the workspace search skips, through the setting (in the test profile's user settings, so the
				// music folder gets no .vscode/settings.json).
				await vscode.workspace.fs.createDirectory(placeDir);
				await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(placeDir, 'zz-place-song.strudel'), new TextEncoder().encode('$: s("bd sd")\n'));
				await vscode.workspace.getConfiguration('strdltn').update('browser.folders', ['.strdltn/tmp/zz-place'], vscode.ConfigurationTarget.Global);
				const placed = await until(() => api.files().includes('zz-place/zz-place-song.strudel'), 10000);
				results.place = { listed: placed, places: api.songPlaces(), groups: api.browserGroups('songs').filter((g) => g.startsWith('zz-place')) };
				results.placeShown = await api.browserShow({ query: '', chips: [], color: undefined, place: undefined, scope: undefined, builtin: undefined, category: 'songs', group: 'zz-place' });

				// Firmware: .vp() at 20, then at 90; the Devices view draws the copy, so its values come with the frames.
				const vpSong = (cutoff: number) =>
					[
						"firmware('https://raw.githubusercontent.com/Vibe-FM-SDK/vibe-fm-sdk/main/firmwares/obervave.wasm')",
						'setcpm(120/4)',
						`$pad: note("c3 e3 g3 c4").s("vibefm1:obervave").vp("a_cutoff", ${cutoff}).orbit(2)`,
						'$keys: note("<c5 g4>").midi("vibefm1:obervave").orbit(2)',
						'',
					].join('\n');
				await vscode.workspace.fs.writeFile(vpFile, new TextEncoder().encode(vpSong(20)));
				await vscode.commands.executeCommand('vscode.openWith', vpFile, EDITOR);
				await until(() => has('editor', vpFile, 'local samples'), 30000);
				await vscode.commands.executeCommand('strdltn.play');
				await until(() => !!session('editor', vpFile)?.started, 20000);
				await until(() => api.devices().devices.some((d) => d.id === 'obervave'), 30000);
				await vscode.commands.executeCommand('strdltn.devices.focus').then(undefined, () => undefined);
				await sleep(4000);
				results.vpAt20 = api.firmwareParam('obervave', 'a_cutoff');
				await restore(vpFile, vpSong(90));
				await vscode.commands.executeCommand('strdltn.play');
				await sleep(4000);
				results.vpAt90 = api.firmwareParam('obervave', 'a_cutoff');
				results.midiRouted = api.firmwareParam('obervave', 'a_cutoff')?.midiIn;
				results.insertSlider = await api.firmwareInsertSlider('obervave', 'a_resonance', 40);
				await sleep(1500);
				results.vpLines = (await textLf(vpFile)).split('\n');
				await shot('devices-vp');
				// What OBERVAVE read at its start, and a write through the engine's own message (OBERVAVE writes only on
				// its SAVE flow, which no API reaches): the file lands in the store folder, and a delete takes it away.
				const storeFile = vscode.Uri.joinPath(folder, '.strdltn', 'firmware-store', 'obervave', 'zz-test');
				await api.editorMessage(vpFile, { type: 'firmwareStore', firmware: 'obervave', name: 'zz-test', data: new Uint8Array([1, 2, 3]) });
				await sleep(500);
				const written = await exists(storeFile);
				await api.editorMessage(vpFile, { type: 'firmwareStore', firmware: 'obervave', name: 'zz-test', data: null });
				await sleep(500);
				results.store = { ...api.firmwareStore(), written, deleted: !(await exists(storeFile)) };
				results.vpHealthy = { started: session('editor', vpFile)?.started, error: session('editor', vpFile)?.error, problems: problems('editor', vpFile).slice(-8) };
			} catch (error) {
				results.error = String(error);
			} finally {
				await api.hotSwapEnd(true).catch(() => undefined);
				await vscode.commands.executeCommand('strdltn.stop');
				await vscode.workspace.getConfiguration('strdltn').update('browser.folders', undefined, vscode.ConfigurationTarget.Global);
				for (const uri of [swapFile, vpFile, ...made]) {
					if (!(await exists(uri))) continue;
					await (await vscode.workspace.openTextDocument(uri)).save();
					await closeTabs(uri);
					await vscode.workspace.fs.delete(uri).then(undefined, () => undefined);
				}
				await vscode.workspace.fs.delete(placeDir, { recursive: true }).then(undefined, () => undefined);
				await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
				await sleep(800);
				await vscode.commands.executeCommand('strdltn.play');
				await sleep(2000);
			}
			save();
		}

		// 2a3m. The tutorial game (#6d) through the API, as the HUD's buttons send it. Stage 1.1 opens from its starter
		// (tutorial/1-1.strudel); Verify of the starter fails (the message, the marked line, the red wash the page drew);
		// the solution goes into the file below the header comments and Verify passes (the wash goes, the score and the
		// streak go up). Next opens stage 1.2; a hint is taken; Hardcore with a par of 1 s runs out (the streak breaks, the
		// wash is red again); the solution then passes late, without the Hardcore mark and with the hint's penalty. The
		// tutorial files and the progress in globalState are taken away after.
		{
			const results: Record<string, unknown> = {};
			steps.tutorial = results;
			const tutorialDir = vscode.Uri.joinPath(folder, 'tutorial');
			const hadDir = await vscode.workspace.fs.stat(tutorialDir).then(
				() => true,
				() => false,
			);
			const [first, second] = STAGES;
			const opened: vscode.Uri[] = [];
			/** The stage's starter header with the solution under it, as a user would write it. */
			const solved = (stage: (typeof STAGES)[number]) => `${stage.starterCode.split('\n').filter((line) => line.startsWith('//') && !line.includes('TODO')).join('\n')}\n${stage.solution}\n`;
			try {
				await vscode.commands.executeCommand('strdltn.stop');
				await api.tutorialReset();
				const one = await api.tutorialOpen(first.id, true);
				const uri1 = one && vscode.Uri.parse(one.uri);
				if (!one || !uri1) throw new Error('stage 1-1 did not open');
				opened.push(uri1);
				results.opened = { path: vscode.workspace.asRelativePath(uri1), starterText: one.text === lf(first.starterCode), editor: !!session('editor', uri1) };
				results.hudDrawn = await until(() => !!api.tutorialState(uri1).view, 15000);
				const starter = await api.tutorialVerify(uri1);
				await until(() => api.tutorialState(uri1).view?.wash === 'fail', 5000);
				const failed = api.tutorialState(uri1);
				results.starter = {
					passed: starter?.passed,
					message: starter?.result.failed?.message,
					line: starter?.result.failed?.line,
					error: starter?.error,
					wash: failed.view?.wash,
					drawnMessage: failed.view?.message,
					markedLine: failed.view?.line,
					fails: failed.attempt?.fails,
				};
				await shot('tutorial-fail');
				const scoreBefore = failed.progress.score;
				await restore(uri1, solved(first));
				const pass = await api.tutorialVerify(uri1);
				await until(() => api.tutorialState(uri1).view?.wash !== 'fail', 5000);
				const passed = api.tutorialState(uri1);
				results.solution = {
					passed: pass?.passed,
					failed: pass?.result.failed?.message,
					points: pass?.points,
					scoreBefore,
					scoreAfter: passed.progress.score,
					streak: passed.progress.streak,
					stage: passed.progress.stages[first.id],
					wash: passed.view?.wash,
					sfx: passed.view?.sfx,
					next: passed.hud?.next,
				};
				await shot('tutorial-pass');

				// Next, then a hint.
				await api.tutorialAction(uri1, 'next');
				const uri2 = vscode.Uri.joinPath(tutorialDir, `${second.id}.strudel`);
				opened.push(uri2);
				results.nextOpened = await until(() => has('editor', uri2, 'local samples'), 30000);
				await until(() => !!api.tutorialState(uri2).view, 10000);
				const hinted = await api.tutorialAction(uri2, 'hint');
				results.hint = { hints: hinted.attempt?.hints, shown: hinted.hud?.hints, left: hinted.hud?.hintsLeft };

				// Hardcore with a par of 1 s: it runs out.
				const streakBefore = api.tutorialState(uri2).progress.streak;
				api.tutorialHardcore(true, 1, uri2);
				await sleep(2500);
				const late = api.tutorialState(uri2);
				results.hardcore = {
					streakBefore,
					streakAfter: late.progress.streak,
					hardcoreStreak: late.progress.hardcoreStreak,
					timedOut: late.attempt?.timedOut,
					wash: late.view?.wash,
					message: late.view?.message,
					sfx: late.view?.sfx,
				};
				await shot('tutorial-timeout');

				// The solution after the time ran out: a pass without the Hardcore mark, with the hint's penalty.
				await restore(uri2, solved(second));
				const after = await api.tutorialVerify(uri2);
				const end = api.tutorialState(uri2);
				results.latePass = { passed: after?.passed, points: after?.points, stage: end.progress.stages[second.id], score: end.progress.score, streak: end.progress.streak };
				results.browserRows = api.browserFind({ category: 'tutorial' }).length;
				results.healthy = { problems: [...problems('editor', uri1).slice(-5), ...problems('editor', uri2).slice(-5)] };
			} catch (error) {
				results.error = String(error);
			} finally {
				api.tutorialHardcore(false, 0);
				await api.tutorialReset();
				results.progressAfterReset = api.tutorialState().progress.score;
				await vscode.commands.executeCommand('strdltn.stop');
				for (const uri of opened) {
					const exists = await vscode.workspace.fs.stat(uri).then(
						() => true,
						() => false,
					);
					if (!exists) continue;
					await (await vscode.workspace.openTextDocument(uri)).save();
					const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === uri.toString());
					await vscode.window.tabGroups.close(open, true).then(undefined, () => undefined);
					await vscode.workspace.fs.delete(uri).then(undefined, () => undefined);
				}
				if (!hadDir) await vscode.workspace.fs.delete(tutorialDir, { recursive: true }).then(undefined, () => undefined);
				await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
				await sleep(800);
				await vscode.commands.executeCommand('strdltn.play');
				await sleep(2000);
			}
			save();
		}

		// 2a3n. The Rack, the filter curve and stacks (UX-7, UX-8, #6b) through the API, as the Devices view's and the
		// Faders view's pages send it, on a small song with a lead part and a part made of stack(). The Rack's cards in
		// order; then, with the lead's line and the song's health after each: a knob on a literal (lpf), Pin as slider (lpq),
		// a bypass of the Delay on and off, Add effect (rev), a reorder of the pattern FX (rev before fast). The filter
		// curve's dB at the cutoff as the host and the page compute it; spectrum frames while the curve is shown; the
		// stack's group strip with its members, unfolded, and a member muted and unmuted. Pictures rack and mixer-stack.
		{
			const results: Record<string, unknown> = {};
			steps.rack = results;
			const file = vscode.Uri.joinPath(folder, 'zz-rack-test.strudel');
			const song = [
				'setcps(0.5)',
				'$lead: note("c3 e3 g3 b3").s("sawtooth").fast(2).lpf(800).lpq(4).room(.3).delay(.4).delaytime(.25)',
				'$grp: stack(s("bd*4"), s("hh*8"))',
				'',
			].join('\n');
			const lineOf = async (label: string) => (await textLf(file)).split('\n').find((line) => line.startsWith(`${label}:`));
			const healthy = () => {
				const s = session('editor', file);
				return { started: s?.started, error: s?.error, problems: problems('editor', file).slice(-5) };
			};
			/** A write of the Rack, the lead's line after it, and whether the song still plays without error 1.5 s later. */
			const step = async (write: Promise<unknown>) => {
				const result = await write;
				await sleep(1500);
				return { result, line: await lineOf('$lead'), healthy: healthy() };
			};
			try {
				await vscode.commands.executeCommand('strdltn.stop');
				await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(song));
				await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
				await until(() => has('editor', file, 'local samples'), 30000);
				await until(() => api.mixer().song?.endsWith('zz-rack-test.strudel') === true && api.mixer().model?.chains.length === 2, 5000);
				await vscode.commands.executeCommand('strdltn.play');
				await until(() => !!session('editor', file)?.started, 20000);
				await sleep(2000);

				// The Rack of $lead in the Devices view: the cards in order, and what the page drew.
				await vscode.commands.executeCommand('strdltn.devices.focus').then(undefined, () => undefined);
				await api.rackSelect(file.toString(), '$lead');
				await until(() => (api.rackPage()?.cards.length ?? 0) > 0 && api.rackPage()?.part === 'lead', 8000);
				const first = api.rack();
				results.cards = first.rack?.cards.map((c) => `${c.id}:${c.title}${c.bypassed ? ' (bypassed)' : ''} [${c.params.map((p) => `${p.name}=${p.kind}${p.value === undefined ? '' : ` ${p.value}`}`).join(', ')}]`);
				results.pageCards = api.rackPage()?.cards;

				// The filter curve: the host's numbers, then frames of the part's spectrum while the page shows it.
				results.curve = { atCutoff: api.rackCurve().atCutoff, points: api.rackCurve().points.length, page: api.rackPage()?.curve };
				const asked = await until(() => api.rack().spectrum.frames > 5, 6000);
				results.spectrum = { askedByPage: asked, ...api.rack().spectrum, page: { frames: api.rackPage()?.spectrumFrames, nonzero: api.rackPage()?.spectrumNonzero } };
				if (!asked) {
					api.rackSpectrum(true);
					await sleep(3000);
					results.spectrumForced = api.rack().spectrum;
				}
				await shot('rack');

				// Every Rack ends on a live scope, and a selection over both parts shows a Rack for each.
				// Then back to $lead alone for the writes.
				results.scope = { drawn: await until(() => (api.rackPage()?.scopeFrames ?? 0) > 0, 6000), frames: api.rackPage()?.scopeFrames };
				const whole = await textLf(file);
				const both = await api.rackSelectRange(file.toString(), whole.indexOf('$lead'), whole.indexOf('$grp') + 4);
				await until(() => api.devices().state?.racks === 2, 5000);
				results.stacked = { host: both.racks, page: api.devices().state?.racks };
				await shot('rack-stacked');
				await api.rackSelect(file.toString(), '$lead');
				await until(() => api.devices().state?.racks === 1, 5000);

				// The writes, each one edit, each heard where it plays.
				results.knob = await step(api.rackKnob('lpf', 'lpf', 1200));
				results.pin = await step(api.rackPin('lpf', 'lpq'));
				results.bypassOn = await step(api.rackBypass('delay'));
				results.bypassOff = await step(api.rackBypass('delay~0'));
				results.add = await step(api.rackAdd('rev'));
				results.reorder = await step(api.rackOrder(['p1', 'p0']));
				results.cardsAfter = api.rack().rack?.cards.map((c) => c.id);
				results.curveAfter = api.rackCurve().atCutoff;
				await shot('rack-curve');

				// The stack part in the Faders view: its group, unfolded, its members, a member muted and back.
				await vscode.commands.executeCommand('strdltn.mixer.focus').then(undefined, () => undefined);
				results.stacks = await api.mixerGroups(['grp']);
				await shot('mixer-stack');
				await api.mixerMember(1, 'mute');
				await sleep(1500);
				results.memberMuted = { line: await lineOf('$grp'), page: api.mixerStacks().page, healthy: healthy() };
				await api.mixerMember(1, 'mute');
				await sleep(1500);
				results.memberUnmuted = { line: await lineOf('$grp'), healthy: healthy() };
				results.healthy = healthy();
			} catch (error) {
				results.error = String(error);
			} finally {
				api.rackSpectrum(false);
				await api.mixerGroups([]).catch(() => undefined);
				await vscode.commands.executeCommand('strdltn.stop');
				await (await vscode.workspace.openTextDocument(file)).save();
				const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
				await vscode.window.tabGroups.close(open, true);
				await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
				await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
				await sleep(800);
				await vscode.commands.executeCommand('strdltn.play');
				await sleep(2000);
			}
			save();
		}

		// 2a4. Clicking and typing in the Strudel editor with real input, while a song plays.
		// Each case says where the click put the cursor, whether the document is the text
		// we expected, and whether the editor holds the same text as the document. Text
		// was seen corrupted, and clicks that did not move the cursor.
		steps.typing = await typingCases('\n');
		steps.typingCrlf = await typingCases('\r\n');
		save();

		// 2b. The Browser: the engine's own list, preview and insert.
		const demoText = await text(demo);
		steps.soundsArrived = await until(() => api.sounds().length > 50, 40000);
		steps.browserCounts = api.browserCounts();
		// The list is written to a file 2 seconds after it settles, for the next start.
		await sleep(2500);
		steps.rememberedSounds = await api.rememberedSounds();
		const pick = (test: (s: { name: string; type: string; tag?: string; count: number }) => boolean) => api.sounds().find(test);
		const picks = {
			local: pick((s) => s.tag === 'local'),
			sample: pick((s) => s.name === 'bd'),
			drumMachine: pick((s) => s.tag === 'drum-machines'),
			synth: pick((s) => s.name === 'sawtooth'),
			soundfont: pick((s) => s.type === 'soundfont'),
		};
		steps.soundPicks = Object.fromEntries(Object.entries(picks).map(([key, s]) => [key, s && `${s.name} (${s.type}, ${s.count})`]));
		await vscode.commands.executeCommand('strdltn.browser.focus');
		await vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar');
		await vscode.commands.executeCommand('notifications.clearAll');
		steps.drumBanks = api.browserGroups('drums').length;
		steps.previewSoundsOn = api.previewSounds();
		steps.snippetDetails = api.snippetDetails().slice(0, 3);
		// The songs: every folder with .strudel files, and nothing else.
		steps.files = api.files().length;
		steps.songFolders = api.browserGroups('songs');
		steps.filesByFolder = Object.fromEntries(
			[...new Set(api.files().map((path) => path.split('/').slice(0, -1).join('/') || '.'))].map((folder) => [
				folder,
				api.files().filter((path) => (path.split('/').slice(0, -1).join('/') || '.') === folder).length,
			]),
		);
		// What the Browser shows for a few filters, as the webview reports it, and the same
		// filters worked out in the host.
		const everything = { query: '', chips: [], color: undefined, place: undefined, scope: undefined };
		steps.browserAll = await api.browserShow({ ...everything, category: 'all' });
		await sleep(800);
		await shot('browser');
		// A group picked in the Library tree: Contents shows that subset alone.
		steps.browserSongs = await api.browserShow({ ...everything, category: 'songs', group: 'examples' });
		await sleep(800);
		await shot('files-view');
		const tr909 = api.browserGroups('drums').find((bank) => /^rolandtr909$/i.test(bank));
		steps.browserDrums = await api.browserShow({ ...everything, category: 'drums', group: tr909 });
		await sleep(800);
		await shot('sounds-view');
		steps.browserSearch = await api.browserShow({ ...everything, category: 'all', query: '909 bd' });
		steps.browserSearchHost = api.browserFind({ category: 'all', query: '909 bd' }).slice(0, 5);
		steps.browserChips = await api.browserShow({ ...everything, category: 'drums', chips: ['Drums/Kick', 'Maker/Roland'] });
		// The tags live in the Filter popup; only the picked ones show as pills under the colors.
		steps.browserFilterPopup = await api.browserFilterPopup(true);
		await shot('browser-filter');
		steps.browserFilterClosed = await api.browserFilterPopup(false);
		await shot('browser-filter-picked');
		await sleep(800);
		await shot('browser-chips');
		steps.browserFunctions = await api.browserShow({ ...everything, category: 'functions', query: 'lpf' });
		await sleep(800);
		await shot('reference');
		// One search over every view: lpf finds functions, snippets and songs together.
		steps.browserSearchAll = await api.browserShow({ ...everything, category: 'all', query: 'lpf' });
		await sleep(500);
		await shot('browser-global');
		// "All" of the Library: sounds only, so lpf finds nothing there.
		steps.browserLibraryOnly = await api.browserShow({ ...everything, category: 'all', scope: 'library', query: 'lpf' });
		// "All" of the Reference.
		steps.browserReferenceOnly = await api.browserShow({ ...everything, category: 'all', scope: 'reference', query: 'filter' });
		// A color from the dots of the details pane: the project file keeps it. The file is
		// removed again when the test made it, so the template stays as it is in git.
		const indexFile = vscode.Uri.joinPath(folder, 'strdltn.index.json');
		const indexExisted = await vscode.workspace.fs.stat(indexFile).then(() => true, () => false);
		await api.browserMessage({ type: 'color', ids: ['sound:bd'], color: 1, on: true });
		steps.browserColorSaved = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(indexFile))).items?.['sound:bd'];
		steps.browserColorFilter = await api.browserShow({ ...everything, category: 'all', color: 1 });
		await sleep(800);
		await shot('browser-color');
		await api.browserMessage({ type: 'color', ids: ['sound:bd'], color: 1, on: false });
		if (!indexExisted) await vscode.workspace.fs.delete(indexFile);
		await vscode.commands.executeCommand('workbench.action.closeSidebar');
		await sleep(1200);
		await shot('editor');
		await vscode.commands.executeCommand('strdltn.browser.focus');
		const previews: Record<string, boolean> = {};
		for (const [key, sound] of Object.entries(picks)) {
			if (!sound) continue;
			await vscode.commands.executeCommand('strdltn.previewSound', { kind: 'sound', sound });
			previews[key] = await until(() => has('editor', demo, `preview: ${sound.name}:0`), 15000);
			await sleep(700);
		}
		steps.previews = previews;
		// A click on the name of a sound: heard, with preview on, and nothing is typed.
		const previewCount = (mode: string) => session(mode, demo)?.logs.filter((line) => line.includes('preview: bd:0')).length ?? 0;
		if (picks.sample) {
			const heardBefore = previewCount('editor');
			const playedBefore = api.browserPreviews().length;
			// What the Browser sends when a row is clicked with preview on. No song plays here,
			// so Results plays the sample itself, without the engine.
			await api.browserMessage({ type: 'play', id: `sound:${picks.sample.name}` });
			steps.clickSoundInStrudelEditor = {
				playedByBrowser: await until(() => api.browserPreviews().length > playedBefore, 8000),
				byBrowser: api.browserPreviews().slice(playedBefore),
				byEngine: previewCount('editor') > heardBefore,
				typedNothing: (await text(demo)) === demoText,
			};
			// A plain wave is made in the page too.
			const wavesBefore = api.browserPreviews().length;
			await api.browserMessage({ type: 'play', id: 'sound:sawtooth' });
			steps.previewWaveByBrowser = (await until(() => api.browserPreviews().length > wavesBefore, 5000)) && api.browserPreviews().slice(wavesBefore);
		}
		if (picks.soundfont) {
			await vscode.commands.executeCommand('strdltn.insertSound', { kind: 'sound', sound: picks.soundfont });
			steps.insertSoundInStrudelEditor = await until(() => false, 1500).then(async () => (await text(demo)).includes(picks.soundfont!.name));
			await restore(demo, demoText);
			// The same through the insert button of a row in the Browser, and the .bank() button of a heading.
			await api.browserMessage({ type: 'insert', id: `sound:${picks.soundfont.name}` });
			await sleep(1000);
			steps.browserInsertSoundAtCursor = (await text(demo)).includes(picks.soundfont.name);
			// A soundfont needs a note: insert types the code that plays it.
			steps.browserInsertSoundAsCode = (await text(demo)).includes(`note("c3").s("${picks.soundfont.name}")`);
			await restore(demo, demoText);
			await api.browserMessage({ type: 'insertText', text: '.bank("RolandTR909")' });
			await sleep(1000);
			steps.browserInsertBankAtCursor = (await text(demo)).length === demoText.length + '.bank("RolandTR909")'.length;
			await restore(demo, demoText);
		}
		steps.soundProblems = problems('editor', demo);
		save();

		// 2c. A new folder of samples shows up without a reload.
		const zap = vscode.Uri.joinPath(folder, 'samples', 'zap-test');
		try {
			await vscode.workspace.fs.copy(vscode.Uri.joinPath(folder, 'samples', 'blip'), zap, { overwrite: true });
			steps.newSampleFolderSeen = await until(() => api.sounds().some((s) => s.name === 'zap-test'), 20000);
		} finally {
			await vscode.workspace.fs.delete(zap, { recursive: true }).then(undefined, () => undefined);
		}
		save();

		// 2d. Two songs play. Stop is for the one in front, then for the one that still
		// plays in the other tab. Stop all is for both.
		const second = vscode.Uri.joinPath(folder, 'examples', '01-chords-and-bass.strudel');
		const playing = () => [session('editor', demo)?.started, session('editor', second)?.started];
		await vscode.commands.executeCommand('vscode.openWith', second, EDITOR);
		await until(() => has('editor', second, 'local samples'), 30000);
		await vscode.commands.executeCommand('strdltn.play');
		await until(() => has('editor', second, 'report:'), 30000);
		await sleep(1000);
		steps.twoSongsPlaying = playing();
		steps.statusSecondSong = api.status()?.text;
		await vscode.commands.executeCommand('strdltn.stop');
		await sleep(500);
		steps.afterStopInFront = playing();
		const plain = await vscode.workspace.openTextDocument({ content: 'not a song', language: 'plaintext' });
		await vscode.window.showTextDocument(plain);
		await sleep(500);
		steps.statusInAnotherTab = api.status()?.text;
		await vscode.commands.executeCommand('strdltn.stop');
		await sleep(500);
		steps.afterStopElsewhere = playing();
		steps.statusNothingPlays = api.status()?.text ?? 'hidden';
		await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
		await vscode.commands.executeCommand('vscode.openWith', second, EDITOR);
		await vscode.commands.executeCommand('strdltn.play');
		await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
		await vscode.commands.executeCommand('strdltn.play');
		await until(() => playing().every(Boolean), 10000);
		steps.twoSongsPlayingAgain = playing();
		await vscode.commands.executeCommand('strdltn.stopAll');
		await sleep(500);
		steps.afterStopAll = playing();
		await vscode.commands.executeCommand('vscode.openWith', second, EDITOR);
		await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
		await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
		await vscode.commands.executeCommand('strdltn.play');
		await until(() => !!session('editor', demo)?.started, 10000);
		save();

		// 3. Hide the editor tab for a while. The engine should survive.
		const other = await vscode.workspace.openTextDocument({ content: 'hidden tab test', language: 'plaintext' });
		await vscode.window.showTextDocument(other);
		await sleep(process.env.VSTRUDEL_TEST_QUICK === '1' ? 1000 : 6000);
		steps.editorStartedWhileHidden = session('editor', demo)?.started;
		steps.editorSessionAliveWhileHidden = !!session('editor', demo);
		await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
		await vscode.commands.executeCommand('strdltn.stop');
		await sleep(500);
		steps.editorStartedAfterStop = session('editor', demo)?.started;
		steps.editorProblems = problems('editor', demo);
		save();

		// 4. Switch to the native editor.
		await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
		await sleep(500);
		let before = Date.now();
		await vscode.commands.executeCommand('strdltn.toggleMode');
		steps.toggleToNativeMs = Date.now() - before;
		await sleep(500);
		steps.tabsAfterToggleToNative = tabs(demo);
		steps.activeTextEditorIsDemo = vscode.window.activeTextEditor?.document.uri.toString() === demo.toString();
		steps.editorSessionGoneAfterToggle = !session('editor', demo);

		// 4b. The Snippets view, inserting into the native editor.
		steps.snippets = api.snippets();

		// 4a. A click on a sound does not type into a file that is not a Strudel file.
		const notes = await vscode.workspace.openTextDocument({ content: 'notes', language: 'markdown' });
		await vscode.window.showTextDocument(notes);
		await vscode.commands.executeCommand('strdltn.insertSound', { kind: 'sound', sound: { name: 'bd', type: 'sample', count: 1 } });
		await sleep(500);
		steps.otherFileUntouched = notes.getText() === 'notes';
		await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
		await vscode.commands.executeCommand('notifications.clearAll');
		await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(demo));
		steps.browserSnippets = await api.browserShow({ ...everything, category: 'snippets' });
		await sleep(800);
		await shot('snippets-view');
		const snippetBody = 's("[~ hh]*4").bank("RolandTR909").gain(.6)';
		const nativeBefore = await text(demo);
		const snippetUri = vscode.Uri.joinPath(folder, 'lib', 'drums', 'offbeat-hats.strudel');
		await vscode.commands.executeCommand('strdltn.insertSnippet', { uri: snippetUri, name: 'drums/offbeat-hats' });
		await sleep(700);
		steps.insertSnippetInNativeEditor = count(await text(demo), snippetBody) === count(nativeBefore, snippetBody) + 1;
		await restore(demo, nativeBefore);
		// The insert button of a snippet row in the Browser, into the native editor at its cursor.
		await api.browserMessage({ type: 'insert', id: 'snippet:drums/offbeat-hats' });
		await sleep(700);
		steps.browserInsertSnippetInNativeEditor = count(await text(demo), snippetBody) === count(nativeBefore, snippetBody) + 1;
		await restore(demo, nativeBefore);
		await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');

		// 5. Play from the native editor: a stage opens beside it.
		await vscode.commands.executeCommand('strdltn.play');
		steps.stagePlayed = await until(() => has('stage', demo, 'report:'), 40000);
		steps.stageReport = last('stage', demo, 'report:');
		// The stage plays in strdltn::Visuals, in the panel: no editor tab of its own any more.
		steps.stageInVisuals = !vscode.window.tabGroups.all.flatMap((group) => group.tabs).some((tab) => tab.label.startsWith('Stage:'));
		steps.stageNeedsClick = has('stage', demo, 'click inside the webview');
		steps.stageDock = last('stage', demo, 'dock:');
		{
			// The same click from the native editor: heard through the stage, nothing typed.
			const textBefore = await text(demo);
			const heardBefore = previewCount('stage');
			await api.browserMessage({ type: 'play', id: 'sound:bd' });
			steps.clickSoundInNativeEditor = {
				heard: await until(() => previewCount('stage') > heardBefore, 5000),
				typedNothing: (await text(demo)) === textBefore,
			};
			// The song plays, so the preview waits for the next beat and says which.
			steps.previewOnBeat = last('stage', demo, 'preview: bd:0');
		}
		// Move the first fader of the Mixer while the stage plays. The number in the code has to follow.
		const beforeSlider = await text(demo);
		api.mixerSlider(0, '0.123');
		steps.sliderWroteCode = await until(() => vscode.workspace.textDocuments.some((d) => d.uri.toString() === demo.toString() && d.getText().includes('slider(0.123,')), 5000);
		const afterSlider = await text(demo);
		steps.sliderChangedOnlyTheNumber = afterSlider.length - beforeSlider.length === '0.123'.length - (/slider\(([\d.]+),/.exec(beforeSlider)?.[1].length ?? 0);
		await restore(demo, beforeSlider);
		await vscode.commands.executeCommand('workbench.action.closeSidebar');
		await sleep(2500);
		// The stage plays in strdltn::Visuals; the Faders view comes to the front on play, so the picture asks for Visuals.
		await vscode.commands.executeCommand('strdltn.visuals.focus');
		await sleep(1500);
		await shot('stage');

		// 6. An edit to the document reaches the stage.
		const document = await vscode.workspace.openTextDocument(demo);
		const marker = '// integration test edit\n';
		const insert = new vscode.WorkspaceEdit();
		insert.insert(demo, new vscode.Position(0, 0), marker);
		await vscode.workspace.applyEdit(insert);
		await sleep(500);
		await vscode.commands.executeCommand('strdltn.play');
		await sleep(3000);
		steps.documentLength = document.getText().length;
		steps.stageReportAfterEdit = last('stage', demo, 'report:');
		steps.stageProblems = problems('stage', demo);
		await vscode.commands.executeCommand('strdltn.stop');
		save();

		// 7. Switch back. The stage closes and the Strudel editor has the edit.
		await vscode.window.showTextDocument(document);
		before = Date.now();
		await vscode.commands.executeCommand('strdltn.toggleMode');
		steps.toggleToStrudelMs = Date.now() - before;
		steps.editorReloaded = await until(() => has('editor', demo, 'local samples'), 30000);
		steps.tabsAfterToggleToStrudel = tabs(demo);
		steps.stageGoneAfterToggle = !session('stage', demo);
		await vscode.commands.executeCommand('strdltn.play');
		await until(() => has('editor', demo, 'report:'), 15000);
		steps.editorReportAfterToggle = last('editor', demo, 'report:');
		await vscode.commands.executeCommand('strdltn.stop');

		// Leave the file as it was.
		const remove = new vscode.WorkspaceEdit();
		remove.delete(demo, new vscode.Range(0, 0, 1, 0));
		await vscode.workspace.applyEdit(remove);
		await sleep(500);
		steps.documentRestored = !document.getText().includes(marker.trim());
		steps.documentDirty = document.isDirty;
		save();

		// VSTRUDEL_TEST_QUICK=1 leaves out the two long parts, the pack download and the
		// play of every template file. For a change that does not touch them.
		const quick = process.env.VSTRUDEL_TEST_QUICK === '1';
		steps.quick = quick;

		// 7a. A song that loads a pack from GitHub: its sounds are listed before it has
		// played, and the pack is copied into the cache of the workspace.
		// A song of our own that loads someone's pack (the examples by other people were removed).
		const coastline = vscode.Uri.joinPath(folder, 'zz-pack-crate.strudel');
		if (!quick) {
		await vscode.workspace.fs.writeFile(coastline, new TextEncoder().encode(`samples('github:eddyflux/crate')
$: s("bd*4").bank("crate")
`));
		await vscode.commands.executeCommand('vscode.openWith', coastline, EDITOR);
		steps.packListedBeforePlay = await until(() => api.sounds().some((s) => s.tag === 'github:eddyflux/crate'), 40000);
		steps.packItems = api.browserFind({ place: 'packs' }).length;
		steps.packBanks = api.browserGroups('drums').filter((bank) => bank.startsWith('crate'));
		steps.packCached = await until(() => api.packs().some((pack) => pack.source === 'github:eddyflux/crate' && pack.complete), 180000);
		steps.packs = api.packs();
		steps.packServedFromCache = await until(() => has('editor', coastline, 'github:eddyflux/crate (cached): registered'), 20000);
		await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
		await vscode.workspace.fs.delete(coastline).then(undefined, () => undefined);

		// 7a2. A pack by its https address, and a map written in the song with a remote
		// base. The first play of the map is from the network, the next from the cache.
		// On a later run both are in the cache from the start.
		const packSong = vscode.Uri.joinPath(folder, 'zz-pack-test.strudel');
		const address = 'https://raw.githubusercontent.com/tidalcycles/uzu-drumkit/main/strudel.json';
		const base = 'github:tidalcycles/dirt-samples';
		const song = `samples('${address}')\nsamples({ zzbd: 'bd/BT0A0A7.wav' }, '${base}')\n$: s("zzbd*2")\n`;
		try {
			await vscode.workspace.fs.writeFile(packSong, new TextEncoder().encode(song));
			await vscode.commands.executeCommand('vscode.openWith', packSong, EDITOR);
			steps.httpsPackListed = await until(() => api.sounds().some((s) => s.tag === address), 40000);
			steps.httpsPackCached = await until(() => api.packs().some((pack) => pack.source === address && pack.complete), 120000);
			steps.httpsPackServedFromCache = await until(() => has('editor', packSong, `${address} (cached): registered`), 20000);
			await vscode.commands.executeCommand('strdltn.play');
			await until(() => has('editor', packSong, 'report:'), 30000);
			steps.baseFirstPlay = last('editor', packSong, `samples from ${base}`);
			steps.baseFilesCached = await until(() => api.packs().some((pack) => pack.source === base && pack.complete), 60000);
			await vscode.commands.executeCommand('strdltn.play');
			steps.baseServedFromCache = await until(() => has('editor', packSong, `samples from ${base}: cache`), 10000);
			await sleep(2000);
			steps.packSongProblems = problems('editor', packSong);
			await vscode.commands.executeCommand('strdltn.stop');
			await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
		} finally {
			await vscode.workspace.fs.delete(packSong).then(undefined, () => undefined);
		}
		steps.packs = api.packs();
		}
		steps.packCache = await api.packCache();
		save();

		// 7a3. FM-1 Synths under Plugins in the Library (Firmware Marketplace in doc/TODO.md). OBERVAVE, loaded by a song,
		// is cached and listed under Installed. The hub's list fills Available, and each firmware gets a picture of its
		// screen. The screen runs in the popup. Insert puts the line that plays OBERVAVE into a song without one, with the
		// song's firmware() line first, once. A double click on an Available one installs it into firmware/, and a song
		// plays it from there with no firmware() line.
		{
			const obervave = 'https://raw.githubusercontent.com/Vibe-FM-SDK/vibe-fm-sdk/main/firmwares/obervave.wasm';
			const loader = vscode.Uri.joinPath(folder, 'zz-firmware-load.strudel');
			const target = vscode.Uri.joinPath(folder, 'zz-firmware-insert.strudel');
			const firmwareFolder = vscode.Uri.joinPath(folder, 'firmware');
			const hadFirmwareFolder = await vscode.workspace.fs.stat(firmwareFolder).then(
				() => true,
				() => false,
			);
			const found: Record<string, unknown> = {};
			steps.firmware = found;
			let installedId: string | undefined;
			try {
				await vscode.workspace.fs.writeFile(loader, new TextEncoder().encode(`firmware('${obervave}')\n$: note("c2").s("vibefm1:obervave")\n`));
				await vscode.commands.executeCommand('vscode.openWith', loader, EDITOR);
				found.installed = await until(() => api.firmware().installed.some((fw) => fw.id === 'obervave'), 60000);
				await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
				const all = { query: '', chips: [] as string[], color: undefined, place: undefined, scope: undefined, builtin: undefined };
				await api.browserShow({ ...all, category: 'fm1' });
				found.hubListed = await until(() => api.firmware().hub > 0, 30000);
				found.hub = api.firmware().hub;
				found.hubError = api.firmware().hubError;
				found.available = api.firmware().available.length;
				found.counts = { plugins: api.browserCounts().plugins, fm1: api.browserCounts().fm1 };
				found.oldCategoriesGone = !('instruments' in api.browserCounts()) && !('firmware' in api.browserCounts());
				// Pictures: OBERVAVE's and the first Available ones, which the Library shows at the top.
				const first = api.firmware().available.slice(0, 3);
				found.picturesOfFirst = await until(() => ['obervave', ...first].every((id) => api.firmware().pictures.includes(`firmware:${id}`) || api.firmware().picturesFailed.some((f) => f.startsWith(`firmware:${id}:`))), 180000);
				await sleep(800);
				found.results = await api.browserShow({ ...all, category: 'fm1' });
				await shot('firmware-library');
				// The groups of FM-1 Synths are in the Library tree; picking one shows only its rows.
				found.installedGroup = await api.browserShow({ ...all, category: 'fm1', group: 'Installed' });
				found.availableGroup = await api.browserShow({ ...all, category: 'fm1', group: 'Available' });
				await shot('firmware-available');
				// The Library opened again (Ctrl+F does that), with the tree unfolded to FM-1 Synths > Available.
				await vscode.commands.executeCommand('strdltn.focusSearch');
				await sleep(800);
				found.treeShown = api.browserState();
				await shot('firmware-tree');

				// The screen popup: frames painted, with the firmware run on the page's thread and no sound.
				api.firmwareScreen('obervave');
				found.screenPainted = await until(() => (api.firmware().screen.state?.frames ?? 0) >= 30, 20000);
				found.screen = api.firmware().screen;
				await shot('firmware-screen');
				api.firmwareScreen(undefined);

				// Insert into a song that does not load the firmware: the load line after its comments, the line at the cursor.
				// The cursor goes before the marker on its own line, so the inserted line is `$: note(...)// here`, which plays.
				const song = '// a song without firmware\n\n$: s("bd*2")\n// here\n';
				await vscode.workspace.fs.writeFile(target, new TextEncoder().encode(song));
				await vscode.commands.executeCommand('vscode.openWith', target, EDITOR);
				await until(() => has('editor', target, 'local samples'), 30000);
				found.cursorPlaced = await api.revealText('// here');
				await sleep(500);
				await api.browserMessage({ type: 'insert', id: 'firmware:obervave' });
				await sleep(1500);
				const once = lf(await text(target));
				const insert: Record<string, unknown> = {
					text: once,
					loadLineAfterComments: once.startsWith(`// a song without firmware\nfirmware('${obervave}')\n`),
					playLineAtCursor: once.includes('\n$: note("c2 eb2 g2 bb2").s("vibefm1:obervave")// here'),
				};
				found.insert = insert;
				await vscode.commands.executeCommand('strdltn.play');
				found.played = await until(() => has('editor', target, 'report:'), 30000);
				await sleep(2500);
				found.problems = problems('editor', target);
				found.engineKnowsIt = has('editor', target, 'vibefm1: obervave');
				await shot('firmware-inserted');
				await vscode.commands.executeCommand('strdltn.stop');
				// A second insert: the song loads the firmware now, so only the line at the cursor goes in.
				await api.browserMessage({ type: 'insert', id: 'firmware:obervave' });
				await sleep(1500);
				const twice = lf(await text(target));
				insert.loadLineOnceAfterTwoInserts = count(twice, `firmware('${obervave}')`) === 1;
				insert.playLinesAfterTwoInserts = count(twice, 's("vibefm1:obervave")');
				await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');

				// Install by a double click on an Available row (the page sends `insert` for it, as Enter does).
				installedId = first.find((id) => api.firmware().pictures.includes(`firmware:${id}`)) ?? first[0];
				if (installedId) {
					await api.browserMessage({ type: 'insert', id: `firmware:${installedId}` });
					const installed = await until(() => api.firmware().installed.some((fw) => fw.id === installedId && fw.from === 'folder'), 60000);
					const meta = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(firmwareFolder, installedId, 'firmware.json')).then(
						(bytes) => JSON.parse(new TextDecoder().decode(bytes)),
						() => undefined,
					);
					found.install = { id: installedId, installed, name: meta?.name, leftAvailable: !api.firmware().available.includes(installedId) };
					// The installed one plays in a song without a firmware() line.
					await vscode.workspace.fs.writeFile(target, new TextEncoder().encode(`$: note("c2 eb2").s("vibefm1:${installedId}")\n`));
					await vscode.commands.executeCommand('vscode.openWith', target, EDITOR);
					await until(() => has('editor', target, 'local samples'), 30000);
					await vscode.commands.executeCommand('strdltn.play');
					(found.install as Record<string, unknown>).played = await until(() => has('editor', target, 'report:'), 30000);
					await sleep(2500);
					(found.install as Record<string, unknown>).problems = problems('editor', target);
					(found.install as Record<string, unknown>).engineKnowsIt = has('editor', target, `vibefm1: ${installedId}`) || !!last('editor', target, 'vibefm1:')?.includes(installedId);
					await vscode.commands.executeCommand('strdltn.stop');
					await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
				}
				found.pictures = { shown: api.firmware().pictures.length, made: api.firmware().picturesMade.length, failed: api.firmware().picturesFailed };
			} catch (error) {
				found.error = String(error);
			} finally {
				await vscode.workspace.fs.delete(loader).then(undefined, () => undefined);
				await vscode.workspace.fs.delete(target).then(undefined, () => undefined);
				// The test must not leave a GPL firmware in the template.
				if (installedId) await vscode.workspace.fs.delete(vscode.Uri.joinPath(firmwareFolder, installedId), { recursive: true }).then(undefined, () => undefined);
				if (!hadFirmwareFolder) await vscode.workspace.fs.delete(firmwareFolder, { recursive: true }).then(undefined, () => undefined);
			}
			save();
		}

		// 7b. Every snippet and example of the template plays. This is what catches a
		// function or a sound name that the pinned Strudel version does not have.
		const files = (await vscode.workspace.findFiles('{lib,examples}/**/*.strudel')).sort((a, b) => a.path.localeCompare(b.path));
		const fileProblems: Record<string, string[]> = {};
		let filesChecked = 0;
		for (const file of quick ? [] : files) {
			if (file.path.includes('hydra')) continue;
			filesChecked++;
			await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
			await until(() => has('editor', file, 'local samples'), 30000);
			await vscode.commands.executeCommand('strdltn.play');
			const played = await until(() => has('editor', file, 'report:'), 30000);
			await sleep(3000);
			const logs = session('editor', file)?.logs ?? [];
			// Not problems: the capability probes (they report a refusal as text), and
			// upstream's message for a kick that ducks an orbit before anything played on it.
			const bad = logs.filter(
				(line) => /error|not found/i.test(line) && !/click inside|\] info: (midi|webgpu|audio outputs): |duck target orbit/.test(line),
			);
			if (!played) bad.unshift('did not play');
			else if (!last('editor', file, 'report:')?.includes('started=true')) bad.unshift('did not start');
			if (bad.length) fileProblems[vscode.workspace.asRelativePath(file)] = [...new Set(bad)].slice(0, 5);
			// The Devices view while OBERVAVE plays (phase 4 step 7): its copies, their parameters, the frames that
			// reached the view, and a picture. Then one panel maximized, and taken out into a tab and back.
			if (file.path.endsWith('07-vibefm1-obervave.strudel')) {
				await vscode.commands.executeCommand('strdltn.devices.focus');
				const framesAt = api.devices().frames;
				await until(() => api.devices().frames > framesAt + 30, 15000);
				const now = api.devices();
				steps.devices = {
					list: now.devices.map((d) => `${d.key} params=${d.params.length}`),
					frames: now.frames - framesAt,
					panels: now.state?.panels,
				};
				await shot('devices');
				// The header follows a renamed chain: the panel is kept (same parameters), its name changes.
				const document = await vscode.workspace.openTextDocument(file);
				const original = document.getText();
				// The chain that plays the firmware: its label may be on a line above `.s("vibefm1:...")`.
				const label = /^\$(\w+):[^$]*?vibefm1/m.exec(lf(original))?.[1];
				if (label) {
					const renamed = original.replace(`$${label}:`, '$zzrenamed:');
					await restore(file, renamed);
					await vscode.commands.executeCommand('strdltn.play');
					const followed = await until(() => api.devices().state?.panels.some((panel) => panel.where.includes('zzrenamed')) === true, 10000);
					steps.devicesRename = { label, followed, panels: api.devices().state?.panels.map((panel) => panel.where) };
					await restore(file, original);
					await (await vscode.workspace.openTextDocument(file)).save();
				} else {
					steps.devicesRename = { error: 'no vibefm1 chain label found' };
				}
				save();
			}
			// MIDI through the extension host's worker (phase 5): the ports it found, and how late it sent.
			if (file.path.endsWith('09-midi-out.strudel')) steps.midi = await api.midi();
			await vscode.commands.executeCommand('strdltn.stop');
			await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
			save();
		}
		steps.filesChecked = filesChecked;
		steps.fileProblems = fileProblems;
		save();

		// 8. Hydra: loaded from unpkg.com at run time, needs WebGL.
		if (!quick) {
		await vscode.commands.executeCommand('vscode.openWith', hydra, EDITOR);
		steps.hydraLoaded = await until(() => has('editor', hydra, 'local samples'), 30000);
		await vscode.commands.executeCommand('strdltn.play');
		steps.hydraPlayed = await until(() => has('editor', hydra, 'report:'), 40000);
		await sleep(3000);
		steps.hydraReport = last('editor', hydra, 'report:');
		steps.hydraProblems = problems('editor', hydra);
		await vscode.commands.executeCommand('workbench.action.closeSidebar');
		await sleep(1500);
		await shot('hydra');
		await vscode.commands.executeCommand('strdltn.stop');
		}
		// 9. Pictures for README.md and doc/ABOUT.md: the window as a user sees it while a
		// song plays. The Strudel editor on the kick and its sliders and scopes, the Library
		// on Drums with the TR-909 open in Results, the Mixer with bass unfolded.
		// The pictures in doc/ are cut out of it, see "Screenshots" in doc/ARCHITECTURE.md.
		await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
		await until(() => has('editor', demo, 'local samples'), 30000);
		await vscode.commands.executeCommand('strdltn.play');
		await until(() => has('editor', demo, 'report:'), 30000);
		const tr909doc = api.browserGroups('drums').find((bank) => /^rolandtr909$/i.test(bank));
		await api.browserShow({ query: '', chips: [], color: undefined, place: undefined, scope: undefined, builtin: undefined, category: 'drums', group: tr909doc });
		await api.mixerShow(['bass']);
		const kick = api.mixer().model?.chains.findIndex((chain) => chain.name === 'kick') ?? -1;
		if (kick >= 0) api.mixerReveal(kick);
		// The cursor on $hhr scrolls the chains from $kick to $hh into view, with their scopes and sliders, for the
		// pictures of the editor (doc/USERMANUAL.md, editor.png).
		await api.revealText('$hhr:');
		const framesBefore = api.mixer().scopeFrames;
		await sleep(3000);
		// The scopes of the song reach the Mixer while it plays, about 20 frames a second.
		steps.mixerScopes = { frames: api.mixer().scopeFrames - framesBefore, scopes: api.mixer().lastScopes };
		await shot('doc-overview');
		// 9b. Pictures for doc/USERMANUAL.md, each in the state its SCREENSHOT SPEC asks for, while the demo plays. The
		// side bar is cut out of these by hand.
		const manualShots: Record<string, unknown> = {};
		steps.manualShots = manualShots;
		try {
			const open = { controls: true, library: true, contents: true, reference: false };
			const firstDrum = api.browserFind({ category: 'drums', group: tr909doc })[0];
			await api.browserShow({ query: '', chips: [], color: undefined, place: undefined, scope: undefined, builtin: undefined, category: 'drums', group: tr909doc });
			manualShots.browser = await api.browserStage(open, firstDrum);
			await sleep(800);
			await shot('manual-browser');
			await api.browserShow({ query: 'lpf', chips: [], color: undefined, place: undefined, scope: undefined, builtin: undefined, category: 'functions' });
			manualShots.reference = await api.browserStage({ controls: true, library: false, contents: true, reference: true }, 'fn:lpf');
			await sleep(800);
			await shot('manual-reference');
			await api.browserShow({ query: '', chips: [], color: undefined, place: undefined, scope: undefined, builtin: undefined, category: 'fm1' });
			await until(() => api.firmware().hub > 0, 30000);
			await sleep(1500);
			const shrub = api.browserFind({ category: 'fm1' }).find((id) => /shrub/i.test(id));
			manualShots.fm1 = await api.browserStage({ controls: true, library: false, contents: true, reference: false }, shrub);
			manualShots.shrub = shrub;
			await sleep(1500);
			await shot('manual-fm1');
			await api.browserShow({ query: '', chips: [], color: undefined, place: undefined, scope: undefined, builtin: undefined, category: 'drums', group: tr909doc });
		} catch (error) {
			manualShots.error = String(error);
		}
		save();
		await vscode.commands.executeCommand('strdltn.stop');
		// The global firmware cache cleared, as `strdltn.clearFirmwareCache` does after its confirmation. Last, so no step
		// after it has to download its firmwares and pictures again (the profile of a test run is new each time).
		steps.firmwareCacheClear = await api.firmwareCacheClear().catch((error) => String(error));
		result.finished = true;
		result.logs = api.sessions().map((s) => ({ mode: s.mode, uri: s.uri.split('/').pop(), logs: s.logs }));
	} catch (error) {
		result.error = String((error as Error)?.stack ?? error);
	}
	save();
	// Revert rather than save: the test must not write to the template.
	await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor').then(undefined, () => undefined);
}
