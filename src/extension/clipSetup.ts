// The clip editors (piano roll and step sequencer) made and wired, with Render to .mid, which asks the same engines
// what a part plays, and the clip popup over a song's viewport.
import type { Disposable } from '#host';
import { Answers } from '../shared/answers';
import type { ClipHap } from '../shared/protocol';
import { ClipOpener } from './clipOpener';
import { ClipEditors } from './clips';
import { ClipSlot } from './clipSlot';
import { MidiExport } from './midiExport';
import type { Parts } from './parts';

export function setupClips(p: Parts): Disposable[] {
	const sessions = p.sessions;
	p.clipAnswers = new Answers<ClipHap[]>();
	p.clipSlot = new ClipSlot();
	p.clips = new ClipEditors(p.ends, p.output, {
		query: (document, label, from, cycles) => {
			const session = sessions.ready(document);
			return p.clipAnswers.ask((id) => !!session?.clipQuery(id, label, from, cycles), 3000);
		},
		evaluate: (document) => sessions.evaluateIfPlaying(document),
		isPlaying: (document) => sessions.isPlaying(document),
		play: (document) => sessions.play(document),
		midi: p.midi,
		machine: p.machine,
		// The armed part plays its input while armed: the engine is told, then plays the song again with it.
		monitor: (document, part) => {
			for (const session of sessions.all) if (session.document === document) session.post({ type: 'midiMonitor', ...part });
			sessions.evaluateIfPlaying(document);
		},
		dropSamples: (document, chain, clip, samples) => void p.sampleDrops.onClip(document, chain, clip, samples),
		renderMidi: (document, label) => void p.midiExport.render(document, { part: label }),
		surface: (document, title, chain, clip) => {
			const page = sessions.find(document.place, 'editor');
			return page && p.clipSlot.open(page, title, chain, clip);
		},
		taps: () => p.padTaps,
		catalog: () => p.browser.all(),
		selected: (document, chain) => p.rack.select(document, chain),
	});
	p.midiExport = new MidiExport(p.output, (document) => p.transport.engineFor(document));
	p.clipOpener = new ClipOpener(p.clips, {
		pageOf: (document) => sessions.find(document.place, 'editor'),
		frontPage: () => sessions.activeEditor(),
		showStrudel: (document) => p.transport.showStrudel(document),
		selectRack: (document, chain) => p.rack.select(document, chain),
	});
	return p.clipOpener.commands();
}
