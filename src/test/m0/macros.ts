// Steps of the integration test: the LFO drawer, macros and snapshots of the Faders view.
import * as vscode from 'vscode';
import { macroChecks } from './macroChecks';
import { type Ctx, EDITOR, sleep } from './context';
import { must } from '../../shared/must';

/** An LFO on and off, a macro on two sliders, snapshots and morph. */
export async function runMacros(t: Ctx): Promise<void> {
	const { api, steps, folder, demo, save, session, until, has, problems, textLf, shot } = t;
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
			results.unmapped = { drums: await lineOf('$drums'), synth: await lineOf('$synth'), mappings: must((await api.mixerPerformance()).macros[0], 'the first macro').mappings.length };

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
			macroChecks(t, results);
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
}
