import assert from 'node:assert/strict';
import test from 'node:test';
import type { Edits } from '../chains.ts';
import { readChains } from '../chains.ts';
import { engineLabel, formatRackValue, rackAddEdits, rackBypassEdits, rackCurveEdits, rackOrderEdits, rackPinEdits, rackRemoveEdits, rackSlopeEdits, rackValueEdits } from './edits.ts';
import { readRack } from './read.ts';
import { must } from '../must.ts';

function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	let out = code;
	for (const edit of [...result.edits].sort((a, b) => b.from - a.from)) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
	return out;
}

const lead = '$lead: note("c3 e3").s("sawtooth").fast(2).lpf(800).lpq(4).room(.3).delay(.4).delaytime(.25)\n';

test('cards go pattern FX, source, audio FX in superdough order, then sends', () => {
	const rack = readRack(lead, 0)!;
	assert.deepEqual(
		rack.cards.map((c) => c.id),
		['p0', 'source', 'src0', 'lpf', 'delay', 'room'],
	);
	assert.equal(rack.name, 'lead');
	const lowpass = rack.cards.find((c) => c.kind === 'lpf')!;
	assert.deepEqual(
		lowpass.params.map((p) => [p.name, p.kind, p.value]),
		[
			['lpf', 'literal', 800],
			['lpq', 'literal', 4],
			['lpenv', 'missing', undefined],
		],
	);
	const delay = rack.cards.find((c) => c.kind === 'delay')!;
	assert.deepEqual(delay.params.map((p) => [p.name, p.label, p.value]), [
		['delay', 'Mix', 0.4],
		['delaytime', 'Time', 0.25],
		['delayfeedback', 'Feedback', undefined],
	]);
	// Code order does not matter for audio FX: written backwards, the same order.
	const backwards = readRack('$a: s("bd").room(.5).delay(.2).crush(4).lpf(500)\n', 0)!;
	assert.deepEqual(backwards.cards.map((c) => c.kind), ['source', 'lpf', 'crush', 'delay', 'room']);
	assert.deepEqual(rack.filter, { bands: [{ type: 'lowpass', freq: 800, q: 4 }], slope: '12db' });
});

test('a number beyond the range of its knob widens the range, so the knob says what plays', () => {
	const param = (code: string, name: string) => readRack(code, 0)!.cards.flatMap((c) => c.params).find((p) => p.name === name)!;
	const lpdepth = param('$a: s("saw").lpf(400).lpdepth(12)\n', 'lpdepth');
	assert.deepEqual([lpdepth.value, lpdepth.min, lpdepth.max], [12, 0, 12]);
	const inside = param('$a: s("saw").lpf(400).lpdepth(2)\n', 'lpdepth');
	assert.deepEqual([inside.min, inside.max], [0, 8]);
	const below = param('$a: s("saw").gain(-1)\n', 'gain');
	assert.deepEqual([below.min, below.max], [-1, 2]);
	// A knob on a logarithmic scale cannot start at zero.
	assert.ok(param('$a: s("saw").lpf(0)\n', 'lpf').min > 0);
});

test('each call of the Source is its own card, in the order of the code, before the Amp Envelope', () => {
	const pad = '$pad: chord(CHORDS).voicing().slow(2).s("vibefm1:obervave").octave(3).release(.4).attack(.1)\n';
	const rack = readRack(pad, 0)!;
	assert.deepEqual(
		rack.cards.map((c) => [c.id, c.title]),
		[['p0', 'slow'], ['source', 'chord'], ['src0', 'voicing'], ['src1', 's'], ['src2', 'octave'], ['adsr', 'Amp Envelope']],
	);
	assert.equal(must(rack.cards.find((c) => c.kind === 's')!.params[0], 'params[0]').text, '"vibefm1:obervave"');
	assert.ok(rack.cards.filter((c) => c.section === 'source' && c.kind !== 'adsr').every((c) => !c.bypassable));
	assert.equal(apply(pad, rackValueEdits(pad, 0, [{ card: 'src2', param: 'octave', value: 4 }])), pad.replace('.octave(3)', '.octave(4)'));
});

