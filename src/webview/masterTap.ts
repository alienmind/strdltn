// The master of the song: the one node the speakers, the limiter, the recorder and the meters listen to. superdough's
// `destinationGain` goes to it through the song's master plugins (plugins/songPlugins.ts), so everybody hears the same
// mix and nobody has to follow a change of the chain. superdough makes a new `destinationGain` when it resets, straight to
// the speakers: the next call puts the master behind it again.
import * as strudelWebaudio from '@strudel/webaudio';

interface Master {
	context: BaseAudioContext;
	out: GainNode;
	source: AudioNode;
}

let master: Master | undefined;
let inserts: AudioNode[] = [];

function wire({ source, out }: Master): void {
	source.disconnect();
	let from = source;
	// A node of an AudioContext that is gone cannot be connected to this one.
	for (const node of inserts.filter((insert) => insert.context === out.context)) {
		node.disconnect();
		from.connect(node);
		from = node;
	}
	from.connect(out);
}

/** The node the whole mix comes out of, undefined before superdough has an output. */
export function masterTap(): AudioNode | undefined {
	const source = (strudelWebaudio.getSuperdoughAudioController() as { output?: { destinationGain?: AudioNode } } | undefined)?.output?.destinationGain;
	if (!source || source.context instanceof OfflineAudioContext) return source;
	if (master?.source === source) return master.out;
	const context = source.context;
	let out = master?.context === context ? master.out : undefined;
	if (!out) {
		out = new GainNode(context);
		out.connect(context.destination);
	}
	master = { context, out, source };
	wire(master);
	return out;
}

/** The chain between superdough's output and the master, in order. Changed in one go, so the sound does not stop. */
export function setMasterInserts(nodes: AudioNode[]): void {
	const gone = inserts.filter((node) => !nodes.includes(node));
	inserts = nodes;
	const known = master?.source;
	// A first call wires the new chain itself.
	if (masterTap() && master && master.source === known) wire(master);
	for (const node of gone) node.disconnect();
}
