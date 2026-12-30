// The Devices view and its Rack (RackHost) made and wired. The Devices view keeps no page while hidden.
import type { Disposable } from '#host';
import * as vscode from 'vscode';
import { DevicesView } from './devices';
import type { Parts } from './parts';
import { RackHost } from './rack';
import { registerDeviceAnimations } from './deviceAnimations';

export function setupRack(p: Parts): Disposable[] {
	const sessions = p.sessions;
	const animations = registerDeviceAnimations();
	p.devices = new DevicesView(p.context, p.output, (document) => sessions.evaluateIfPlaying(document));
	p.rack = new RackHost(p.context, {
		front: () => p.mixer.front(),
		moveSlider: (_document, index, value) => p.mixer.moveSlider(index, value),
		evaluate: (document) => sessions.evaluateIfPlaying(document),
		isPlaying: (document) => sessions.isPlaying(document),
		spectrum: (document, labels) => {
			for (const session of sessions.all) session.spectrum(session.document === document ? labels : []);
		},
		reveal: (document, offset) => void p.edits.revealOffset(document, offset),
		post: (message) => p.devices.postView(message),
		openClip: (document, chain) => void p.clipOpener.open(document, chain),
		preview: (name) => p.edits.previewSound(name, 0),
		catalog: () => p.browser.all(),
		machine: p.machine,
		midi: p.midi,
		armPart: (document, chain) => p.clips.armPart(document, chain),
		session: (document) => sessions.ready(document),
		signatures: () => p.browser.functionDocs(),
		playingClip: (document, chain) => p.clips.playingClip(document, chain),
		animations: animations.on,
		visible: () => p.devices.visible,
	});
	p.devices.setRack(p.rack);
	// A page that is not retained goes with its hidden view without a word: the spectrum it asked for stops here, and
	// the page loaded again on show asks for it again.
	p.devices.place.onDidChangeVisible((visible) => visible || p.rack.pageGone());
	animations.on.onChange(() => p.rack.sendAnimations());
	return [...animations.disposables, p.midi.onPorts((ports) => p.rack.setMidiPorts(ports)), vscode.window.registerWebviewViewProvider('strdltn.devices', p.devices.place)];
}