test('aliases and related calls make one card; the later of two calls wins', () => {
	const rack = readRack('$a: s("bd").dist(2).distvol(.3).cutoff(400).resonance(2).size(4).room(.2).lpf(900)\n', 0)!;
	const distort = rack.cards.find((c) => c.kind === 'distort')!;
	assert.deepEqual(distort.params.filter((p) => p.kind !== 'missing').map((p) => [p.name, p.call, p.value]), [
		['dist', 'dist', 2],
		['distvol', 'distvol', 0.3],
	]);
	const lowpass = rack.cards.find((c) => c.kind === 'lpf')!;
	assert.equal(lowpass.calls.length, 3);
	assert.equal(lowpass.params.find((p) => p.name === 'lpf')?.value, 900);
	assert.equal(lowpass.params.find((p) => p.name === 'lpq')?.call, 'resonance');
	assert.deepEqual(rack.cards.find((c) => c.kind === 'room')!.params.map((p) => p.name).slice(0, 2), ['room', 'size']);
});

test('sliders, constants and modulated values', () => {
	const song = 'const CUT = slider(1200, 200, 4000)\n$a: s("saw").lpf(CUT).lpq(slider(3, 0, 20)).room(sine.range(0, .5)).hpf("<100 400>")\n';
	const model = readChains(song);
	assert.ok(!('error' in model));
	const rack = readRack(song, 0)!;
	const lp = rack.cards.find((c) => c.kind === 'lpf')!;
	assert.deepEqual(lp.params.slice(0, 2).map((p) => [p.kind, p.slider, p.value, p.min, p.max]), [
		['slider', 0, 1200, 200, 4000],
		['slider', 1, 3, 0, 20],
	]);
	assert.equal(must(rack.cards.find((c) => c.kind === 'room')!.params[0], 'params[0]').kind, 'modulated');
	const hp = must(rack.cards.find((c) => c.kind === 'hpf')!.params[0], 'params[0]');
	assert.equal(hp.kind, 'modulated');
	// The curve draws a modulated cutoff between its values, with a ghost at each.
	const band = rack.filter!.bands.find((b) => b.type === 'highpass')!;
	assert.deepEqual(band.ghosts, [100, 400]);
	assert.equal(band.modulated, true);
	assert.equal(Math.round(band.freq), 200);
	// A modulated value is refused, a slider's number is written in its call.
	assert.ok('refused' in rackValueEdits(song, 0, [{ card: 'room', param: 'room', value: 0.2 }]));
	assert.equal(apply(song, rackValueEdits(song, 0, [{ card: 'lpf', param: 'lpq', value: 5 }])), song.replace('slider(3, 0, 20)', 'slider(5, 0, 20)'));
	// An envelope puts a ghost where it opens the filter to.
	assert.deepEqual(must(readRack('$a: s("saw").lpf(500).lpenv(2)\n', 0)!.filter!.bands[0], 'bands[0]').ghosts, [2000]);
});

test('a knob on a literal writes the number, in its quotes, or adds the call', () => {
	assert.equal(apply(lead, rackValueEdits(lead, 0, [{ card: 'lpf', param: 'lpf', value: 1234.4 }])), lead.replace('lpf(800)', 'lpf(1234)'));
	assert.equal(apply(lead, rackValueEdits(lead, 0, [{ card: 'delay', param: 'delayfeedback', value: 0.5 }])), lead.replace('.delaytime(.25)', '.delaytime(.25).delayfeedback(0.5)'));
	const quoted = '$a: s("bd").lpf("800")\n';
	assert.equal(apply(quoted, rackValueEdits(quoted, 0, [{ card: 'lpf', param: 'lpf', value: 600 }])), '$a: s("bd").lpf("600")\n');
	// The filter curve's drag writes cutoff and Q as one edit.
	assert.equal(apply(lead, rackValueEdits(lead, 0, [{ card: 'lpf', param: 'lpf', value: 2000 }, { card: 'lpf', param: 'lpq', value: 8 }])), lead.replace('lpf(800).lpq(4)', 'lpf(2000).lpq(8)'));
	assert.equal(formatRackValue({ min: 0, max: 1 }, 0.30000000004), '0.3');
	assert.equal(formatRackValue({ min: 20, max: 20000, step: 1 }, 799.6), '800');
});

