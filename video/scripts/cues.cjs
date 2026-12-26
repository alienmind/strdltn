// A scene's gestures on the words of its voice (doc/VIDEO.md, "Cues"). The times of the words come from words.json,
// which the voice script writes (make_voice_elevenlabs.mjs).
//
//   cues(ctx, [
//     ['Set the launch quantization', async () => { ... }],
//     ['launch one', async (cue) => { ...; cue.seen(); }, { lead: 1.2 }],
//   ])
//
// Each gesture starts `lead` seconds before its words are said. When what it shows comes later than its words, the voice
// waits: the composition holds it at the nearest break before those words, so the words fall on the gesture and never
// drift. `speech` in the manifest says where each stretch of the voice goes.
//
//   node scripts/cues.cjs <recording>    the cues of every scene with the second of their words; fails on a missing one
const path = require('path');
const fs = require('fs');
const config = require('../video.config.json');

/** Seconds from the start of a scene to the start of its voice. */
const VOICE_DELAY = config.voiceDelay;
/** Seconds a gesture starts before its words: the hand's way to its target and its rest there. */
const LEAD = 0.8;
/** How late a gesture may show before the voice waits for it, in seconds. */
const LATE = 0.35;
/** A wait longer than this is a hole in the voice: the gesture wants a longer lead, or fewer steps. */
const LONG_WAIT = 2.5;
/** Seconds a scene goes on after its last word, and after its last gesture. */
const TAIL = 0.7;
const DWELL = 1.2;
/** The smallest silence between two words where the voice is cut without a click, in seconds. */
const BREATH = 0.1;
/** A cue in place of words: the start of the scene, before its voice; and the end, after its last word. */
const START = Symbol('start');
const END = Symbol('end');

const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const flat = (voice) => voice?.sentences.flatMap((s) => s.words) ?? [];

/** The index of the word where `text` starts, at `from` or later; -1 when the voice does not say it. */
function find(words, text, from = 0) {
	const wanted = text.split(/\s+/).map(plain).filter(Boolean);
	if (!wanted.length) return -1;
	for (let i = from; i + wanted.length <= words.length; i++) if (wanted.every((w, k) => plain(words[i + k].text) === w)) return i;
	return -1;
}

/**
 * Each cue with the index of its first word: null for START and END, -1 when its words are not in the voice after the cue
 * before. `translated`: the words of another language's voice for the cue's own.
 */
function place(words, list, translated = {}) {
	let from = 0;
	return list.map(([own, run, options = {}]) => {
		if (own === START || own === END) return { text: own === START ? 'START' : 'END', run, options, word: null, end: own === END };
		const text = translated[own] ?? own;
		const word = find(words, text, from);
		if (word >= 0) from = word + 1;
		return { text, run, options, word };
	});
}

/**
 * The word before which the voice waits for the cue at `word`: the last one after a comma or a full stop, else the one
 * after the widest silence. Never at or before `after`, the word of the cue before.
 */
