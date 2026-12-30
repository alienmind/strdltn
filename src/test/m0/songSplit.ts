// Step of the integration test: a song with all its instruments in one `arrange` split into tracks, one of its clips as
// a .mid file, and one undo that brings the song back.
import * as vscode from 'vscode';
import { midiInstruments } from '../../shared/midiClip';
import { type Ctx, EDITOR } from './context';
import { placeOf } from '../../host/vscode/places';

/** Windows line endings, as a song saved by another editor has them. */
const SONG = ['setcps(0.5)', 'const kick = s("bd*4")', 'const pad = note("<c3 e3>").s("sawtooth").gain(.3)', '$: arrange(', '  [2, pad], // INTRO', '  [4, stack(kick, pad)], // DROP', ')', ''].join('\r\n');

export async function runSongSplit(t: Ctx): Promise<void> {
	const { api, steps, folder, save, until, expect, expectTrue, textLf } = t;
	const results: Record<string, unknown> = {};
	steps.songSplit = results;
	const file = vscode.Uri.joinPath(folder, 'zz-split-test.strudel');
	try {
		await vscode.commands.executeCommand('strdltn.stop');
		await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(SONG));
		await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
		const before = await textLf(file);
		const split = await api.splitSong(placeOf(file));
		results.split = split;
		results.code = await textLf(file);
		expect('SP1', 'the song is split into its instruments', 'tracks' in split ? [...split.tracks].sort() : split.refused, ['kick', 'pad']);
		expect('SP2', 'every note was compared: 16 kicks and 6 pads', 'notes' in split ? split.notes : undefined, 22);
		await api.arrangementShow('arrangement');
		const shown = api.arrangement();
		results.shown = { sections: shown.sections, tracks: shown.tracks };
		expect('SP3', 'the Arrangement keeps the names of the sections', shown.sections, ['INTRO@0+2', 'DROP@2+4']);
		const chain = shown.lanes.findIndex((lane) => lane.chain === '$pad');
		const clip = chain < 0 ? undefined : await api.clipFile(placeOf(file), { label: '$pad', chain }, 2, 4);
		const [pad] = clip ? midiInstruments(Buffer.from(clip.data, 'base64')) : [];
		results.clip = { name: clip?.name, notes: pad?.notes };
		expect('SP4', 'a clip made by code is a .mid file with its 4 notes from its first bar', [clip?.name, pad?.notes.map((note) => note.start)], ['zz-split-test.pad.bar3.mid', [0, 1, 2, 3]]);
		await vscode.commands.executeCommand('undo');
		expectTrue('SP5', 'one undo brings the song back', await until(async () => (await textLf(file)) === before, 5000));
	} catch (error) {
		results.error = String(error);
	} finally {
		const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
		await vscode.window.tabGroups.close(open, true);
		await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
		await t.backToDemo();
	}
	save();
}
