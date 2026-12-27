// When each word of a line is said, from the times of its characters: what make_voice_elevenlabs.mjs writes in
// words.json. Each word has the text of the script; what the voice says for it may differ ("[str]dltn" is said
// "Strudelton"), word for word.

/** The quietest moment of the speech between two times, in seconds: where it can be cut without a click. */
function quietest(pcm, rate, from, to) {
	const step = Math.round(rate * 0.005);
	const half = Math.round(rate * 0.01);
	let best = { at: (from + to) / 2, level: Infinity };
	for (let i = Math.max(half, Math.round(from * rate)); i <= Math.min(pcm.length / 2 - half, Math.round(to * rate)); i += step) {
		let level = 0;
		for (let k = i - half; k < i + half; k++) level += pcm.readInt16LE(k * 2) ** 2;
		if (level < best.level) best = { at: i / rate, level };
	}
	return best.at;
}

const round = (seconds) => Math.round(seconds * 1000) / 1000;

/** The words as said, as many as are written: "LP env" is two words said for the one written "Lpenv". */
function joined(said, counts) {
	let next = 0;
	return counts.map((count) => {
		const group = said.slice(next, (next += count));
		return { said: group.map((w) => w.said).join(' '), start: group[0].start, end: group.at(-1).end };
	});
}

/**
 * The words of a stretch of speech, `at` seconds into the scene's voice. `written` is its text in the script, `times`
 * the characters as said, `[character, start, end]`, `spoken` how a written word is said. A word's `cut` is the quiet
 * moment before it.
 */
export function wordsOf(written, times, pcm, rate, at, spoken = (word) => word) {
	const heard = [];
	let word = null;
	for (const [character, start, end] of times) {
		if (/\s/.test(character) || !character) word = null;
		else if (word) {
			word.said += character;
			word.end = Math.max(word.end, end);
		} else heard.push((word = { said: character, start, end }));
	}
	const texts = written.split(/\s+/).filter(Boolean);
	const counts = texts.map((text) => spoken(text).split(/\s+/).length);
	const expected = counts.reduce((sum, count) => sum + count, 0);
	if (expected !== heard.length) throw new Error(`${expected} words expected and ${heard.length} said: ${written}`);
	const said = joined(heard, counts);
	return said.map((w, i) => {
		const before = i ? said[i - 1].end : 0;
		const cut = quietest(pcm, rate, Math.min(before, w.start) - 0.03, w.start + 0.02);
		return { text: texts[i], said: w.said, start: round(at + w.start), end: round(at + w.end), cut: round(at + Math.max(0, cut)), gap: round(Math.max(0, w.start - before)) };
	});
}

/** The words as sentences: a sentence ends with the word that ends in `.`, `?` or `!`. */
export function sentencesOf(words) {
	const sentences = [];
	let open = null;
	for (const word of words) {
		if (!open) sentences.push((open = { text: '', start: word.start, end: word.end, words: [] }));
		open.words.push(word);
		open.text = open.words.map((w) => w.text).join(' ');
		open.end = word.end;
		if (/[.?!]["')]*$/.test(word.text)) open = null;
	}
	return sentences;
}
