// The Welcome tab and what its buttons do: play the demo song, start the tutorial or the tour, show a view.
import * as vscode from 'vscode';
import { BROWSER_VIEW } from '../shared/browser';
import type { WelcomeAction } from '../shared/welcome';
import type { Parts } from './parts';
import { EDITOR_VIEW_TYPE } from './songSessions';
import { transportOn } from './transport';
import { WelcomeScreen } from './welcome';

const STARTER_SONG = [
	'// @title Welcome Beat',
	'setcpm(124/4)',
	'',
	'// @color rose',
	'$kick: s("bd*4").bank("RolandTR909").gain(slider(0.85, 0, 1))',
	'',
	'// @color cyan',
	'$hats: s("hh*8").bank("RolandTR909").gain(slider(0.45, 0, 1))',
	'',
	'// @color violet',
	'$bass: note("c2 c2 eb2 g1").s("sawtooth").lpf(slider(720, 120, 4000)).gain(slider(0.6, 0, 1))',
	'',
].join('\n');

const isDemo = (path: string) => /(^|\/)demo\.strudel$/i.test(path);

/** The Settings editor filtered to strdltn: the gear of the Browser and of a song's title bar. */
function openSettings(): Thenable<unknown> {
	return vscode.commands.executeCommand('workbench.action.openSettings', '@ext:alienmind.strdltn');
}

export function setupWelcome(p: Parts): vscode.Disposable[] {
	p.welcome = new WelcomeScreen(p.context, {
		hasDemo: () => p.songs.all().some(isDemo),
		hasProfile: () => Boolean(vscode.workspace.workspaceFolders?.length),
		linux: () => linuxRow(p),
		runAction: (action) => runAction(p, action),
	});
	return [p.welcome, vscode.commands.registerCommand('strdltn.openWelcome', () => p.welcome.open()), vscode.commands.registerCommand('strdltn.openSettings', openSettings), ...(p.linux ? [p.linux.onChanged(() => p.welcome.refresh())] : [])];
}

/** The Linux row of the Welcome tab: the last report, or that it is still being made. Undefined off Linux. */
function linuxRow(p: Parts): { state: string; summary: string } | undefined {
	if (!p.linux) return undefined;
	return p.linux.welcome() ?? { state: 'checking', summary: 'strdltn is looking at what this computer allows for a playing song.' };
}

async function findDemoUri(p: Parts): Promise<vscode.Uri | undefined> {
	const listed = p.songs.all();
	const exact = listed.find(isDemo);
	if (exact) return p.songs.uri(exact);
	const first = listed[0];
	if (first) return p.songs.uri(first);
	const found = await vscode.workspace.findFiles('**/demo.strudel', '**/.strdltn/**', 1);
	if (found.length) return found[0];
	const anySong = await vscode.workspace.findFiles('**/*.strudel', '**/.strdltn/**', 1);
	return anySong[0];
}

/** The demo song plays in the Strudel editor; a workspace without songs gets a starter beat in an untitled file. */
async function playDemoSong(p: Parts): Promise<void> {
	const uri = await findDemoUri(p);
	if (uri) {
		await vscode.commands.executeCommand('vscode.openWith', uri, EDITOR_VIEW_TYPE);
		for (let i = 0; i < 40; i++) {
			const session = p.sessions.find(uri, 'editor');
			if (session?.ready) {
				session.play();
				return;
			}
			await new Promise((resolve) => setTimeout(resolve, 120));
		}
		await vscode.commands.executeCommand('strdltn.play');
		return;
	}
	const doc = await vscode.workspace.openTextDocument({ language: 'strudel', content: STARTER_SONG });
	await vscode.window.showTextDocument(doc, vscode.ViewColumn.Active);
	await vscode.commands.executeCommand('strdltn.play');
}

async function runAction(p: Parts, action: WelcomeAction): Promise<void> {
	switch (action) {
		case 'playDemo':
			return playDemoSong(p);
		case 'playTutorial': {
			const first = p.tutorial.firstOpen();
			return void (await (first ? p.tutorial.open(first.id) : p.tour.start()));
		}
		case 'startTour':
			return void (await p.tour.start());
		case 'tryFind':
			return p.browser.focusSearch();
		case 'tryMix':
			return p.mixerPlace.reveal();
		case 'tryDevices':
			return p.gallery.open('all');
		case 'tryMidi':
			await vscode.commands.executeCommand(`${BROWSER_VIEW}.focus`);
			p.browser.show({ category: 'midi' });
			return;
		case 'tryRender':
			return tryRender(p);
		case 'importProfile':
			return importProfile();
		case 'linuxPerformance':
			return p.check.show();
		case 'openManual':
			void vscode.env.openExternal(vscode.Uri.parse('https://github.com/alienmind/strdltn/releases/latest/download/strdltn-manual.pdf'));
			return;
	}
}

async function tryRender(p: Parts): Promise<void> {
	const session = p.sessions.front() ?? p.sessions.last();
	if (session) return transportOn(session, 'render');
	await playDemoSong(p);
	void vscode.window.showInformationMessage('Click Render in Browser Controls (or run "strdltn: Render audio") to export .wav and .mp3 files.');
}

/** VS Code has no command that imports a profile file; the Profiles editor's Import Profile... takes an address. */
async function importProfile(): Promise<void> {
	const [file] = await vscode.workspace.findFiles('strdltn.code-profile', undefined, 1);
	if (file) await vscode.env.clipboard.writeText(file.toString());
	await vscode.commands.executeCommand('workbench.profiles.actions.manageProfiles');
	void vscode.window.showInformationMessage(`strdltn: click the arrow next to New Profile, Import Profile..., then ${file ? 'Ctrl+V (the address of strdltn.code-profile is in the clipboard) and Enter' : 'Select File... and pick strdltn.code-profile in your music folder'}; then Create at the bottom of the editor.`);
}
