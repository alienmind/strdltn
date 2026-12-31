import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clipGesture } from './clipEdit.ts';
import { clipFacts } from './clipFacts.ts';
import { parseArrangement } from './controls.ts';
import { addEmptyPart, type PartKind } from './emptyPart.ts';
import { partForm } from './partClips.ts';

const TOUR = `setcpm(120/4)

$drums: s("<Drums@4 B@4>".pickRestart({ Drums: "bd hh", B: "bd*4" }))

$bass: n("<0 3> 2 4 6").scale("C:minor").s("sawtooth")
`;

function added(song: string, kind: PartKind): string {
	const result = addEmptyPart(song, kind);
	assert.ok(!('refused' in result), 'refused' in result ? result.refused : '');
	return result.code;
}

test('a new part goes last, with a free name, and the scenes stay', () => {
	const code = added(TOUR, 'drums');
	assert.ok(code.startsWith(TOUR.trimEnd()));
	assert.match(code, /\n\n\$drums2: s\("<~@8>"\.pickRestart\(\{\}\)\)\n$/);
	assert.deepEqual(parseArrangement(code).sections, parseArrangement(TOUR).sections);
	assert.match(added(code, 'melody'), /\$melody: note\("<~@8>"\.pickRestart\(\{\}\)\)\.s\("triangle"\)\n$/);
});

test('an empty cell of the new part takes a clip, which opens in its editor', () => {
	for (const [kind, editor] of [['drums', 'steps'], ['melody', 'notes']] as const) {
		const drawn = clipGesture(added(TOUR, kind), 2, { op: 'draw', start: 4, bars: 4 }, 8);
		assert.ok(!('refused' in drawn));
		assert.match(drawn.code, /"<~@4 A@4>"\.pickRestart\(\{ A: "~" \}\)/);
		assert.equal(clipFacts(drawn.code, 2, { clip: 'A', bar: 4 })?.editor, editor);
	}
});

test('a song of one part without a name keeps playing it', () => {
	const code = added('s("bd*4")\n', 'melody');
	assert.match(code, /^\$: s\("bd\*4"\)\n/);
	assert.equal(partForm(code, 1).form, 'clips');
});

test('the first part of an empty song', () => {
	assert.match(added('setcpm(120/4)\n', 'drums'), /^setcpm\(120\/4\)\n\n\$drums: s\(/);
});

test('code that does not parse is left alone', () => {
	assert.ok('refused' in addEmptyPart('$drums: s("bd', 'drums'));
});
