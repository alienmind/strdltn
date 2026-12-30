// Cases for sectionLaunch.ts with clipLauncher.ts: a launched scene stays until something else is asked for, and the clips
// launched on top of it play on when it goes back to its start. The scheduler here queries as upstream's Cyclist does.
import assert from 'node:assert/strict';
import test from 'node:test';
import { type ClipSegment, clipPieces } from '../shared/clipLaunch.ts';
import { type MovableScheduler, SectionLaunch } from './sectionLaunch.ts';

const SONG = '// A 4, B 2, C 2 = 8 bars\n$x: s("<K@4 L@2 K@2>".pickRestart({ K: "bd", L: "hh" }))\n';

/** The song's position at cycle c is c itself, so what a query returns says which bars were played. */
class Bars {
	readonly offset: number;
	constructor(offset = 0) {
		this.offset = offset;
	}
	queryArc(begin: unknown, end: unknown): unknown[] {
		return [[round(Number(begin) + this.offset), round(Number(end) + this.offset)]];
	}
	early(cycles: number): Bars {
		return new Bars(this.offset + cycles);
	}
}
const round = (n: number) => Math.round(n * 1000) / 1000;

function setup(code = SONG) {
	const posts: string[] = [];
	const shifts: number[] = [];
	const scheduler: MovableScheduler = { started: true, now: () => Number(scheduler.lastEnd) - 0.1, pattern: new Bars(), lastBegin: 0, lastEnd: 0, num_ticks_since_cps_change: 0, num_cycles_at_cps_change: 0 };
	const launch = new SectionLaunch({ scheduler: () => scheduler, code: () => code, post: (m) => posts.push(`${m.state} ${m.section}`), clearClips: () => undefined, shiftClips: (cycles) => shifts.push(cycles), moved: () => undefined });
	/** One tick of a quarter bar: the bars it played. */
	const tick = async () => {
		const begin = Number(scheduler.lastEnd);
		scheduler.lastBegin = begin;
		scheduler.lastEnd = begin + 0.25;
		const played = scheduler.pattern.queryArc(begin, begin + 0.25) as number[][];
		await Promise.resolve();
		return played.map((span) => span[0]!);
	};
	const run = async (bars: number) => {
		const played: number[] = [];
		for (let i = 0; i < bars * 4; i++) played.push(...(await tick()));
		return [...new Set(played.map(Math.floor))];
	};
	return { launch, posts, shifts, run, scheduler };
}

test('a launched scene plays again and again, until the next one', async () => {
	const { launch, posts, shifts, run } = setup();
	assert.deepEqual(await run(1), [0]);
	launch.launch(1);
	assert.equal(launch.landsAt, 2);
	assert.deepEqual(await run(1), [1]);
	assert.deepEqual(await run(6), [4, 5], 'three times through B');
	assert.equal(launch.landsAt, undefined, 'its own return is nothing the views count down to');
	assert.deepEqual(posts, ['queued 1', 'landed 1']);
	assert.deepEqual(shifts, [2, -2, -2]);
	launch.launch(2);
	await run(1);
	assert.deepEqual(await run(4), [6, 7]);
	assert.deepEqual(posts.slice(2), ['queued 2', 'landed 2']);
});

test('Back to Arrangement lets the song play on, a seek and a stop too', async () => {
	const { launch, posts, run } = setup();
	launch.launch(1, true);
	assert.deepEqual(await run(3), [4, 5]);
	launch.release();
	assert.deepEqual(await run(4), [5, 6, 7, 8]);
	assert.deepEqual(posts, ['landed 1', 'released 1']);
	launch.launch(1, true);
	launch.seek(6);
	assert.deepEqual(await run(2), [6, 7]);
});

test('the loop brace: the song plays on to its end, then goes around, and a scene comes before it', async () => {
	const { launch, posts, run } = setup();
	launch.loop({ start: 1, bars: 2 });
	assert.deepEqual(await run(6), [0, 1, 2]);
	assert.equal(launch.landsAt, undefined);
	launch.launch(2, true);
	assert.deepEqual(await run(4), [6, 7]);
	launch.release();
	assert.deepEqual(posts, ['landed 2', 'released 2']);
	assert.deepEqual(await run(5), [8, 9, 10], 'behind the loop the song plays on, and goes around when it comes there again');
	launch.seek(2);
	assert.deepEqual(await run(4), [2, 1]);
	launch.loop(undefined);
	assert.deepEqual(await run(3), [2, 3, 4]);
	launch.loop({ start: 7, bars: 9 });
	assert.deepEqual(await run(3), [5, 6, 7], 'bars the song does not have');
});

test('a song that has just started for its first scene is not started again', async () => {
	const { launch, run, scheduler } = setup();
	await run(0.25);
	launch.launch(0, true);
	assert.equal(Number(scheduler.lastEnd), 0.25);
	assert.deepEqual(await run(8), [0, 1, 2, 3]);
});

test('a song that says nowhere how long it is plays on', async () => {
	const { launch, run } = setup('$x: s("bd")\n');
	launch.launch(0, true);
	assert.equal((await run(40)).length, 40);
});

test('a clip that loops goes on where it was when the time line moves', () => {
	const segments: ClipSegment[] = [{ from: 5, mode: { kind: 'loop', start: 0, length: 3 } }];
	const at = (cycle: number, list: ClipSegment[]) => clipPieces(list, cycle, cycle + 0.5).map((p) => p.begin + (p.offset ?? 0));
	assert.deepEqual(at(6, segments), at(4, segments.map((s) => ({ ...s, from: s.from - 2 }))));
});