function breakBefore(words, word, after) {
	let widest = word;
	for (let i = word; i > after; i--) {
		if (i === 0) return 0;
		if (/[.,:;?!]["')]*$/.test(words[i - 1].text) && words[i].gap >= BREATH) return i;
		if (words[i].gap > words[widest].gap) widest = i;
	}
	return widest;
}

/** The voice as stretches, `from` to `to` in the wav, each at a second of the scene, from the waits put into it. */
function stretches(seconds, waits) {
	const out = [{ from: 0, to: seconds, at: VOICE_DELAY }];
	for (const { cut, gap } of waits) {
		const last = out[out.length - 1];
		if (cut <= last.from) {
			last.at += gap;
			continue;
		}
		out.push({ from: cut, to: seconds, at: last.at + (cut - last.from) + gap });
		last.to = cut;
	}
	return out.map((s) => ({ from: round(s.from), to: round(s.to), at: round(s.at) }));
}
const round = (n) => Math.round(n * 1000) / 1000;

/**
 * When what a gesture shows was on screen, from what the hand did in it: its first press, key or turn of the wheel; else
 * its first rest on something; else its first camera move, half way. `acts` is what the driver noted (driver.cjs).
 */
function shownBy(acts, started) {
	const first = (ops) => acts.find((a) => ops.includes(a.op))?.t;
	const zoom = first(['zoom']);
	return first(['click', 'drag', 'type', 'key', 'wheel']) ?? first(['hover']) ?? (zoom === undefined ? started : zoom + 0.55);
}

/** Plays a scene's gestures on its words. The scene is as long as its voice, with its waits, and its gestures. */
async function cues(ctx, list) {
	const voice = ctx.voice;
	const words = flat(voice);
	if (!words.length) ctx.say(`${ctx.id} cues: no words.json for this scene, the gestures run one after the other`);
	const seconds = voice?.seconds ?? 0;
	// What has to be added to a second of the wav to get the second of the scene.
	let offset = VOICE_DELAY;
	const waits = [];
	const log = [];
	let after = -1;
	for (const cue of place(words, list, ctx.translated)) {
		const known = cue.word !== null && cue.word >= 0;
		if (cue.word === -1) ctx.say(`${ctx.id} cue "${cue.text}": WARNING, not in the voice after the cue before it`);
		const said = () => (known ? words[cue.word].start + offset : cue.end ? seconds + offset : null);
		const want = cue.end ? said() : known ? Math.max(0, said() - (cue.options.lead ?? LEAD)) : cue.word === null ? 0 : ctx.now();
		await ctx.at(want);
		const start = ctx.now();
		const acts = ctx.acts.length;
		let seen = null;
		const settle = (at) => {
			if (seen !== null) return;
			seen = at;
			const late = known ? seen - said() : 0;
			if (late <= LATE || cue.options.wait === false) return;
			const at0 = breakBefore(words, cue.word, after);
			waits.push({ cut: at0 === 0 ? 0 : words[at0].cut, gap: late, before: words[at0].text });
			offset += late;
			if (late > LONG_WAIT) ctx.say(`${ctx.id} cue "${cue.text}": WARNING, the voice waits ${late.toFixed(1)} s for it`);
		};
		const saidBefore = said();
		try {
			await cue.run({
				/** What the words speak of is on screen now, or at the time the hand's `act` gives (a click, a drag). */
				seen: (act) => settle(act?.t ? act.t - ctx.t0 : ctx.now()),
				/** Waits for later words of this cue, `lead` seconds before them. */
				until: async (own, lead = 0) => {
					const text = ctx.translated?.[own] ?? own;
					settle(shownBy(ctx.acts.slice(acts).map((a) => ({ ...a, t: a.t - ctx.t0 })), start));
					const word = find(words, text, Math.max(0, cue.word ?? 0));
					if (word < 0) ctx.say(`${ctx.id} cue "${cue.text}": WARNING, no words "${text}" to wait for`);
					else await ctx.at(words[word].start + offset - lead);
				},
			});
		} catch (error) {
			ctx.say(`${ctx.id} cue "${cue.text}": ${error?.message ?? error}`);
		}
		settle(shownBy(ctx.acts.slice(acts).map((a) => ({ ...a, t: a.t - ctx.t0 })), start));
		const end = ctx.now();
		const waited = known ? said() - saidBefore : 0;
		const line = { text: cue.text, start: round(start), startLate: round(start - want), seen: round(seen), end: round(end), waited: round(waited), ...(known ? { said: round(said()), lag: round(seen - said()) } : {}) };
		log.push(line);
		ctx.say(
			`${ctx.id} cue "${cue.text}": started ${line.startLate.toFixed(2)} s late, ` +
				(known ? `seen ${line.lag >= 0 ? '+' : ''}${line.lag.toFixed(2)} s from its words, voice waited ${line.waited.toFixed(2)} s, ` : '') +
				`took ${(end - start).toFixed(1)} s, ended at ${line.end.toFixed(1)}`,
		);
		if (known) after = cue.word;
	}
	const spokenEnd = words.length ? words[words.length - 1].end + offset : 0;
	await ctx.rpc('speech', { id: ctx.id, stretches: stretches(seconds, waits), cues: log });
	await ctx.at(Math.max(spokenEnd + TAIL, ctx.now() + DWELL));
}

/** Prints the cues of a recording's scenes with the times of their words. Returns how many are not in the voice. */
function check(recording) {
	const repo = path.resolve(__dirname, '..', '..');
	const timed = JSON.parse(fs.readFileSync(path.join(repo, 'tmp', recording, 'voice', config.voice, 'words.json'), 'utf8'));
	let missing = 0;
	const { scenes, translated } = require('./scenes.cjs').scenesOf(recording);
	for (const scene of scenes.list) {
		if (!scene.cues) continue;
		const words = flat(timed[scene.id]);
		console.log(`${scene.id}${words.length ? '' : ': no voice'}`);
		for (const cue of place(words, scene.cues({}), translated)) {
			if (cue.word === -1) missing++;
			console.log(`  ${cue.word === null ? cue.text.padStart(6) : cue.word < 0 ? 'NOT IN THE VOICE' : words[cue.word].start.toFixed(2).padStart(6)}  ${cue.word === null ? '' : cue.text}`);
		}
	}
	return missing;
}

module.exports = { cues, START, END, find, place, stretches, breakBefore, check };
if (require.main === module) process.exitCode = check(process.argv[2]) ? 1 : 0;
