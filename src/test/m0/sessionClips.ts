// Steps of the integration test: the Session's edits, as its keys send them, on a song of clips.
import * as vscode from 'vscode';
import type { ClipGesture } from '../../shared/clipEdit';
import { type Ctx, EDITOR } from './context';

const SONG = `setcpm(120/4)
const BASS = { Low: "c2*4", High: "c3*4" }
const HATS = { Hats: "hh*8" }
$bass: note("<Low@4 High@4>".pickRestart(BASS)).s("triangle").gain(.4)
$hats: s("<~@2 Hats@6>".pickRestart(HATS)).gain(.3)
`;

/** SC1 to SC5: a cut, a paste, a delete, the scenes that stay and a new part, while the song plays. */
export async function runSessionClips(t: Ctx): Promise<void> {
	const { api, session, until, changes, has, textLf, expect, expectTrue } = t;
	const file = vscode.Uri.joinPath(t.folder, 'zz-session-clips.strudel');
	await vscode.commands.executeCommand('strdltn.stop');
	await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(SONG));
	await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
	try {
		await until(() => has('editor', file, 'local samples'), 30000);
		await vscode.commands.executeCommand('strdltn.play');
		await until(() => !!session('editor', file)?.started, 20000);
		await api.arrangementShow('session');
		await until(() => api.arrangement().song?.endsWith('zz-session-clips.strudel') === true, 10000);
		const runs = async (part: string) => new RegExp(`\\$${part}: .*?"(<[^"]*>)"`).exec(await textLf(file))?.[1];
		const send = (chain: number, gesture: ClipGesture) => api.arrangementMessage({ type: 'clipEdit', chain, gesture, scenes: true });
		const scenes = async () => (await api.arrangementShow('session'))?.sections;
		const before = await scenes();
		send(0, { op: 'copy', start: 4, bars: 4, key: 'High' });
		await changes(() => runs('bass'), () => send(0, { op: 'clear', key: 'High', start: 4, bars: 4 }), 5000);
		expect('SC1', 'a cut takes the clip out of its scene', await runs('bass'), '<Low@4 ~@4>');
		expectTrue('SC1', 'and out of the song with its last scene', !(await textLf(file)).includes('High:'));
		expect('SC2', 'the scenes stay as they were', await scenes(), before);
		await changes(() => runs('bass'), () => send(0, { op: 'paste', to: 2, bars: 2 }), 5000);
		expect('SC3', 'a paste is as long as its scene', await runs('bass'), '<Low@2 High@2 ~@4>');
		await changes(() => runs('hats'), () => send(1, { op: 'clear', key: 'Hats', start: 4, bars: 4 }), 5000);
		expect('SC4', 'a delete leaves the other scenes of the clip', await runs('hats'), '<~@2 Hats@2 ~@4>');
		expect('SC4', 'the song plays on without an error', [session('editor', file)?.started, session('editor', file)?.error], [true, undefined]);
		await changes(() => runs('drums'), () => api.arrangementMessage({ type: 'partEdit', op: 'new', column: 2, kind: 'drums' }), 5000);
		expect('SC5', '+ Part adds an empty part as long as the song', await runs('drums'), '<~@8>');
		await changes(() => runs('drums'), () => send(2, { op: 'draw', start: 4, bars: 4 }), 5000);
		expect('SC5', 'and its cells take a clip', await runs('drums'), '<~@4 A@4>');
		expect('SC5', 'with the scenes as they were and no error', [await scenes(), session('editor', file)?.started, session('editor', file)?.error], [before, true, undefined]);
		await t.shot('session-edited');
	} finally {
		await vscode.commands.executeCommand('strdltn.stop');
		const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
		await vscode.window.tabGroups.close(open, true);
		await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
		await t.backToDemo();
	}
}