test('Pin as slider turns a literal into a slider, a missing knob into a call with one', () => {
	assert.equal(apply(lead, rackPinEdits(lead, 0, 'lpf', 'lpf')), lead.replace('lpf(800)', 'lpf(slider(800, 20, 20000, 1))'));
	assert.equal(apply(lead, rackPinEdits(lead, 0, 'delay', 'delay')), lead.replace('delay(.4)', 'delay(slider(0.4, 0, 1))'));
	assert.equal(apply(lead, rackPinEdits(lead, 0, 'delay', 'delayfeedback')), lead.replace('.delaytime(.25)', '.delaytime(.25).delayfeedback(slider(0.4, 0, 0.98))'));
	const pinned = apply(lead, rackPinEdits(lead, 0, 'lpf', 'lpq'));
	const rack = readRack(pinned, 0)!;
	assert.equal(must(rack.cards.find((c) => c.kind === 'lpf')!.params[1], 'params[1]').kind, 'slider');
});

test('a card is taken out with all its calls, and with the line it had for itself', () => {
	const song = '$a: s("bd").dist(2).room(.3).distvol(.3)\n';
	assert.equal(apply(song, rackRemoveEdits(song, 0, 'distort')), '$a: s("bd").room(.3)\n');
	const lines = '$a: s("bd") // four\n  .lpf(800)\n  .room(.3).dist(2)\n';
	assert.equal(apply(lines, rackRemoveEdits(lines, 0, 'lpf')), '$a: s("bd") // four\n  .room(.3).dist(2)\n');
	assert.equal(apply(lines, rackRemoveEdits(lines, 0, 'room')), '$a: s("bd") // four\n  .lpf(800)\n  .dist(2)\n', 'the line stays for the call after it');
	const off = apply(song, rackBypassEdits(song, 0, 'distort'));
	assert.equal(apply(off, rackRemoveEdits(off, 0, 'distort~0')), '$a: s("bd").room(.3)\n', 'one that is off goes too');
	assert.ok('refused' in rackRemoveEdits(song, 0, 'source'));
});

test('bypass wraps the card in a block comment and back, and the comment reads as a bypassed card', () => {
	const song = '$a: s("bd").dist(2).room(.3).distvol(.3)\n';
	const off = apply(song, rackBypassEdits(song, 0, 'distort'));
	assert.equal(off, '$a: s("bd")/* .dist(2).distvol(.3) */.room(.3)\n');
	const rack = readRack(off, 0)!;
	const card = rack.cards.find((c) => c.kind === 'distort')!;
	assert.equal(card.bypassed, true);
	assert.equal(card.id, 'distort~0');
	assert.deepEqual(card.params.map((p) => [p.name, p.value]), [
		['dist', 2],
		['distvol', 0.3],
	]);
	// Still plays: it parses, and the room is still there.
	assert.ok(!('error' in readChains(off)));
	const on = apply(off, rackBypassEdits(off, 0, 'distort~0'));
	assert.equal(on, '$a: s("bd").dist(2).distvol(.3).room(.3)\n');
	// The last calls of a part: the comment sits after the expression and still belongs to it.
	const last = apply(lead, rackBypassEdits(lead, 0, 'delay'));
	assert.equal(last, lead.replace('.delay(.4).delaytime(.25)', '/* .delay(.4).delaytime(.25) */'));
	assert.equal(readRack(last, 0)!.cards.find((c) => c.kind === 'delay')!.bypassed, true);
	assert.equal(apply(last, rackBypassEdits(last, 0, 'delay~0')), lead);
	// A pattern FX too, and an LFO comment is not a bypassed card.
	const fast = apply(lead, rackBypassEdits(lead, 0, 'p0'));
	assert.ok(fast.includes('/* .fast(2) */'));
	assert.equal(readRack('$a: s("bd").gain(sine.range(0, 1)/*lfo VOL*/)\n', 0)!.cards.filter((c) => c.bypassed).length, 0);
	assert.ok('refused' in rackBypassEdits(lead, 0, 'source'));
});

