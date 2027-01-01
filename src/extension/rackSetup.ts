// The Devices view and its Rack (RackHost) made and wired. The Devices view keeps no page while hidden.
import type { Disposable } from '#host';
import { DevicesView } from './devices';
import type { Parts } from './parts';
import { PadTaps } from './padTaps';
import { tellParts } from './partChoice';
import { RackHost } from './rack';
import { registerDeviceAnimations } from './deviceAnimations';
import { SharedRack } from './sharedRack';
import { SurfaceDevices } from './surfaceDevices';

export function setupRack(p: Parts): Disposable[] {
	const sessions = p.sessions;
	const animations = registerDeviceAnimations();
	p.devices = new DevicesView(p.ends, p.output, (document) => sessions.evaluateIfPlaying(document));
	p.padTaps = new PadTaps({
		sound: (document, asked) => {
			const session = sessions.ready(document);
			session?.pads({ type: 'tap', ...asked });
			return !!session;
		},
		load: (document, asked) => sessions.ready(document)?.pads({ type: 'loadPads', ...asked }),
		heard: (document, at) => p.clips.heard(document, at),
		record: (document, chain, sound, at) => p.clips.recordTap(document, chain, sound, at),
		evaluate: (document) => sessions.evaluateIfPlaying(document),
		changed: (document) => {
			p.rack.send();
			p.clips.tapsChanged(document);
		},
	});
	const shared = (p.sharedRack = new SharedRack(p));
	p.rack = new RackHost(p.ends, {
		front: () => p.mixer.front(),
		moveSlider: (_document, index, value) => p.mixer.moveSlider(index, value),
		evaluate: (document) => sessions.evaluateIfPlaying(document),
		isPlaying: (document) => sessions.isPlaying(document),
		spectrum: (document, labels) => {
			for (const session of sessions.all) session.spectrum(session.document === document ? labels : []);
		},
		reveal: (document, offset) => void p.edits.revealOffset(document, offset),
		post: (message) => {
			p.devices.postView(message.type === 'racks' ? { ...message, shared: shared.view() } : message);
			p.surfaceDevices?.heard(message);
			if (message.type === 'racks') tellParts(p, 'devices');
		},
		openClip: (document, chain) => void p.clipOpener.open(document, chain),
		taps: () => p.padTaps,
		catalog: () => p.browser.all(),
		machine: p.machine,
		midi: p.midi,
		armPart: (document, chain) => p.clips.armPart(document, chain),
		session: (document) => sessions.ready(document),
		signatures: () => shared.signatures(),
		addFunction: (text, chain, kind) => shared.callEdits(text, chain, kind),
		// A clip launched by hand is the one that plays.
		playingClip: (document, chain) => p.surfaceDevices?.clips.launched(document, chain)?.clip ?? p.clips.playingClip(document, chain),
		animations: animations.on,
		shown: (document, count) => p.partsShown.of('devices', document, count),
		visible: () => p.devices.visible || !!p.controlSurfaces?.showsDevices,
	});
	p.surfaceDevices = new SurfaceDevices(p);
	p.devices.setRack(p.rack, p.surfaceDevices, shared);
	// A page that is not retained goes with its hidden view without a word: the spectrum it asked for stops here, and
	// the page loaded again on show asks for it again.
	p.devices.place.onDidChangeVisible((visible) => visible || p.rack.pageGone());
	animations.on.onChange(() => p.rack.sendAnimations());
	return [...animations.disposables, p.surfaceDevices, p.midi.onPorts((ports) => p.rack.setMidiPorts(ports)), p.devices.place.fill()];
}
