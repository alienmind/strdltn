import assert from 'node:assert/strict';
import test from 'node:test';
import { zzfxPitch } from './zzfx.ts';

const still = { slide: 0, deltaSlide: 0, jump: 0, jumpTime: 0 };

test('a ZzFX sound slides by 500 Hz a second and jumps once', () => {
	assert.deepEqual(zzfxPitch({ ...still, slide: 1 }, 100, 1, 3), [100, 350, 600]);
	assert.deepEqual(zzfxPitch({ ...still, jump: 50, jumpTime: 0.4 }, 100, 1, 3), [100, 150, 150]);
	assert.deepEqual(zzfxPitch({ ...still, slide: -1 }, 100, 1, 3), [100, 150, 400], 'under 0 it comes up again');
});