test('a reorder of pattern FX moves their calls and leaves the rest', () => {
	const song = '$a: n("0 2").scale("C:minor").fast(2).lpf(800).rev().ply(2)\n';
	const rack = readRack(song, 0)!;
	assert.deepEqual(rack.cards.filter((c) => c.section === 'pattern').map((c) => [c.id, c.kind]), [
		['p0', 'fast'],
		['p1', 'rev'],
		['p2', 'ply'],
	]);
	assert.equal(apply(song, rackOrderEdits(song, 0, ['p2', 'p0', 'p1'])), '$a: n("0 2").scale("C:minor").ply(2).lpf(800).fast(2).rev()\n');
	assert.ok('refused' in rackOrderEdits(song, 0, ['p0', 'p1']));
});

test('Add effect appends the card with its defaults, once for audio FX', () => {
	assert.equal(apply(lead, rackAddEdits(lead, 0, 'distort')), lead.replace('.delaytime(.25)', '.delaytime(.25).dist(2).distvol(.4)'));
	assert.ok('refused' in rackAddEdits(lead, 0, 'lpf'));
	assert.equal(apply(lead, rackAddEdits(lead, 0, 'hpf', { hpf: 90.4 })), lead.replace('.delaytime(.25)', '.delaytime(.25).hpf(90).hpq(1)'));
	assert.equal(apply(lead, rackAddEdits(lead, 0, 'rev')), lead.replace('.delaytime(.25)', '.delaytime(.25).rev()'));
	const rack = readRack(lead, 0)!;
	assert.ok(!rack.addable.some((a) => a.kind === 'lpf'));
	assert.ok(rack.addable.some((a) => a.kind === 'hpf'));
});

test('the slope pill writes ftype in place or at the end', () => {
	assert.equal(apply(lead, rackSlopeEdits(lead, 0, '24db')), lead.replace('.delaytime(.25)', ".delaytime(.25).ftype('24db')"));
	const with24 = lead.replace('.lpq(4)', ".lpq(4).ftype('24db')");
	assert.equal(readRack(with24, 0)!.filter!.slope, '24db');
	assert.equal(apply(with24, rackSlopeEdits(with24, 0, 'ladder')), lead.replace('.lpq(4)', ".lpq(4).ftype('ladder')"));
});

test('a stack and a bare song have a Source card; engine labels follow the anonymous numbering', () => {
	const song = '$: s("bd*4")\n$grp: stack(s("bd*4"), s("hh*8")).room(.2)\n$: s("cp")\n';
	const rack = readRack(song, 1)!;
	assert.equal(must(rack.cards[0], 'cards[0]').title, 'stack (2)');
	const model = readChains(song);
	assert.ok(!('error' in model));
	assert.deepEqual([0, 1, 2].map((i) => engineLabel(model, i)), ['$#0', '$grp', '$#1']);
	assert.equal(readRack('s("bd").lpf(300)', 0)!.cards.length, 2);
});

test('a drawn curve replaces the number, the list a knob follows, or the call the card lacks', () => {
	const draw = (song: string, param: string, value = '<0.2@4 0.4>') => {
		const card = readRack(song, 0)!.cards.find((c) => c.params.some((p) => p.name === param))!;
		return rackCurveEdits(song, 0, { card: card.id, param, value });
	};
	assert.equal(apply('$a: s("saw").gain(.3)\n', draw('$a: s("saw").gain(.3)\n', 'gain')), '$a: s("saw").gain("<0.2@4 0.4>")\n');
	assert.equal(apply('$a: s("saw").gain("<.1 .2>")\n', draw('$a: s("saw").gain("<.1 .2>")\n', 'gain')), '$a: s("saw").gain("<0.2@4 0.4>")\n');
	const shared = 'const G = "<.1 .2>"\n$a: s("saw").gain(G)\n';
	assert.equal(apply(shared, draw(shared, 'gain')), 'const G = "<0.2@4 0.4>"\n$a: s("saw").gain(G)\n');
	assert.equal(apply('$a: s("saw").lpf(800)\n', draw('$a: s("saw").lpf(800)\n', 'lpq')), '$a: s("saw").lpf(800).lpq("<0.2@4 0.4>")\n');
	assert.ok('refused' in draw('$a: s("saw").gain(sine)\n', 'gain'));
	assert.ok('refused' in draw('$a: s("saw").gain(.3)\n', 'gain', '1").hush("'));
});
