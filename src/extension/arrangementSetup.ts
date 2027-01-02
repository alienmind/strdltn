// The Arrangement and the Session (ArrangementView) made and wired, the view modes of a song tab, and the parts of the
// code editor that go with them: function help, MIDI mappings, part shading.
import { actions, type Disposable, Signal, type Song, texts } from '#host';
import { ArrangementView } from './arrangement';
import { AudioTakes, inVsCode } from './audioTakes';
import { ClipMidi } from './clipMidi';
import { registerMappings } from './mappings';
import type { Parts } from './parts';
import { SongSplit } from './songSplit';
import { followPart, setupPartChoice, showDevices } from './partChoice';
import { ViewModes } from './viewModes';

const NO_MICROPHONE = 'strdltn: VS Code gives a song\'s tab no microphone. Set strdltn.experimental.engineHost to browser, record in the web version, or drop an audio file on the cell.';

/** What the text editor of the host shows of a song's parts, and Collapse and Expand in either editor. */
function textEditorParts(p: Parts): Disposable[] {
	const fold = (on: boolean) => (p.sessions.activeEditor()?.foldParts(on) ? undefined : texts.fold(on));
	const waiting = new Signal<Song>();
	return [
		actions.register('strdltn.parts.collapse', () => fold(true)),
		actions.register('strdltn.parts.expand', () => fold(false)),
		p.knobs.onLearning(({ document }) => waiting.fire(document)),
		texts.extend({ docs: () => p.browser.functionDocs(), waiting: (song) => p.knobs.waiting(song), onWaiting: waiting.on, learn: (song, from) => void p.knobs.learn(song, from, true), dropped: (song, offset, item) => p.edits.dropped(song, offset, item) }),
	];
}

/** Takes of a microphone into the cells of the Session. */
function createTakes(p: Parts): AudioTakes {
	const { sessions } = p;
	const takes = new AudioTakes(p.output, {
		engine: (song) => sessions.readyAndPlaying(song) ?? sessions.ready(song),
		blocked: () => (inVsCode() && !p.remoteEngine.active ? Promise.resolve(NO_MICROPHONE) : undefined),
		elsewhere: () => (p.remoteEngine.active ? p.remoteEngine : undefined),
		sections: (song) => p.arrangement.sections(song),
		parts: (song) => p.arrangement.partLanes(song),
		write: (song, take, place) => p.sampleDrops.onTake(song, take, place),
	});
	p.ends.push(takes.onChange(() => p.arrangement.takeChanged()));
	return takes;
}

export function setupArrangement(p: Parts): Disposable[] {
	const sessions = p.sessions;
	p.clipMidi = new ClipMidi(p.output, p.midiExport, (document) => sessions.evaluateIfPlaying(document));
	p.audioTakes = createTakes(p);
	p.arrangement = new ArrangementView(p.ends, p.output, {
		want: (on) => sessions.wantActivity(on),
		show: (mode) => p.viewModes.show(mode),
		seek: (document, cycle) => sessions.ready(document)?.seek(cycle),
		launch: (document, message) => {
			const session = sessions.readyAndPlaying(document);
			session?.launch(message);
			return !!session;
		},
		toggleChain: (document, chain, button) => p.edits.toggleChain(document, chain, button),
		openClip: (document, chain, bar, clip) => void p.clipOpener.open(document, chain, { from: bar, clip }),
		addPart: () => {
			p.browser.show({ category: 'all', group: undefined, color: undefined, query: '', chips: [] });
			void p.browser.focusSearch();
		},
		devices: (chain, quiet) => void (quiet ? followPart(p, chain) : showDevices(p, chain)),
		reveal: (document, offset) => void p.edits.revealOffset(document, offset),
		evaluate: (document) => sessions.evaluateIfPlaying(document),
		isPlaying: (document) => sessions.isPlaying(document),
		play: (document) => sessions.play(document),
		clipMidi: (document, part, message) => p.clipMidi.handle(document, part, message),
		dropSamples: (document, place, samples, scenes) => void p.sampleDrops.onGrid(document, place, samples, scenes),
		dropOnClip: (document, chain, clip, samples) => void p.sampleDrops.onClip(document, chain, clip, samples),
		takes: p.audioTakes,
		// Parts made after this one are not there yet for the song that is in front at the start.
		fronted: (document) => setTimeout(() => p.songSplit.fronted(document), 0),
		automation: (document) => p.automation.view(document),
		automationPoints: (document, key, points) => p.automation.setPoints(document, key, points),
		automationOn: (document, key, on) => p.automation.setOn(document, key, on),
	});
	p.songSplit = new SongSplit(p.output, {
		engineFor: (document) => p.transport.engineFor(document),
		front: () => sessions.front()?.document ?? sessions.last()?.document,
		stop: (document) => p.transport.stopAll(...[...sessions.all].filter((s) => s.document === document)),
	});
	p.viewModes = new ViewModes({
		frontPage: () => sessions.activeEditor(),
		pageOf: (uri) => sessions.find(uri, 'editor'),
		toggleEditor: () => p.transport.toggleMode(),
		toggleDetail: () => void actions.run('strdltn.clip.open'),
	});
	return [
		p.automation.onDidChange((uri) => {
			p.mixer.refreshControls();
			p.arrangement.automationChanged(uri);
		}),
		p.viewModes,
		...setupPartChoice(p),
		...p.songSplit.register(),
		...registerMappings({
			front: () => p.mixer.front(),
			pageOf: (document) => [...sessions.all].find((s) => s.document === document && s.mode === 'editor' && s.panel.visible),
			knobs: p.knobs,
		}),
		...textEditorParts(p),
	];
}
