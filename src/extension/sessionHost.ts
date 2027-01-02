// What every engine (a Session: a Strudel editor tab or a stage) reports to, and where each report goes: the views that
// follow the clock, the clip editors, the Arrangement, the tutorial, the Devices view.
import { desk, notices, project, tabs } from '#host';
import { findFunction } from '../shared/functionHelp';
import { removeMapping } from './mappings';
import { metersWanted } from './meterFollow';
import { PadLoads } from './padLoads';
import type { Parts } from './parts';
import { refreshLaunched } from './launchedClips';
import { saveAudio } from './render';
import type { Session, SessionHost } from './session';
import { tourPages } from './tourPages';

export function createSessionHost(p: Parts): SessionHost {
	return {
		output: p.output,
		packs: p.packs,
		firmwareCache: p.firmwareCache,
		midi: p.midi,
		engineSilent: () => p.remoteEngine.active,
		onDispose: (session) => {
			p.sessions.all.delete(session);
			p.audioThread.forget(session);
			p.remoteEngine.closed(session);
			// Another view of the song has its plugins now.
			p.plugins.follow(session);
			p.devices.forget(session);
			p.audioTakes.gone(session);
			p.clipSlot.pageGone(session);
			if (session.viewMode !== 'strudel') p.arrangement.setPage(session.document.key, undefined);
			p.status.update();
		},
		onSounds: (list) => {
			p.browser.setSounds(list);
			p.sounds.rememberSoon(list);
		},
		onState: (session) => {
			p.remoteEngine.state(session);
			stopRivals(p, session);
			stateChanged(p, session);
			p.plugins.follow(session);
			p.strip.changed(session);
		},
		onPlugins: (session, message) => p.plugins.receive(session, message),
		onAudio: (session, kind, wav, info) => audioCameBack(p, session, kind, wav, info),
		...playbackReports(p),
		...pageReports(p),
		...tutorialReports(p),
		...deviceReports(p),
	};
}

/** What the engine reports while it plays: the clock, the levels, what each part plays, the knobs. */
function playbackReports(p: Parts): Partial<SessionHost> {
	return {
		// Every engine loads the same packs, so the list of the engine that spoke last is the list.
		onScopes: (document, scopes) => {
			p.mixer.setScopes(document, scopes);
			p.controlSurfaces.scopes(document, scopes);
		},
		onClock: (document, clock) => {
			p.clips.setClock(document, clock);
			p.rack.clockTick(document, clock.cycle, clock.cps);
			p.mixer.setClock(document, clock);
			if (document === p.mixer.front()) p.partsShown.follow(document, clock.cycle);
			p.arrangement.setClock(document, clock);
			p.automation.setClock(document, clock);
		},
		onActivity: (document, report) => p.arrangement.setActivity(document, report),
		activityWanted: () => p.sessions.activityWanted,
		metersWanted: (session) => metersWanted(p, session),
		onJump: (document, jump) => p.arrangement.setJump(document, jump),
		onClipLaunches: (document, launches) => p.arrangement.setClipLaunches(document, launches),
		limiterEnabled: () => p.limiter.on,
		onSliderLive: (document, from, value, id) => {
			if (id !== undefined) p.remoteEngine.slider(document, id, value);
			p.rack.sliderLive(document, from, value);
			p.mixer.sliderLive(document, from, value);
			p.automation.sliderLive(document, from, value);
			p.controlSurfaces.sliderLive(document, from, value);
		},
		onKnobGhost: (document, from, value) => p.mixer.knobGhost(document, from, value),
		onPost: (session, message) => p.remoteEngine.forward(session, message),
		onKnobLearn: (document, from, toggle) => p.knobs.learn(document, from, toggle),
		onMappingRemove: (session, cc, line) => removeMapping(session, p.knobs, cc, line),
		onToggleChain: (document, chain, button) => p.edits.toggleChain(document, chain, button),
		onEvaluated: (session, ok, code, at) => {
			p.remoteEngine.evaluated(session, ok, code, at);
			p.clips.evaluated(session.document);
			p.controlSurfaces.evaluated(session.document);
			if (ok) p.rack.songEvaluated(session.document);
			if (ok) refreshLaunched(p, session.document);
			p.stageCode.follow();
		},
		onClipHaps: (_session, id, haps) => p.clipAnswers.answer(id, haps),
		onLensHaps: (answer) => p.rack.lens.answer(answer),
		onMidiHaps: (_session, answer) => p.midiExport.answer(answer),
		onSongCompared: (answer) => p.songSplit.answers.answer(answer.id, answer),
		onAudioMeasured: (answer) => p.measureAudio.answer(answer),
	};
}

/** A page that shows the Arrangement or the Session, in its viewport or beside it, gets the song's parts. */
function feedPage(p: Parts, session: Session): void {
	p.arrangement.setPage(session.document.key, session.viewMode === 'strudel' && !session.panes ? undefined : (message) => session.arrangement(message));
}

