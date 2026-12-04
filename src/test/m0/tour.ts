// Steps of the integration test: the guided tour. Its song from scratch, a code step met by an edit and a play, a click
// step met by the message the view sends (through the API, and once by a real click in Devices), Skip, Back, Solution,
// a wrong line that does not pass, the bubble drawn in the Strudel editor beside the code, Devices and the Faders view,
// and a finished section that opens its chapter of the game.
import * as vscode from 'vscode';
import { TOUR_SONG } from '../../shared/tourSteps';
import { type Ctx, sleep } from './context';
import { gesture, look } from './gesture';

type Results = Record<string, unknown>;
type TourState = ReturnType<Ctx['api']['tourState']>;

/** Waits for the tour to show step `id`; the state then. */
async function stepIs(t: Ctx, id: string, ms = 6000): Promise<TourState> {
	await t.until(() => t.api.tourState().step === id, ms);
	return t.api.tourState();
}

/** Waits until the page of `view` reports what it drew for the step shown. */
async function drawn(t: Ctx, view: 'editor' | 'devices' | 'mixer', ms = 8000) {
	await t.until(() => t.api.tourState().shown[view]?.step === t.api.tourState().step, ms);
	return t.api.tourState().shown[view];
}

/** TOUR1: a fresh start writes the song and draws the first bubble at the drums in the Strudel editor. */
async function start(t: Ctx, out: Results): Promise<vscode.Uri | undefined> {
	const { api, expect, expectTrue, shot } = t;
	const opened = await api.tourStart(true);
	out.start = { text: opened?.text, state: api.tourState() };
	expect('TOUR1', 'the tour writes its song from scratch', opened?.text, TOUR_SONG);
	expect('TOUR1', 'the tour starts at its first step', api.tourState().step, 'play');
	const editor = await drawn(t, 'editor');
	out.editorDrawn = editor;
	expect('TOUR1', 'the Strudel editor draws the bubble at the line of the drums, not docked', [editor?.found, editor?.docked], [true, false]);
	const bubble = await look(t, '.tour-callout .tour-say');
	out.bubble = bubble.read?.elements.map((e) => e.text);
	expectTrue('TOUR1', 'the bubble says what to do', !!bubble.read?.elements.some((e) => e.text.includes('Ctrl+Enter')));
	await besideCode(t, out);
	await shot('tour-editor');
	return opened ? vscode.Uri.parse(opened.uri) : undefined;
}

/** TOUR10: the bubble in the editor sits right of the text of the code lines it is level with, or it went to the Browser. */
async function besideCode(t: Ctx, out: Results): Promise<void> {
	const bubble = (await look(t, '.tour-callout:not([hidden])')).read?.elements[0]?.rect;
	// Read in the page of the bubble: another song's page (the demo in its own tab) has code too.
	const spans = (await gesture(t, '.tour-callout:not([hidden])', [], { read: { selector: '.cm-content .cm-line span', all: true } })).read?.elements ?? [];
	const level = spans.filter((s) => bubble && s.rect.y < bubble.y + bubble.h && s.rect.y + s.rect.h > bubble.y);
	const right = Math.max(0, ...level.map((s) => s.rect.x + s.rect.w));
	out.besideCode = { bubble, right, browser: t.api.tourState().shown.browser };
	t.expectTrue('TOUR10', 'the bubble does not cover the code: right of its text, or docked in the Browser', bubble ? bubble.x >= right : t.api.tourState().shown.browser?.found === true);
}

/** TOUR2 and TOUR3: the play step by the editor's message, the words step by an edit and a play, the Browser step by its message. */
async function meet(t: Ctx, song: vscode.Uri, out: Results): Promise<void> {
	const { api, expect, expectTrue } = t;
	api.tourHeard('editor', { type: 'state', state: { started: true, audio: 'running', needsClick: false } });
	out.afterPlay = (await stepIs(t, 'words')).step;
	expect('TOUR3', 'the play step is met by the message the Strudel editor sends', out.afterPlay, 'words');
	const document = await vscode.workspace.openTextDocument(song);
	const text = t.lf(document.getText());
	const edit = new vscode.WorkspaceEdit();
	const at = text.indexOf('s("bd")');
	edit.replace(song, new vscode.Range(document.positionAt(at), document.positionAt(at + 's("bd")'.length)), 's("bd sd")');
	await vscode.workspace.applyEdit(edit);
	// Nothing to wait for: the check is that an edit alone does not pass the step.
	await sleep(1500);
	expect('TOUR2', 'an edit alone does not pass a code step: it waits for a play', api.tourState().step, 'words');
	await api.tourAction('play');
	const after = await stepIs(t, 'browser', 30000);
	out.afterWords = after;
	expect('TOUR2', 'Play on the bubble runs the code and meets the code step', after.step, 'browser');
	expectTrue('TOUR2', 'the step counts as met, not skipped', after.progress.met.includes('words'));
	api.tourHeard('browser', { type: 'play', id: 'sound:bd' });
	const done = await stepIs(t, 'star');
	expect('TOUR3', 'a play in the Browser meets the Browser step', done.step, 'star');
	expect('TOUR7', 'the last step of Sounds finishes the section', done.progress.sections, ['sounds']);
	expect('TOUR7', 'Sounds opens chapter 1 of the game, and only that', done.unlocked, [1]);
	expect('TOUR7', 'the game says chapters 2 to 5 are still locked', api.tutorialState().locked, [2, 3, 4, 5]);
}

