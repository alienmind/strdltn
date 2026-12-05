// Checks of the LFO drawer, macros and snapshots of the Faders view.
import type { Ctx } from './context';

type Results = Record<string, unknown>;
const at = (value: unknown, key: string): unknown => (value && typeof value === 'object' ? (value as Results)[key] : undefined);
const lines = (value: unknown) => (Array.isArray(value) ? value.join('\n') : String(value ?? ''));

/** M5-1 and M5-9 to M5-12 from what runMacros recorded. */
export function macroChecks(t: Ctx, results: Results): void {
	const { expect, expectTrue, expectMatch } = t;
	const page = results.page as { macros?: number; snapshots?: number } | undefined;
	expect('M5-1', 'the macro bar has 8 macros and 8 snapshot slots', [page?.macros, page?.snapshots], [8, 8]);
	expectMatch('M5-9', 'the LFO is written on $synth with its /*lfo CUT*/ mark', at(results.lfoOn, 'line'), /\.lpf\(sine\.slow\(4\)\.range\(300, 3000\)\/\*lfo CUT\*\/\)/);
	expect('M5-9', 'the song plays the LFO without an error', at(at(results.lfoOn, 'healthy'), 'error'), undefined);
	expectMatch('M5-9', 'Remove LFO puts .lpf(CUT) back', at(results.lfoOff, 'line'), /\.lpf\(CUT\)/);
	const code = lines(at(results.macro, 'code'));
	// `code` holds the lines that mention the macro's marks; the slider is there when the macro has a value.
	expectTrue('M5-10', 'the header and the slider of BUILDUP', /\/\/ @macro 1 BUILDUP/.test(code) && typeof at(results.macro, 'buildup') === 'number');
	expectTrue('M5-10', 'VOL and CUT read BUILDUP through .range()', /BUILDUP\.range\(0, 1\)\/\*macro VOL\*\//.test(code) && /BUILDUP\.range\(4000, 200\)\/\*macro CUT\*\//.test(code));
	expect('M5-11', 'turning BUILDUP to a quarter writes its slider', at(results.macro, 'buildup'), 0.25);
	expectMatch('M5-11', 'Remove puts .gain(VOL) back', at(results.unmapped, 'drums'), /\.gain\(VOL\)/);
	expectMatch('M5-11', 'Remove puts .lpf(CUT) back', at(results.unmapped, 'synth'), /\.lpf\(CUT\)/);
	expectTrue('M5-12', 'Store writes a // @snapshot 1 line', /\/\/ @snapshot 1 /.test(lines(results.code)));
	expect('M5-12', 'recall jumps the sliders back', [at(results.recalled, 'VOL'), at(results.recalled, 'CUT')], [0.2, 800]);
	expect('M5-12', 'morph 50% puts each halfway', [at(results.morphed, 'VOL'), at(results.morphed, 'CUT')], [0.5, 1900]);
	expect('M5-12', 'strdltn.index.json gets no songs (not made)', results.indexFileMade, false);
}
