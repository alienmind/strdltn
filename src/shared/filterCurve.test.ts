import assert from 'node:assert/strict';
import test from 'node:test';
import { bandDb, bandQ, curvePoints, curveReport, formants, freqToUnit, ghostSpecs, ladderDb, rbjDb, responseDb, spectrumBins, unitToFreq } from './filterCurve.ts';
import { must } from './must.ts';

const near = (actual: number, expected: number, tolerance = 0.05) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not ${expected} +- ${tolerance}`);

test('a cookbook lowpass and highpass with Q 0.707 are 3 dB down at the cutoff', () => {
	near(rbjDb('lowpass', 1000, Math.SQRT1_2, 1000), -3.01);
	near(rbjDb('highpass', 1000, Math.SQRT1_2, 1000), -3.01);
	// Far below and above.
	near(rbjDb('lowpass', 1000, Math.SQRT1_2, 30), 0, 0.01);
	near(rbjDb('highpass', 1000, Math.SQRT1_2, 15000), 0, 0.05);
});

test('a 12 dB lowpass falls 12 dB an octave, a 24 dB one twice that', () => {
	const one = rbjDb('lowpass', 100, Math.SQRT1_2, 800) - rbjDb('lowpass', 100, Math.SQRT1_2, 1600);
	near(one, 12, 0.6);
	const spec = { bands: [{ type: 'lowpass' as const, freq: 500, q: -3.0103 }], slope: '24db' as const };
	near(responseDb(spec, 500), -6.02);
});

test('the bandpass peaks at 0 dB on its center', () => {
	near(rbjDb('bandpass', 1200, 4, 1200), 0, 0.01);
	assert.ok(rbjDb('bandpass', 1200, 4, 300) < -20);
});

test('Strudel lpq is in dB, bpq is a plain Q, as the Web Audio spec reads Q', () => {
	near(bandQ('lowpass', 0), 1, 1e-9);
	near(bandQ('lowpass', 20), 10, 1e-9);
	near(bandQ('bandpass', 4), 4, 1e-9);
	// superdough's default q of 1 on a lowpass: 1 dB at the cutoff. lpq 4: 4 dB.
	near(bandDb({ type: 'lowpass', freq: 800, q: 1 }, '12db', 800), 1);
	near(bandDb({ type: 'lowpass', freq: 800, q: 4 }, '12db', 800), 4);
});

test('filters in series add up', () => {
	const spec = { bands: [{ type: 'highpass' as const, freq: 100, q: 0 }, { type: 'lowpass' as const, freq: 5000, q: 0 }], slope: '12db' as const };
	near(responseDb(spec, 1000), bandDb(must(spec.bands[0], 'bands[0]'), '12db', 1000) + bandDb(must(spec.bands[1], 'bands[1]'), '12db', 1000), 1e-9);
	near(responseDb(spec, 1000), 0, 0.3);
});

test('the ladder approximation passes the lows and falls about 24 dB an octave', () => {
	near(ladderDb(1000, 0, 20), 0, 0.01);
	const drop = ladderDb(1000, 0, 4000) - ladderDb(1000, 0, 8000);
	near(drop, 24, 1);
	// Resonance makes a peak near the cutoff.
	assert.ok(ladderDb(1000, 25, 1000) > ladderDb(1000, 0, 1000));
});

test('the log axis runs from 20 Hz to 20 kHz', () => {
	near(freqToUnit(20), 0, 1e-9);
	near(freqToUnit(20000), 1, 1e-9);
	near(unitToFreq(0.5), Math.sqrt(20 * 20000), 1e-6);
	near(unitToFreq(freqToUnit(800)), 800, 1e-6);
	const points = curvePoints({ bands: [], slope: '12db' }, 64);
	assert.equal(points.length, 64);
	near(must(points[0], 'points[0]').freq, 20, 1e-9);
	near(must(points[63], 'points[63]').freq, 20000, 1e-6);
	assert.ok(points.every((p) => p.db === 0));
});

test('each ghost of a band gives one dashed curve', () => {
	const spec = { bands: [{ type: 'lowpass' as const, freq: 800, q: 1, ghosts: [200, 3200] }, { type: 'highpass' as const, freq: 60, q: 1 }], slope: '12db' as const };
	const ghosts = ghostSpecs(spec);
	assert.equal(ghosts.length, 2);
	assert.deepEqual(ghosts.map((g) => must(g.bands[0], 'bands[0]').freq), [200, 3200]);
	assert.equal(must(must(ghosts[0], 'ghosts[0]').bands[1], 'bands[1]').freq, 60);
});

test('vowel formants come from the table superdough plays', () => {
	assert.deepEqual(formants('a'), [660, 1120, 2750]);
	assert.deepEqual(formants(' O '), [430, 820, 2700]);
	assert.equal(formants('<a e>'), undefined);
});

test('the spectrum is cut into 64 log bands with the loudest bin of each', () => {
	// fftSize 2048 at 48 kHz: 1024 bins of 23.4 Hz.
	const data = new Uint8Array(1024);
	assert.deepEqual(spectrumBins(data, 48000), new Array(64).fill(0));
	// A tone at 1 kHz: bin 43 (1006 Hz). Band i holds 20 * 1000^(i/64) .. 20 * 1000^((i+1)/64).
	data[43] = 200;
	const bins = spectrumBins(data, 48000);
	assert.equal(bins.length, 64);
	const band = Math.floor(freqToUnit(43 * (48000 / 2048)) * 64);
	assert.equal(bins[band], 200);
	assert.equal(bins.filter((v) => v > 0).length, 1);
	// The low bands, narrower than a bin, read the bin their middle falls in.
	const low = new Uint8Array(1024);
	low[1] = 90;
	const lowBins = spectrumBins(low, 48000);
	assert.ok(lowBins.slice(0, 12).some((v) => v === 90));
	assert.equal(lowBins.slice(20).filter((v) => v > 0).length, 0);
});

test('the curve report has its points and each band at its cutoff, rounded', () => {
	const band = { type: 'lowpass', freq: 1000, q: 1 } as const;
	const report = curveReport({ bands: [band], slope: '12db' }, 4);
	assert.equal(report.points.length, 4);
	assert.equal(report.points[0]?.freq, 20);
	assert.equal(report.points[3]?.freq, 20000);
	const at = must(report.atCutoff[0], 'the band');
	assert.deepEqual([at.type, at.freq], ['lowpass', 1000]);
	assert.equal(at.db, Math.round(bandDb(band, '12db', 1000) * 100) / 100);
});
