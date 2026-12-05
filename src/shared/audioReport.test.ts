import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyTally, recordStart, recordUnderruns, summarizeAudio } from './audioProbe.ts';
import { type AudioMeasurement, audioReportLines, checkMeasurement } from './audioReport.ts';

function measurement(): AudioMeasurement {
	const tally = emptyTally({ renderCapacity: false, playbackStats: true, longTasks: true, scheduler: true });
	recordStart(tally, 3, 3.2, 3.0);
	recordStart(tally, 4, 3.95, 4.0);
	recordUnderruns(tally, 4, 2, 0.006);
	const { summary, rows } = summarizeAudio(tally, 3, 4);
	return {
		page: { userAgent: 'Chrome/138', sampleRate: 48000, baseLatency: 0.01, outputLatency: null, barSource: 'scheduler', cps: 133 / 60 / 4, sources: tally.sources, ended: 'done' },
		window: { warmUp: 2, first: 3, last: 4 },
		summary,
		rows,
	};
}

test('audio report: a measurement survives the trip as JSON and is recognized', () => {
	const sent = JSON.parse(JSON.stringify(measurement())) as unknown;
	assert.equal(checkMeasurement(sent)?.summary.bars, 2);
	assert.equal(checkMeasurement({ page: {}, summary: {}, window: {}, rows: [] }), undefined);
	assert.equal(checkMeasurement('nothing'), undefined);
	assert.equal(checkMeasurement(null), undefined);
});

test('audio report: the text has the summary, a line per bar and a mark on the bar that glitched', () => {
	const lines = audioReportLines({ measurement: measurement() });
	assert.ok(lines.some((line) => line.startsWith('glitch bars: 1 of 2 (bars 5)')));
	assert.ok(lines.some((line) => line.includes('bars 4 to 5, bar 3 left out as warm-up')));
	assert.ok(lines.some((line) => line.includes('133 bpm')));
	const bars = lines.slice(lines.findIndex((line) => /^\s*bar\s+notes/.test(line)) + 1);
	assert.equal(bars.length, 2);
	assert.ok(!bars[0]?.endsWith('GLITCH'));
	assert.ok(bars[1]?.endsWith('GLITCH'));
	assert.ok(bars[1]?.includes('50 ms'));
});
