// The Welcome tab and what its buttons do: play the demo song, start the tutorial or the tour, show a view.
import { actions, desk, type Disposable, home, notices, settings, views } from '#host';
import { BROWSER_VIEW } from '../shared/browser';
import { builtInSongs, DEMO_CLIPS, DEMO_SONG, type ExampleSong, songId } from '../shared/builtIn';
import type { WelcomeAction } from '../shared/welcome';
import type { Parts } from './parts';
import { transportOn } from './transport';
import { WelcomeScreen } from './welcome';

export function setupWelcome(p: Parts): Disposable[] {
	p.welcome = new WelcomeScreen({
		linux: () => linuxRow(p),
		runAction: (action) => runAction(p, action),
	});
	return [
		p.welcome,
		actions.register('strdltn.openWelcome', () => p.welcome.open()),
		actions.register('strdltn.openDemo', (clips?: boolean) => openDemo(p, clips === true ? DEMO_CLIPS : DEMO_SONG)),
		actions.register('strdltn.examples', () => examples(p)),
		actions.register('strdltn.openExample', (name?: string) => openExample(p, name)),
		actions.register('strdltn.openSettings', () => settings.show()),
		...(p.linux ? [p.linux.onChanged(() => p.welcome.refresh())] : []),
	];
}

/** The Linux row of the Welcome tab: the last report, or that it is still being made. Undefined off Linux. */
function linuxRow(p: Parts): { state: string; summary: string } | undefined {
	if (!p.linux) return undefined;
	return p.linux.welcome() ?? { state: 'checking', summary: 'strdltn is looking at what this computer allows for a playing song.' };
}

/** The demo song in the Strudel editor: a copy without a file. */
const openDemo = (p: Parts, song = DEMO_SONG) => p.builtIn.open(songId(song));

/** The songs that come with strdltn, for the Files of the web page. */
async function examples(p: Parts): Promise<ExampleSong[]> {
	await p.builtIn.load();
	return builtInSongs(p.builtIn.content);
}

/** Opens a song that comes with strdltn as a copy, or asks which. */
async function openExample(p: Parts, name?: string): Promise<void> {
	const picked = name ?? (await notices.pick((await examples(p)).map((song) => ({ label: song.title, description: song.group, detail: song.details, name: song.name })), { title: 'Open a demo or an example', searchDescription: true }))?.name;
	if (picked) await p.builtIn.open(songId(picked));
}

async function playDemoSong(p: Parts): Promise<void> {
	const song = await openDemo(p);
	const session = song && (await p.transport.engineFor(song));
	session?.play();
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
			await views.reveal(BROWSER_VIEW);
			p.browser.show({ category: 'midi' });
			return;
		case 'tryRender':
			return tryRender(p);
		case 'importProfile':
			return importProfile();
		case 'linuxPerformance':
			return p.check.show();
		case 'openManual':
			void desk.browse('https://github.com/alienmind/strdltn/releases/latest/download/strdltn-manual.pdf');
			return;
	}
}

async function tryRender(p: Parts): Promise<void> {
	const session = p.sessions.front() ?? p.sessions.last();
	if (session) return transportOn(session, 'render');
	await playDemoSong(p);
	void notices.tell('Click Render in Browser Controls (or run "strdltn: Render audio") to export .wav and .mp3 files.');
}

/** VS Code has no command that imports a profile file; the Profiles editor's Import Profile... takes an address. */
async function importProfile(): Promise<void> {
	await desk.copy(home.tool.at('dist', 'strdltn.code-profile').key);
	await desk.profiles();
	void notices.tell(`strdltn: click the arrow next to New Profile, Import Profile..., then Ctrl+V (the address of the profile is in the clipboard) and Enter; then Create at the bottom of the editor.`);
}
