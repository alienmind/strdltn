import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Lane } from '../arrangement.ts';
import { isTaking, recordsInto, sceneToRecord } from './audioPads.ts';
import { type SurfaceSession, surfaceLights } from './sessionPads.ts';
import { surfaceSession, withTime } from './songSession.ts';

const SECTIONS = [{ label: 'A', start: 0, cycles: 4 }, { label: 'B', start: 4, cycles: 4 }];
const lane = (starts: number[], audio = true): Lane => ({ chain: '$audio', form: 'clips', keys: ['Take1'], clips: starts.map((start) => ({ key: 'Take1', start, bars: 4 }) as Lane['clips'][number]), ...(audio ? { audio } : {}) });
const TRACK = { label: '$audio', name: 'audio', muted: false, solo: false };

function at(cycle: number | undefined, starts: number[], audio = true): SurfaceSession {
	const song = surfaceSession('song', [TRACK], [lane(starts, audio)], SECTIONS);
	const now = withTime(song, { playing: cycle !== undefined, ...(cycle === undefined ? {} : { clock: { cycle, cps: 0.5, at: 0 } }), launches: [], launchRows: new Map() }, 0);
	return now;
}

test('a press on an empty cell of an audio part records, on no other one', () => {
	const session = at(undefined, [0]);
	assert.equal(recordsInto(session, 0, 0), false);
	assert.equal(recordsInto(session, 0, 1), true);
	assert.equal(recordsInto(session, 1, 1), false);
	assert.equal(recordsInto(at(undefined, [0], false), 0, 1), false);
});

test('Record takes the scene that plays, else the first empty one', () => {
	assert.equal(sceneToRecord(at(5, []), 0), 1);
	assert.equal(sceneToRecord(at(undefined, []), 0), 0);
	assert.equal(sceneToRecord(at(1, [0]), 0), 1);
	assert.equal(sceneToRecord(at(5, [0, 4]), 0), 1);
});

test('the empty cells are red, and the one that is recorded blinks', () => {
	const color = (session: SurfaceSession, row: number, beat = 0) => surfaceLights(session, { column: 0, row: 0, columns: 8, rows: 8 }, beat).find(({ target }) => target.kind === 'pad' && target.column === 0 && target.row === row)?.color;
	const session = at(undefined, [0]);
	assert.deepEqual(color(session, 1), { hex: '#ff0000', dim: true });
	const taking = { ...session, taking: { column: 0, section: 1 } };
	assert.equal(isTaking(taking, 0, 1), true);
	assert.deepEqual(color(taking, 1, 0), { hex: '#ff0000' });
	assert.deepEqual(color(taking, 1, 0.3), { hex: '#ff0000', dim: true });
});
