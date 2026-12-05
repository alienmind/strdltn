// The Faders (MixerView) made and wired, with what it needs first: MIDI learn of knobs, the master limiter and
// automation. Its view docks in the panel or floats in a tab (Place), and its commands.
import * as vscode from 'vscode';
import { Switch } from '../shared/switch';
import { lf } from '../shared/sync';
import { Automation } from './automation';
import { KnobLearn } from './knobs';
import { cablesSwitch, registerFadersCables } from './fadersCables';
import { MixerView, type MixerActions } from './mixer';
import { registerMixerTitle } from './mixerTitle';
import type { Parts } from './parts';
import { followMeters } from './meterFollow';
import { FadersSight } from './fadersSight';
import { Place } from './surface';
import { transportOn } from './transport';

const LIMITER_KEY = 'strdltn.masterLimiter';

export function setupMixer(p: Parts): vscode.Disposable[] {
	const { context, output, sessions } = p;
	const evaluate = (document: vscode.TextDocument) => sessions.evaluateIfPlaying(document);
	p.knobs = new KnobLearn(p.midi, output, evaluate, (document, chain, button) => p.edits.toggleChain(document, chain, button));
	p.limiter = new Switch(context.globalState.get<boolean>(LIMITER_KEY, false), (on) => void context.globalState.update(LIMITER_KEY, on));
	p.limiter.onChange((on) => sessions.all.forEach((session) => session.setLimiter(on)));
	p.fadersCables = cablesSwitch();
	// Before the Mixer: its first read asks for the automation buttons of Music Controls.
	p.automation = new Automation(context, output, { evaluate });
	p.fadersSight = new FadersSight();
	p.mixer = new MixerView(context, output, { ...mixerSongs(p), ...mixerControls(p) });
	p.fadersSight.onChange((document) => {
		if (document === p.mixer.front()) p.mixer.sendSight();
	});
	p.mixerPlace = new Place(p.mixer, { viewId: 'strdltn.mixer', tabType: 'strdltn.mixerTab', title: 'strdltn::Faders', contextKey: 'strdltn.mixerFloating' });
	p.mixerPlace.onDidChangeVisible((visible) => {
		followMeters(p);
		if (visible) p.mixer.shown();
	});
	return [p.knobs, p.automation, p.fadersSight];
}

/** What the Mixer asks of the song it shows: its engine, its text, the cursor. */
function mixerSongs(p: Parts): Pick<MixerActions, 'reveal' | 'moveSlider' | 'evaluate' | 'learnKnob' | 'isPlaying' | 'busy' | 'hasError' | 'dropItem' | 'pointerEntered' | 'armPart' | 'visible' | 'frontChanged' | 'sight' | 'sightChanged'> {
	const sessions = p.sessions;
	return {
		reveal: (document, offset) => {
			void p.edits.revealOffset(document, offset);
			// A click on a strip's name: the Rack shows that part.
			p.rack.selectOffset(document, offset);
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
		dropItem: (document, info) => p.edits.dropOntoDocument(document, lf(document.getText()).length, info),
		pointerEntered: (document) => p.browser.pointerEntered(() => void p.edits.dropOntoDocument(document, lf(document.getText()).length, {})),
		armPart: (document, chain) => p.clips.armPart(document, chain),
		visible: () => p.mixerPlace?.visible ?? false,
		// Before the Place exists, the first song is read with no engine to tell.
		frontChanged: () => {
			p.stageCode.follow();
			if (p.mixerPlace) followMeters(p);
		},
		// The strips shown follow the editor's cursor; until the Place exists no engine is told what to meter.
		sight: (document, chains) => p.fadersSight.of(document, chains),
		sightChanged: () => {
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
			void vscode.commands.executeCommand('vscode.open', document.uri).then(() => vscode.commands.executeCommand(`strdltn.${action}`));
		},
		controls: (state) => p.browser.setControls(state),
		limiter: p.limiter,
		cables: p.fadersCables,
		machine: p.machine,
		automation: (document, action) => {
			if (action === 'record') p.automation.setArmed(!p.automation.armed);
			else if (document) void p.automation.reenable(document);
		},
		automationState: (document) => ({ armed: p.automation.armed, overridden: !!document && p.automation.view(document).overridden }),
	};
}

export function registerMixer(p: Parts): vscode.Disposable[] {
	return [
		// The Mixer keeps its page too, so its strips stay unfolded behind the Terminal tab.
		vscode.window.registerWebviewViewProvider('strdltn.mixer', p.mixerPlace, { webviewOptions: { retainContextWhenHidden: true } }),
		vscode.commands.registerCommand('strdltn.automation.record', () => p.automation.setArmed(!p.automation.armed)),
		vscode.commands.registerCommand('strdltn.automation.reenable', () => {
			const document = p.mixer.front();
			if (document) return p.automation.reenable(document);
		}),
		vscode.commands.registerCommand('strdltn.mixer.float', () => p.mixerPlace.float()),
		vscode.commands.registerCommand('strdltn.mixer.dock', () => p.mixerPlace.dock()),
		...registerMixerTitle(p.mixer),
		...registerFadersCables(p.fadersCables),
	];
}
