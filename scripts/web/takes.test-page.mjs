// Takes of a microphone into the cells of an audio part. No microphone is opened: the page is given what goes to its own
// speakers as the input, so a note of the song has to come back at its place in the bar.
import { until } from './chrome.mjs';

/** A short note on the second beat of each bar. At 120 BPM a bar is 2 seconds, so it is half a second in. */
const SONG = `setcpm(120/4)
const BEEPS = { A: "~ square ~ ~", B: "~ square ~ ~" }
$beep: s("<A@2 B@2>".pickRestart(BEEPS)).note("c5").decay(.05).sustain(0).gain(.8)
`;
const BAR = 2;
const NOTE_AT = 0.5;

/** In the page: the input is what its speakers get, and each sample that starts is written down with where its first loud frame is. */
const PREPARE = `(() => {
	window.opened = [];
	navigator.mediaDevices.getUserMedia = async (constraints) => {
		const context = window.meter.context, to = context.createMediaStreamDestination();
		window.meter.connect(to);
		window.opened.push({ constraints, track: to.stream.getAudioTracks()[0] });
		return to.stream;
	};
	window.played = [];
	const start = AudioBufferSourceNode.prototype.start;
	AudioBufferSourceNode.prototype.start = function (time, offset, ...rest) {
		const data = this.buffer?.getChannelData(0);
		if (data) window.played.push({ seconds: this.buffer.duration, loud: data.findIndex((value) => Math.abs(value) > 0.03) / this.buffer.sampleRate, time });
		return start.call(this, time, offset, ...rest);
	};
})()`;

const item = (text) => `([...document.querySelectorAll('.menu-item')].find((one) => one.textContent.trim().startsWith(${JSON.stringify(text)})))`;
const SIGN = `!!document.querySelector('.mic-sign')`;
const CLOSED = `window.opened.every(({ track }) => track.readyState === 'ended')`;

/** The Push's buttons: +, Record, Undo, and the third one under the display, where the menu of + has Audio. */
const [ADD, RECORD, UNDO, THIRD] = [32, 86, 119, 22];

/** From a Push that is open beside the song: its + makes an audio part, its Record a take. `hit` presses a button by its number. */
export async function testPushTakes({ js, shot }, { text, replaceText, shows, check, hit }) {
	await js(PREPARE);
	await replaceText(SONG);
	await hit(ADD);
	// The first press marks it, the second takes it.
	await hit(THIRD);
	await hit(THIRD);
	check('the + of a Push makes an audio part', await until('the part', async () => (await text()).includes('$audio')).then(() => true, () => false), await text());
	// The red of the Push's own palette.
	const red = (row) => `(() => { const pad = document.querySelector('.push [aria-label="Pad 2, ${row}"]'); const [red, green, blue] = [1, 3, 5].map((at) => parseInt(pad.style.getPropertyValue('--light').slice(at, at + 2), 16)); return pad.classList.contains('dim') && red > 200 && green < 90 && blue < 90; })()`;
	check('its empty pads are red', await shows('the pads', `${red(1)} && ${red(2)}`));
	await shot('web-push-audio');
	await hit(RECORD);
	check('Record opens the input', await shows('the sign', SIGN), await text());
	await shot('web-push-recording');
	await hit(UNDO);
	check('Undo drops the take', (await shows('closed', `${CLOSED} && !${SIGN}`)) && !/Take\d/.test(await text()));
	check('and not the part', (await text()).includes('$audio'), await text());
	await js(`(() => { const pad = document.querySelector('.push [aria-label="Pad 2, 2"]'); const event = { bubbles: true, cancelable: true, pointerId: 6, button: 0 }; pad.dispatchEvent(new PointerEvent('pointerdown', event)); window.dispatchEvent(new PointerEvent('pointerup', event)); })()`);
	check('a red pad records into its scene', await until('the clip', async () => /"<~@2 Take\d+@2>"/.test(await text()), 20_000).then(() => true, () => false), await text());
	check('and the input is closed', await shows('closed', `${CLOSED} && !${SIGN}`));
	await js(`document.querySelector('.strip .stop').click()`);
}

/** On a phone: `touch` and `middle` are those of its test. The song in front is overwritten. */
export async function testPhoneTakes({ js, shot }, { touch, middle, shows, go, check }) {
	const content = `document.querySelector('.view-webview .cm-content')`;
	const view = `(${content}.cmTile ?? ${content}.cmView).view`;
	const tap = async (selector) => {
		await touch('touchStart', await middle(`document.querySelector(${JSON.stringify(selector)})`));
		await touch('touchEnd');
	};
	const fits = () => js(`(() => { const bar = document.querySelector('.take-bar'), words = bar.querySelector('.take-words'); return bar.scrollWidth <= innerWidth && words.scrollWidth <= words.clientWidth + 1 && [...bar.querySelectorAll('button')].filter((one) => one.offsetWidth).every((one) => { const { left, right, height } = one.getBoundingClientRect(); return left >= 0 && right <= innerWidth && height >= 38; }); })()`);
	const song = `${SONG}$audio: s("<~@4>".pickRestart({})).clip(1)\n`;
	await js(`${view}.dispatch({ changes: { from: 0, to: ${view}.state.doc.length, insert: ${JSON.stringify(song)} } })`);
	await go('session');
	check('an audio part has cells to record into', await shows('the cells', `document.querySelectorAll('.slot.records').length === 2 && document.querySelector('.take-bar').checkVisibility()`));
	check('the row for takes fits a phone', await fits(), await js(`document.querySelector('.take-bar').outerHTML`));
	await shot('web-phone-takes');
	await js(PREPARE);
	await js(`document.querySelector('.slot.records').scrollIntoView({ block: 'center', inline: 'center' })`);
	await tap('.slot.records');
	check('a tap on one opens the input, with the sign', await shows('the sign', SIGN));
	check('it counts in', await shows('the count', `/Starts in \\d/.test(document.querySelector('.take-words').textContent)`));
	check('the row still fits', await fits(), await js(`document.querySelector('.take-bar').outerHTML`));
	await shot('web-phone-recording');
	await tap('.take-bar .hand-button[title^="Close the microphone"]');
	check('Cancel closes it', await shows('closed', `${CLOSED} && !${SIGN}`));
	await js(`document.querySelector('.strip .stop').click()`);
}