/** What the page of a song asks: a clip editor, a view mode, help, a drop. */
function pageReports(p: Parts): Partial<SessionHost> {
	return {
		onOpenClip: (document, chain, cursor) => void p.clipOpener.open(document, chain, { cursor }),
		onClipEditor: (session, message) => p.clipSlot.fromPage(session, message),
		onFront: () => p.viewModes?.follow(),
		onViewMode: (session, mode) => {
			feedPage(p, session);
			p.viewModes.follow();
			p.tour.viewMode(session.document, mode);
			if (mode !== 'strudel') p.surfaceDevices.leavePads();
		},
		onSongPanes: (session) => feedPage(p, session),
		onStrip: (session, ask) => p.strip.take(session, ask),
		onArrangement: (session, message) => {
			// The Clips view came to the front, or a hand is in it: the pads are its clips again.
			if (message.type !== 'state' && message.type !== 'log') p.surfaceDevices.leavePads();
			p.arrangement.fromPage(session.document, message);
		},
		onViewJump: (session, offset) => p.viewModes.jumped(session.document, offset),
		functionDoc: (name) => findFunction(p.browser.functionDocs(), name),
		onReady: (session) => {
			p.plugins.ready(session);
			p.strip.send(session);
			if (session.mode === 'editor') p.viewModes.pageReady(session);
			if (session.mode === 'editor') p.tutorial.pageReady(session.document);
			if (session.mode === 'editor') tourPages.attach('editor', session.panel.page, session.document.place);
			p.clipSlot.pageReady(session);
			p.surfaceDevices?.loadPads();
		},
		onDrop: (document, offset, info) => p.edits.dropOntoDocument(document, offset, info),
		onInserted: (document, part) => p.edits.sayInserted(document, part),
		onDropSamples: (document, offset, samples) => void p.sampleDrops.onCode(document, offset, samples),
		onPointerEnter: (document, offset) => p.browser.pointerEntered(() => void p.edits.dropOntoDocument(document, offset, {})),
		onCaret: (session, offset, anchor) => {
			p.surfaceDevices.leavePads();
			p.rack.selectRanges(session.document, [{ from: anchor, to: offset }]);
			p.fadersSight.selectRanges(session.document, [{ from: anchor, to: offset }]);
			p.stageCode.caret(session.document, offset, anchor);
		},
	};
}

function tutorialReports(p: Parts): Partial<SessionHost> {
	return {
		onTutorial: (session, action) => void p.tutorial.action(session.document, action),
		onTutorialHaps: (_session, answer) => p.tutorialAnswers.answer(answer.id, answer),
		onTutorialView: (session, view) => p.tutorial.viewReported(session.document, view),
		onTutorialPlace: (place) => p.tutorial.setPlace(place),
	};
}

/** The firmwares an engine runs, their stored files and screens, and the spectrum for the Rack. */
function deviceReports(p: Parts): Partial<SessionHost> {
	const padLoads = new PadLoads();
	return {
		onWantEmuWasm: () => p.market.emuWasmFile().catch(() => undefined),
		onFirmwareStoreRead: (session, firmware) => p.firmwareStore.read(session.document.place, firmware),
		onFirmwareStore: (session, firmware, name, data) => void p.firmwareStore.write(session.document.place, firmware, name, data),
		onDevices: (session, list) => p.devices.setDevices(session, list),
		onFrame: (session, key, px, values) => p.devices.frame(session, key, px, values),
		onPartLive: (session, message) => {
			if (message.type === 'take') p.audioTakes.heard(session, message.take);
			else if (message.type === 'padLoad') padLoads.heard(message.load);
			else p.rack.partLive(session.document, message);
		},
	};
}

/** One song, one engine: a song that starts in one engine stops in every other engine that plays it. */
function stopRivals(p: Parts, session: Session): void {
	if (!session.started) return;
	for (const rival of p.sessions.rivals(session)) {
		p.output.line(`[engines] ${project.label(session.document.place)}: plays in the ${session.mode} now, so it stops in the ${rival.mode}`);
		rival.stop();
	}
}

/**
 * A song started or stopped, or its error changed. A song that starts brings the Mixer to the front, where its levels
 * are. Not when the Arrangement or the Devices tab is in front: a scene launched from a stopped song starts it, and
 * that view must stay.
 */
function stateChanged(p: Parts, session: Session): void {
	const { document, started } = session;
	p.mixer.setPlaying(document, started);
	p.rack.playingChanged(document);
	p.arrangement.setPlaying(document, started);
	if (!started && document === p.mixer.front()) p.partsShown.follow(document, undefined);
	p.clips.setPlaying(document, started);
	p.surfaceDevices.take.playing(document, started);
	p.automation.setPlaying(document, p.sessions.isPlaying(document));
	p.audioThread.follow();
	p.stageCode.follow();
	if (p.status.stateChanged(session) && !p.arrangement.visible && !p.devices.visible) void p.mixerPlace.reveal();
}

/** A recording or a render came back: written next to the song as .wav and .mp3, and said so. */
async function audioCameBack(p: Parts, session: Session, kind: 'record' | 'render', wav: Uint8Array, info: { seconds: number; peak?: number }): Promise<void> {
	try {
		const files = await saveAudio(session.document, kind, wav);
		if (!files.length) return;
		const clipped = info.peak !== undefined && info.peak > 1 ? `, clipped: it peaked at ${info.peak.toFixed(2)} of full scale` : '';
		p.output.line(`${kind}: ${files.map((f) => project.label(f)).join(', ')} (${info.seconds.toFixed(1)} s${clipped})`);
		void p.songs.refresh();
		const name = files[0]?.path.split('/').pop();
		void notices.tell(`strdltn: ${kind === 'render' ? 'rendered' : 'recorded'} ${name} and its .mp3 (${info.seconds.toFixed(1)} s${clipped})`, 'Play', 'Reveal').then((choice) => {
			if (!files[0]) return;
			if (choice === 'Play') void tabs.show(files[0]);
			if (choice === 'Reveal') void desk.showFile(files[0]);
		});
	} catch (error) {
		void notices.fail(`strdltn: could not write the ${kind === 'render' ? 'render' : 'recording'}: ${(error as Error).message}`);
	}
}
