// Steps of the integration test: the native text editor and the stage in strdltn::Visuals.
import * as vscode from 'vscode';
import { type Ctx, EDITOR, sleep } from './context';

/** Toggle to the text editor, inserts there, play with the stage, an edit, and back. */
export async function runNativeEditor(t: Ctx): Promise<void> {
	const { api, steps, folder, demo, save, session, until, has, problems, text, count, last, shot, restore, tabs, expect } = t;
	const everything = { query: '', chips: [], color: undefined, place: undefined, scope: undefined };
	const previewCount = (mode: string) => session(mode, demo)?.logs.filter((line) => line.includes('preview: bd:0')).length ?? 0;
	// 4. Switch to the native editor.
	await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
	await until(() => has('editor', demo, 'local samples'), 30000);
	let before = Date.now();
	await vscode.commands.executeCommand('strdltn.toggleMode');
	steps.toggleToNativeMs = Date.now() - before;
	await until(() => tabs(demo).join() === 'text' && vscode.window.activeTextEditor?.document.uri.toString() === demo.toString(), 3000);
	steps.tabsAfterToggleToNative = tabs(demo);
	steps.activeTextEditorIsDemo = vscode.window.activeTextEditor?.document.uri.toString() === demo.toString();
	steps.editorSessionGoneAfterToggle = !session('editor', demo);

	// 4b. The Snippets view, inserting into the native editor.
	steps.snippets = api.snippets();

	// 4a. A click on a sound does not type into a file that is not a Strudel file.
	const notes = await vscode.workspace.openTextDocument({ content: 'notes', language: 'markdown' });
	await vscode.window.showTextDocument(notes);
	await vscode.commands.executeCommand('strdltn.insertSound', { kind: 'sound', sound: { name: 'bd', type: 'sample', count: 1 } });
	// Nothing to wait for: the check is that nothing is typed.
	await sleep(300);
	steps.otherFileUntouched = notes.getText() === 'notes';
	await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
	await vscode.commands.executeCommand('notifications.clearAll');
	await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(demo));
	steps.browserSnippets = await api.browserShow({ ...everything, category: 'snippets' });
	// For the picture only: the rows fill in after the page's report.
	await sleep(300);
	await shot('snippets-view');
	const snippetBody = 's("[~ hh]*4").bank("RolandTR909").gain(.6)';
	const nativeBefore = await text(demo);
	const snippetUri = vscode.Uri.joinPath(folder, 'lib', 'drums', 'offbeat-hats.strudel');
	const inserted = async () => count(await text(demo), snippetBody) === count(nativeBefore, snippetBody) + 1;
	await vscode.commands.executeCommand('strdltn.insertSnippet', { uri: snippetUri, name: 'drums/offbeat-hats' });
	await until(inserted, 3000);
	steps.insertSnippetInNativeEditor = count(await text(demo), snippetBody) === count(nativeBefore, snippetBody) + 1;
	await restore(demo, nativeBefore);
	// The insert button of a snippet row in the Browser, into the native editor at its cursor.
	await api.browserMessage({ type: 'insert', id: 'snippet:drums/offbeat-hats' });
	await until(inserted, 3000);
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
	steps.sliderChangedOnlyTheNumber = afterSlider.length - beforeSlider.length === '0.123'.length - (/slider\(([\d.]+),/.exec(beforeSlider)?.[1]?.length ?? 0);
	await restore(demo, beforeSlider);
	await vscode.commands.executeCommand('workbench.action.closeSidebar');
	// The stage plays in strdltn::Visuals; the Faders view comes to the front on play, so the picture asks for Visuals.
	await vscode.commands.executeCommand('strdltn.visuals.focus');
	// For the picture only: the stage draws its visuals on the frames after it is shown.
	await sleep(1000);
	await shot('stage');

	// 6. An edit to the document reaches the stage.
	const document = await vscode.workspace.openTextDocument(demo);
	const marker = '// integration test edit\n';
	const insert = new vscode.WorkspaceEdit();
	insert.insert(demo, new vscode.Position(0, 0), marker);
	await vscode.workspace.applyEdit(insert);
	// The stage's page gets the text a moment after the document, and reports nothing: a play before it plays the old text.
	await sleep(500);
	const reports = () => session('stage', demo)?.logs.filter((line) => line.includes('report:')).length ?? 0;
	const reportsBefore = reports();
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => reports() > reportsBefore, 10000);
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
	steps.documentRestored = !document.getText().includes(marker.trim());
	steps.documentDirty = document.isDirty;
	expect('W6', 'the toggle reopens the tab in the text editor', steps.tabsAfterToggleToNative, ['text']);
	expect('W6', 'the text editor is the active editor on the song', steps.activeTextEditorIsDemo, true);
	expect('W6', 'the toggle back reopens the tab in the Strudel editor', steps.tabsAfterToggleToStrudel, ['custom']);
	expect('W6', 'the Strudel editor loads again after the toggle back', steps.editorReloaded, true);
	save();
}