/** `text` gives the song in front; `replaceText` writes it. */
export async function testTakes({ js, click, shot }, { text, replaceText, shows, check }) {
	const written = (what, pattern) => until(what, async () => pattern.test(await text()), 15_000).then(() => true, () => false);
	const choose = async (button, label) => {
		await click(`.take-bar .hand-button[title^="${button}"]`);
		await shows('the menu', `!!${item(label)}`);
		await click(item(label));
	};
	const original = await text();
	await replaceText(SONG);
	await click('.strip-view[data-view="session"]');
	await shows('two scenes', `document.querySelectorAll('.session .scene').length === 2`);
	check('a song with no audio part has no row for takes', await js(`!document.querySelector('.take-bar')?.checkVisibility()`));
	// A song that was just replaced is drawn again, and that closes an open menu: it is asked for once more then.
	await until('the new part', async () => {
		if (!(await js(`!!${item('New audio part')}`))) await click('.session .add-part');
		if (!(await js(`!!${item('New audio part')}`))) return false;
		await js(`${item('New audio part')}.click()`);
		return true;
	}, 10_000);
	check('+ Part makes an audio part', await written('the part', /\$audio: s\("<~@4>"\.pickRestart\(\{\}\)\)\.clip\(1\)/), await text());
	check('with cells to record into', await shows('the cells', `document.querySelectorAll('.slot.records').length === 2 && document.querySelector('.take-bar').checkVisibility()`));
	await shot('web-takes-ready');

	// The page has heard no sound yet: the song makes its output.
	await click('.strip .play');
	await until('the sound', () => js(`peak() > 0.01`), 20_000);
	await js(PREPARE);
	await choose('The microphone', 'Measure its delay');
	check('the delay of the input is measured', await shows('the message', `/microphone is \\d+ ms late/.test(document.body.innerText)`, 15_000), await js(`document.querySelector('.output')?.textContent.slice(-600)`));
	check('and the input is closed again', await shows('closed', `${CLOSED} && !${SIGN}`));
	await click('.strip .stop');
	await shows('silence', `!document.querySelector('.strip .play.on')`);

	await choose('How long', '1 bar');
	check('the microphone was not opened by any of that', (await js(`window.opened.length`)) === 1);
	await click('.slot.records');
	check('a press on a cell opens the input, with a sign over the page', await shows('the sign', SIGN));
	check('as it is, with nothing taken out of the sound', await js(`Object.values(window.opened.at(-1).constraints.audio).every((value) => value === false)`), await js(`JSON.stringify(window.opened.at(-1).constraints)`));
	check('it counts in', await shows('the count', `/Starts in \\d/.test(document.querySelector('.take-words').textContent)`));
	check('the cell is red', await js(`!!document.querySelector('.slot.taking')`));
	check('it records', await shows('the bar', `/Recording bar 1 of 1/.test(document.querySelector('.take-words').textContent)`));
	await shot('web-takes-recording');
	check('the take is a clip of the part, over its scene', await written('the clip', /\$audio: s\("<Take1@2 ~@2>"\.pickRestart\(\{ Take1: "<audio_take_1@1>" \}\)\)\.clip\(1\)/), await text());
	check('the microphone is closed after the take', await shows('closed', `${CLOSED} && !${SIGN}`));
	const takes = () => js(`window.played.filter(({ seconds }) => Math.abs(seconds - ${BAR}) < 0.001)`);
	const first = (await takes())[0];
	check('the note is at its place in the bar', first && Math.abs(first.loud - NOTE_AT) < 0.015, first);
	const before = (await takes()).length;
	check('the song plays the take from then on', await until('the clip', async () => (await takes()).length > before + 1, 15_000).then(() => true, () => false), await js(`window.played.slice(-6)`));
	check('on the bar line', await js(`(() => { const times = window.played.filter(({ seconds }) => Math.abs(seconds - ${BAR}) < 0.02).slice(-2).map(({ time }) => time); const bars = (times[1] - times[0]) / ${BAR}; return bars > 0.5 && Math.abs(bars - Math.round(bars)) < 0.02; })()`), await js(`window.played.slice(-4)`));
	await shot('web-takes-clip');

	await click('.slot.records');
	await shows('the sign', SIGN);
	await click('.take-bar .hand-button[title^="Close the microphone"]');
	check('Cancel closes it and keeps nothing', (await shows('closed', `${CLOSED} && !${SIGN}`)) && !/Take2/.test(await text()));
	await js(`navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }`);
	await click('.slot.records');
	check('a microphone that is not allowed says so', await shows('the message', `/microphone is not allowed here/.test(document.body.innerText)`));
	await click('.strip .stop');
	await click('.strip-view[data-view="code"]');
	await replaceText(original);
}
