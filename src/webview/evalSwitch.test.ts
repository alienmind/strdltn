// Cases for evalSwitch.ts: an evaluation of a playing song waits for the boundary of `// @quantize`. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EvalSwitch, type SwitchPat, type SwitchScheduler } from './evalSwitch.ts';

/** A pattern that answers a query with its name and the span asked. */
const named = (name: string): SwitchPat => ({ queryArc: (begin, end) => [`${name} ${Number(begin)}-${Number(end)}`] });
const CYCLIST = { cyclist: 'cyclist' };

function setup(code: string) {
	let pattern: SwitchPat = named('old');
	const scheduler: SwitchScheduler & { at: number } = {
		started: true,
		at: 3.2,
		now() {
			return this.at;
		},
		lastEnd: 3.3,
		setPattern: (next: unknown) => {
			pattern = next as SwitchPat;
		},
	};
	const evals = new EvalSwitch({ scheduler: () => scheduler, playing: () => pattern });
	const evaluate = (next: SwitchPat) => {
		evals.arm(code);
		scheduler.setPattern(next);
	};
	return { evals, scheduler, evaluate, query: (begin: number, end: number) => pattern.queryArc(begin, end, CYCLIST) };
}

test('with 1 Bar the old pattern plays up to the next bar line and the new one from it', () => {
	const { evals, evaluate, query } = setup('$: s("bd")');
	evaluate(named('new'));
	assert.equal(evals.landsAt, 4);
	assert.deepEqual(query(3.3, 3.4), ['old 3.3-3.4']);
	assert.deepEqual(query(3.4, 4.1), ['old 3.4-4', 'new 4-4.1']);
	assert.equal(evals.landsAt, undefined);
	assert.deepEqual(query(4.1, 4.2), ['new 4.1-4.2']);
});

test('with None the new pattern plays at once', () => {
	const { evals, evaluate, query } = setup('// @quantize none\n$: s("bd")');
	evaluate(named('new'));
	assert.equal(evals.landsAt, undefined);
	assert.deepEqual(query(3.3, 3.4), ['new 3.3-3.4']);
});

test('a second edit before the boundary keeps the pattern that is heard until it', () => {
	const { evaluate, query } = setup('$: s("bd")');
	evaluate(named('first'));
	evaluate(named('second'));
	assert.deepEqual(query(3.3, 4.1), ['old 3.3-4', 'second 4-4.1']);
});

test('a seek while an edit waits plays the edit from there', () => {
	const { evals, evaluate, query } = setup('$: s("bd")');
	evaluate(named('new'));
	assert.deepEqual(query(0, 0.1), ['new 0-0.1']);
	assert.equal(evals.landsAt, undefined);
});

test('a stopped song, or a call that is not an evaluation, takes the pattern at once', () => {
	const { scheduler, evaluate, query } = setup('$: s("bd")');
	scheduler.setPattern(named('render'));
	assert.deepEqual(query(3.3, 3.4), ['render 3.3-3.4']);
	scheduler.started = false;
	evaluate(named('new'));
	assert.deepEqual(query(0, 0.1), ['new 0-0.1']);
});

test('an edit from a view plays at once at any quantization', () => {
	const { evals, scheduler, query } = setup('// @quantize 4bars\n$: s("bd")');
	evals.arm('// @quantize 4bars\n$: s("bd")', 'now');
	scheduler.setPattern(named('muted'));
	assert.equal(evals.landsAt, undefined);
	assert.deepEqual(query(3.3, 3.4), ['muted 3.3-3.4']);
});
