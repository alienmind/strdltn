// Steps of the integration test: the Rack, the filter curve and stacks.
import * as vscode from 'vscode';
import { filterWrites, rackChecks, secondRackToggle } from './rackMore';
import { type Ctx, EDITOR } from './context';

/** The Rack of a lead part and a stack, written through its knobs and cards. */
export async function runRack(t: Ctx): Promise<void> {
	const { api, steps, folder, save, session, until, renewed, steady, has, problems, textLf, shot, evaluation } = t;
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
		/**
		 * A write of the Rack, the lead's line after it, and whether the song still plays without error. The next write
		 * names cards by the ids of the Rack read again after this one.
		 */
		const step = async (write: () => Promise<unknown>) => {
			let result: unknown;
			await renewed(() => api.rack().rack, async () => (result = await write()));
			await evaluation();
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
				await until(() => api.rack().spectrum.frames > 5, 3000);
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
			results.knob = await step(() => api.rackKnob('lpf', 'lpf', 1200));
			results.pin = await step(() => api.rackPin('lpf', 'lpq'));
			results.bypassOn = await step(() => api.rackBypass('delay'));
			results.bypassOff = await step(() => api.rackBypass('delay~0'));
			results.add = await step(() => api.rackAdd('rev'));
			results.reorder = await step(() => api.rackOrder(['p1', 'p0']));
			results.cardsAfter = api.rack().rack?.cards.map((c) => c.id);
			results.curveAfter = api.rackCurve().atCutoff;
			await shot('rack-curve');
			results.secondRack = await secondRackToggle(t, file);
			results.filter = await filterWrites(t, file);

			// The stack part in the Faders view: its group, unfolded, its members, a member muted and back.
			await vscode.commands.executeCommand('strdltn.mixer.focus').then(undefined, () => undefined);
			t.allStrips();
			// The Faders page may open here for the first time: it reports its groups once it has drawn them.
			await until(async () => ((await api.mixerGroups(['grp'])).page?.length ?? 0) > 0, 8000);
			results.stacks = await api.mixerGroups(['grp']);
			await shot('mixer-stack');
			// The member's M is awaited; the Faders model and the page's groups follow a moment after.
			const stacks = () => api.mixerStacks().page;
			await renewed(() => api.mixer().model, () => api.mixerMember(1, 'mute'));
			await steady(stacks, 3000);
			await evaluation();
			results.memberMuted = { line: await lineOf('$grp'), page: stacks(), healthy: healthy() };
			await renewed(() => api.mixer().model, () => api.mixerMember(1, 'mute'));
			await evaluation();
			results.memberUnmuted = { line: await lineOf('$grp'), healthy: healthy() };
			results.healthy = healthy();
			rackChecks(t, results);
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
			await t.backToDemo();
		}
		save();
	}
}