/** TOUR4 to TOUR6: Skip writes the code step's fix, the bubble in Devices, a real click on the Sequence, Back. */
async function skipAndDevices(t: Ctx, song: vscode.Uri, out: Results): Promise<void> {
	const { api, expect, expectTrue, expectMatch, textLf, shot } = t;
	const skipped = await api.tourAction('skip');
	out.skipped = skipped;
	expectMatch('TOUR4', 'Skip of a code step writes it: bd*2 in the drums', await textLf(song), /\$drums: s\("bd\*2 sd"\)/);
	expect('TOUR4', 'Skip goes on to the next step', (await stepIs(t, 'sequence')).step, 'sequence');
	expectTrue('TOUR4', 'a skipped step does not count as met', !api.tourState().progress.met.includes('star'));
	const devices = await drawn(t, 'devices', 10000);
	out.devicesDrawn = devices;
	// In a low panel the bubble would cover the card: it docks in the song's tab and Devices keeps a ring on the card.
	const docked = devices?.found ? undefined : await drawn(t, 'editor', 4000);
	out.docked = docked;
	expectTrue('TOUR6', 'the bubble is at the Sequence card of the drums, or docked in the song tab when it would cover it', devices?.found === true || docked?.docked === true);
	await shot('tour-devices');
	const click = await gesture(t, '.seq-cell:not(.on)', [{ click: true }]);
	out.click = click.error ?? 'clicked';
	expect('TOUR3', 'a real click on a cell of the Sequence meets the step', (await stepIs(t, 'euclid')).step, 'euclid');
	const back = await api.tourAction('back');
	expect('TOUR5', 'Back shows the step before', back.step, 'sequence');
	// Nothing to wait for: the check is that the step does not move on by itself.
	await sleep(800);
	expect('TOUR5', 'Back does not pass the step again by itself', api.tourState().step, 'sequence');
}

/** TOUR8 and TOUR9: a rim written after the string does not pass and says why; Solution writes the line; Play passes it. */
async function solution(t: Ctx, song: vscode.Uri, out: Results): Promise<void> {
	const { api, expect, expectTrue, expectMatch, textLf } = t;
	await api.tourAction('skip');
	await stepIs(t, 'euclid');
	const document = await vscode.workspace.openTextDocument(song);
	const line = document.lineAt(t.lf(document.getText()).split('\n').findIndex((l) => l.startsWith('$drums:')));
	const edit = new vscode.WorkspaceEdit();
	edit.replace(song, line.range, '$drums: s("bd*2 sd", rim(3,8))');
	await vscode.workspace.applyEdit(edit);
	await api.tourAction('play');
	await t.until(() => !!api.tourState().note, 30000);
	out.wrongNote = api.tourState().note;
	expect('TOUR9', 'rim() after the string does not pass the Euclid step', api.tourState().step, 'euclid');
	expectTrue('TOUR9', 'the bubble says why', !!api.tourState().note);
	await api.tourAction('solution');
	expectMatch('TOUR8', 'Solution writes the whole expected line', await textLf(song), /^\$drums: s\("bd\*2 sd, rim\(3,8\)"\)$/m);
	await api.tourAction('play');
	expect('TOUR9', 'the written line plays and passes the step', (await stepIs(t, 'scale', 30000)).step, 'scale');
	await api.tourAction('halt');
}

/** TOUR6: skipped to the fader step, the Faders view draws the bubble at the fader of the bass. */
async function faders(t: Ctx, out: Results): Promise<void> {
	const { api, expect, shot } = t;
	for (let i = 0; i < 12 && api.tourState().step !== 'fader'; i++) {
		const before = api.tourState().step;
		await api.tourAction('skip');
		await t.until(() => api.tourState().step !== before, 3000);
	}
	expect('TOUR6', 'Skip walks to the fader step', api.tourState().step, 'fader');
	const mixer = await drawn(t, 'mixer', 10000);
	out.mixerDrawn = mixer;
	expect('TOUR6', 'the Faders view draws the bubble at the fader of the bass', mixer?.found, true);
	await shot('tour-faders');
	expect('TOUR7', 'the sections skipped through are done: Rhythm and Notes', api.tourState().progress.sections.slice(0, 3), ['sounds', 'rhythm', 'notes']);
	expect('TOUR7', 'their chapters are open', api.tourState().unlocked, [1, 2, 3]);
}

export async function runTour(t: Ctx): Promise<void> {
	const { api, steps, folder } = t;
	const out: Results = {};
	steps.tour = out;
	const song = vscode.Uri.joinPath(folder, 'tutorial', 'tour.strudel');
	const hadDir = await vscode.workspace.fs.stat(vscode.Uri.joinPath(folder, 'tutorial')).then(
		() => true,
		() => false,
	);
	try {
		await vscode.commands.executeCommand('strdltn.stop');
		await api.tourReset();
		await vscode.workspace.fs.delete(song).then(undefined, () => undefined);
		const uri = await start(t, out);
		if (!uri) return;
		await meet(t, uri, out);
		await skipAndDevices(t, uri, out);
		await solution(t, uri, out);
		await faders(t, out);
		out.end = api.tourState();
	} finally {
		await api.tourReset();
		await vscode.commands.executeCommand('strdltn.stop');
		const open = vscode.workspace.textDocuments.find((d) => d.uri.toString() === song.toString());
		if (open?.isDirty) await open.save();
		await t.closeTabs(song).catch(() => undefined);
		await vscode.workspace.fs.delete(hadDir ? song : vscode.Uri.joinPath(folder, 'tutorial'), { recursive: true }).then(undefined, () => undefined);
	}
}
