// Experiment: switches that take out, one at a time, the layers we put around the song's patterns and superdough's
// output, to size what each costs while a song plays. Read once from the build (STRDLTN_PERF in the environment of
// `node scripts/build.mjs`), comma separated:
//
//   noclip    `.p` does not wrap a part in the clip launcher's pattern (Session launches stop working)
//   nolabel   `.p` does not copy each note's value to add the part's label (per-part meters go blank)
//   notag     `.p` is upstream's, untouched (implies noclip and nolabel; the Arrangement gets no parts)
//   nometer   no per-part meter (gain, splitter, two analysers) and no getOrbit proxy in superdough's graph
//   nohit     the output does not count notes for the pump meter
//   plainout  the output is upstream's webaudioOutput, nothing around it (implies nometer and nohit)
declare const __STRDLTN_PERF__: string;

const text = typeof __STRDLTN_PERF__ === 'string' ? __STRDLTN_PERF__ : '';
const flags = new Set(text.split(',').map((s) => s.trim()).filter(Boolean));

export const gap = {
	text,
	noTag: flags.has('notag'),
	noClip: flags.has('noclip') || flags.has('notag'),
	noLabel: flags.has('nolabel') || flags.has('notag'),
	plainOut: flags.has('plainout'),
	noMeter: flags.has('nometer') || flags.has('plainout'),
	noHit: flags.has('nohit') || flags.has('plainout'),
};
