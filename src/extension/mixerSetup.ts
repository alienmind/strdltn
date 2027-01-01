// The Faders (MixerView) made and wired, with what it needs first: MIDI learn of knobs, the master limiter and
// automation. Its view docks in the panel or floats in a tab (Mount), and its commands.
import { actions, type Disposable, type Song, stores, tabs } from '#host';
import { Switch } from '../shared/switch';
import { Automation } from './automation';
import { KnobLearn } from './knobs';
import { fadersExtras, registerFadersExtras } from './fadersExtras';
import { MixerView } from './mixer';
import type { MixerActions } from './mixerActions';
import { registerMixerTitle } from './mixerTitle';
import type { Parts } from './parts';
import { followMeters } from './meterFollow';
import { FadersSight } from './fadersSight';
import { makePartsShown, tellParts } from './partChoice';
import { StripHost } from './strip';
import { Mount } from './surface';
import { transportOn } from './transport';

const LIMITER_KEY = 'strdltn.masterLimiter';

export function setupMixer(p: Parts): Disposable[] {
	const { ends, output, sessions } = p;
	const evaluate = (document: Song) => sessions.evaluateIfPlaying(document);
	p.knobs = new KnobLearn(p.midi, output, evaluate, (document, chain, button) => p.edits.toggleChain(document, chain, button));
	p.limiter = new Switch(stores.user.get<boolean>(LIMITER_KEY, false), (on) => void stores.user.set(LIMITER_KEY, on));
	p.limiter.onChange((on) => sessions.all.forEach((session) => session.setLimiter(on)));
	p.fadersExtras = fadersExtras();
	// Before the Mixer: its first read asks for the automation buttons of Music Controls.
	p.automation = new Automation(ends, output, { evaluate });
	p.strip = new StripHost(p);
	p.partsShown = makePartsShown(p);
	p.fadersSight = new FadersSight();
	p.mixer = new MixerView(ends, output, { ...mixerSongs(p), ...mixerControls(p) });
	p.fadersSight.onChange((document) => {
		if (document === p.mixer.front()) p.mixer.sendSight();
	});
	p.mixerPlace = new Mount(p.mixer, { viewId: 'strdltn.mixer', tabType: 'strdltn.mixerTab', title: 'strdltn::Faders', contextKey: 'strdltn.mixerFloating', keep: true });
	p.mixerPlace.onDidChangeVisible((visible) => {
		followMeters(p);
		if (visible) p.mixer.shown();
	});
	return [p.knobs, p.automation, p.fadersSight];
}

/** What the Mixer asks of the song it shows: its engine, its text, the cursor. */
function mixerSongs(p: Parts): Pick<MixerActions, 'movePart' | 'reveal' | 'moveSlider' | 'evaluate' | 'learnKnob' | 'isPlaying' | 'busy' | 'hasError' | 'dropItem' | 'pointerEntered' | 'armPart' | 'visible' | 'frontChanged' | 'sight' | 'sightChanged'> {
	const sessions = p.sessions;
	return {
		movePart: (document, label, from, before) => void p.arrangement.moveStrip(document, label, from, before),
		reveal: (document, offset) => {
			void p.edits.revealOffset(document, offset);
			// A click on a strip's name: the Rack shows that part.
			p.rack.selectOffset(document, offset);
			p.surfaceDevices.touchedElsewhere('faders');
		},
		moveSlider: (document, index, from, value) => {
			const session = sessions.ready(document);
			session?.moveSlider(index, from, value);
			return !!session;
		},
		evaluate: (document) => sessions.evaluateIfPlaying(document),
		learnKnob: (document, from, toggle) => p.knobs.learn(document, from, toggle),
		isPlaying: (document) => sessions.isPlaying(document),
		busy: (document) => {
			const of = [...sessions.all].filter((s) => s.document === document);
			return { recording: of.some((s) => s.recording), rendering: of.some((s) => s.rendering) };
		},
		hasError: (document) => [...sessions.all].some((s) => s.document === document && !!s.error),
		dropItem: (document, info) => p.edits.dropOntoDocument(document, document.text.length, info),
		pointerEntered: (document) => p.browser.pointerEntered(() => void p.edits.dropOntoDocument(document, document.text.length, {})),
		armPart: (document, chain) => p.clips.armPart(document, chain),
		visible: () => p.mixerPlace?.visible ?? false,
		// Before the Mount exists, the first song is read with no engine to tell.
		frontChanged: () => {
			p.stageCode.follow();
			if (p.mixerPlace) followMeters(p);
		},
		// The strips shown follow the editor's cursor; until the Mount exists no engine is told what to meter.
		sight: (document, chains) => p.partsShown.of('mixer', document, chains.length) ?? p.fadersSight.of(document, chains),
		sightChanged: () => {
			tellParts(p, 'mixer');
			if (p.mixerPlace) followMeters(p);
		},
	};
}

/** Music Controls in the Mixer: the transport, the limiter, the machine controls, automation. */
function mixerControls(p: Parts): Omit<MixerActions, keyof ReturnType<typeof mixerSongs>> {
	return {
		transport: (document, action) => {
			const session = document && p.sessions.ready(document);
			// Stop in Music Controls is the window's Stop: every engine, a clip take and the previews.
			if (action === 'stop') return p.transport.stopAll(...p.sessions.all);
			if (!document) return;
			if (action === 'renderMidi') return void p.midiExport.render(document, {});
			if (session) return transportOn(session, action);
			// No engine has the song yet: open it and do it there, as the buttons of its title would.
			void tabs.show(document.place).then(() => actions.run(`strdltn.${action}`));
		},
		controls: (state) => {
			p.browser.setControls(state);
			p.strip.show(state);
		},
		limiter: p.limiter,
		extras: p.fadersExtras,
		machine: p.machine,
		automation: (document, action) => {
			if (action === 'record') p.automation.setArmed(!p.automation.armed);
			else if (document) void p.automation.reenable(document);
		},
		automationState: (document) => ({ armed: p.automation.armed, overridden: !!document && p.automation.view(document).overridden }),
	};
}

export function registerMixer(p: Parts): Disposable[] {
	return [
		// The Mixer keeps its page too, so its strips stay unfolded behind the Terminal tab.
		p.mixerPlace.fill(),
		// Without an entry in the palette: Ctrl+Z on the web page, where a view of the song has the keys and no editor does.
		...(['undo', 'redo'] as const).map((action) => actions.register(`strdltn.song.${action}`, () => p.mixer.control({ type: 'transport', action }))),
		actions.register('strdltn.automation.record', () => p.automation.setArmed(!p.automation.armed)),
		actions.register('strdltn.automation.reenable', () => {
			const document = p.mixer.front();
			if (document) return p.automation.reenable(document);
		}),
		actions.register('strdltn.mixer.float', () => p.mixerPlace.float()),
		actions.register('strdltn.mixer.dock', () => p.mixerPlace.dock()),
		...registerMixerTitle(p.mixer),
		...registerFadersExtras(p.fadersExtras),
	];
}
