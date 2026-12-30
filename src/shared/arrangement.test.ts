import assert from 'node:assert/strict';
import test from 'node:test';
import {
	type ActivityReport,
	audible,
	barCounts,
	buildLanes,
	clampScroll,
	clampZoom,
	fitZoom,
	launchTarget,
	laneKey,
	MAX_ZOOM,
	noteNameToMidi,
	pitchOf,
	playsIn,
	rulerStep,
	textOn,
	textOnTint,
	sampleBars,
	sectionAt,
	songBars,
	songPosition,
	songSections,
	zoomAround,
} from './arrangement.ts';
import { must } from './must.ts';

const sections = [
	{ label: 'INTRO', start: 0, cycles: 4 },
	{ label: 'DROP', start: 4, cycles: 8 },
	{ label: 'END', start: 12, cycles: 2 },
];

test('songSections falls back to one loop, songBars sums the sections', () => {
	assert.deepEqual(songSections([]), [{ label: 'Endless', start: 0, cycles: 32 }]);
	assert.equal(songSections(sections), sections);
	assert.equal(songBars(sections), 14);
	assert.equal(songBars([]), 0);
});

test('sampleBars takes every bar up to the cap and even steps past it', () => {
	assert.deepEqual(sampleBars(sections), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
	// DROP has 8 bars, capped to 4: every second bar, its first bar in.
	assert.deepEqual(sampleBars(sections, 4), [0, 1, 2, 3, 4, 6, 8, 10, 12, 13]);
	// The song cap stops the later sections.
	assert.deepEqual(sampleBars(sections, 64, 5), [0, 1, 2, 3, 4]);
});

test('audible skips haps with a gain or velocity of zero, pitchOf reads note and freq', () => {
	assert.equal(audible({ s: 'bd' }), true);
	assert.equal(audible({ s: 'bd', gain: 0 }), false);
	assert.equal(audible({ note: 40, velocity: 0 }), false);
	assert.equal(audible(undefined), false);
	assert.equal(audible('c3'), true);
	assert.equal(noteNameToMidi('c3'), 48);
	assert.equal(noteNameToMidi('C#4'), 61);
	assert.equal(noteNameToMidi('eb'), 51);
	assert.equal(noteNameToMidi('x'), undefined);
	assert.equal(pitchOf({ note: 40 }), 40);
	assert.equal(pitchOf({ note: 'a4' }), 69);
	assert.equal(pitchOf({ freq: 440 }), 69);
	assert.equal(pitchOf({ s: 'bd', n: 3 }), undefined);
});

test('barCounts fills the bars that were not sampled from the sampled bar before them', () => {
	const sampled = sampleBars(sections, 4);
	const { counts } = barCounts(sections, sampled, {
		chain: '$kick',
		bars: [
			{ bar: 4, count: 4, hits: [] },
			{ bar: 8, count: 2, hits: [] },
		],
	});
	assert.deepEqual(counts, [0, 0, 0, 0, 4, 4, 0, 0, 2, 2, 0, 0, 0, 0]);
});

test('buildLanes makes one clip per section a part plays in, from its first to its last playing bar', () => {
	const report: ActivityReport = {
		sections,
		sampled: sampleBars(sections),
		ms: 1,
		chains: [
			{
				chain: '$bass',
				bars: [
					// INTRO bars 2 and 3, then DROP from bar 4 to 11 with a rest at bar 7: one clip, its rest inside.
					{ bar: 2, count: 2, hits: [{ t: 0, p: 36 }, { t: 0.5, p: 43 }] },
					{ bar: 3, count: 4, hits: [{ t: 0, p: 40 }] },
					...[4, 5, 6, 8, 9, 10, 11].map((bar) => ({ bar, count: 1, hits: [{ t: 0.25, p: 38 }] })),
				],
			},
			{ chain: '$kick', bars: [{ bar: 13, count: 4, hits: [{ t: 0 }] }] },
			{ chain: '$quiet', bars: [] },
		],
	};
	const lanes = buildLanes(report);
	const bass = must(lanes[0], 'the bass lane');
	const kick = must(lanes[1], 'the kick lane');
	const quiet = must(lanes[2], 'the quiet lane');
	assert.deepEqual(
		bass.clips.map((c) => `${c.section}:${c.start}+${c.bars}`),
		['0:2+2', '1:4+8'],
	);
	assert.deepEqual(must(bass.clips[0], 'clips[0]').density, [0.5, 1]);
	assert.deepEqual(must(bass.clips[1], 'clips[1]').density, [1, 1, 1, 0, 1, 1, 1, 1].map((n) => n / 4));
	assert.deepEqual(must(bass.clips[0], 'clips[0]').notes, [
		{ x: 0, p: 36 },
		{ x: 0.25, p: 43 },
		{ x: 0.5, p: 40 },
	]);
	assert.equal(must(bass.clips[0], 'clips[0]').pitched, true);
	assert.equal(bass.low, 36);
	assert.equal(bass.high, 43);
	assert.deepEqual(kick.clips.map((c) => `${c.section}:${c.start}+${c.bars}:${c.pitched}`), ['2:13+1:false']);
	assert.deepEqual(must(kick.clips[0], 'clips[0]').ticks, [0]);
	assert.deepEqual(must(bass.clips[0], 'clips[0]').ticks, []);
	assert.equal(quiet.clips.length, 0);
	assert.equal(playsIn(bass, 0), true);
	assert.equal(playsIn(bass, 2), false);
	assert.equal(playsIn(kick, 2), true);
	assert.equal(playsIn(undefined, 0), false);
});

test('sectionAt and songPosition take the loop of the song off', () => {
	assert.equal(sectionAt(sections, 0), 0);
	assert.equal(sectionAt(sections, 4), 1);
	assert.equal(sectionAt(sections, 13.9), 2);
	assert.equal(sectionAt(sections, 14.5), 0);
	assert.equal(songPosition(30, sections), 2);
	assert.equal(songPosition(-1, sections), 0);
});

test('launchTarget keeps the pass of the loop', () => {
	assert.equal(launchTarget(sections, 1, 5), 4);
	assert.equal(launchTarget(sections, 0, 20), 14);
	assert.equal(launchTarget(sections, 9, 20), undefined);
});

test('timeline geometry: zoom limits, fit, zoom around the pointer, scroll limits, ruler step', () => {
	assert.equal(clampZoom(1000), MAX_ZOOM);
	assert.equal(clampZoom(Number.NaN), 2);
	assert.equal(fitZoom(700, 14), 50);
	// Bar 10 sits under x = 100 at 10 px a bar from scroll 0; at 20 px it stays there.
	assert.equal(zoomAround(0, 10, 20, 100), 100);
	assert.equal(clampScroll(-5, 10, 14, 100), 0);
	assert.equal(clampScroll(500, 10, 14, 100), 90);
	assert.equal(rulerStep(30), 1);
	assert.equal(rulerStep(10), 4);
	assert.equal(rulerStep(2), 16);
});

test('the name of a clip reads on its tint, on a dark and on a light panel', () => {
	assert.equal(textOnTint('#f08c2e', 0.55, false), '#fff');
	assert.equal(textOnTint('#f08c2e', 0.55, true), '#111');
	assert.equal(textOnTint('#d8c036', 1, false), '#111');
});

test('textOn picks dark text on light track colors and white on dark ones', () => {
	assert.equal(textOn('#d8c036'), '#111');
	assert.equal(textOn('#5c7cfa'), '#fff');
	assert.equal(textOn('#846cf0'), '#fff');
	assert.equal(textOn(undefined), '#fff');
});

test('laneKey takes the mute and solo marks off a label', () => {
	assert.equal(laneKey('$kick'), '$kick');
	assert.equal(laneKey('_$kick'), '$kick');
	assert.equal(laneKey('$kick_'), '$kick');
	assert.equal(laneKey('S$kick'), '$kick');
	assert.equal(laneKey('_S$kick'), '$kick');
	assert.equal(laneKey('Snare'), 'Snare');
	assert.equal(laneKey('_bass'), 'bass');
});
