// Steps of the integration test: clicks and typing in the Strudel editor with real input while a song plays.
import * as vscode from 'vscode';
import { diffText } from '../../shared/protocol';
import { type Ctx, EDITOR, sleep } from './context';

/** The typing cases on a song with LF and with CRLF line endings. */
export async function runTyping(t: Ctx): Promise<void> {
	const { api, steps, folder, demo, save, until, has, started, text, textLf, lf, input } = t;
	/**
	 * One case: real input, then the facts. `expect` gets the text before and gives the
	 * text that should result. `during` runs on the host while the keys are typed.
	 */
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
		const wanted = expect(before);
		// The last edit travels from the editor to the host after the runner has read it.
		await until(async () => (await textLf(uri)) === wanted, 3000);
		const after = await textLf(uri);
		// The editor read again now, when everything in flight has arrived.
		const editor = (await input('written by the integration test', [])).text;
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
			// Typing while the host changes the file somewhere else: another program, a save that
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
						// Host edits 20 ms apart, between the typed keys: the race this case is about.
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
			await until(() => started(demo), 10000);
			// The page's visuals (scopes, the piano roll) are drawn on the first frames after the play; the clicks are
			// meant to land among them.
			await sleep(1000);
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
	// 2a4. Clicking and typing in the Strudel editor with real input, while a song plays.
	// Each case says where the click put the cursor, whether the document is the text
	// we expected, and whether the editor holds the same text as the document. Text
	// was seen corrupted, and clicks that did not move the cursor.
	steps.typing = await typingCases('\n');
	steps.typingCrlf = await typingCases('\r\n');
	save();
}
