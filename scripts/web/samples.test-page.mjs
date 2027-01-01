// Audio files dropped on a song: a clip in a cell of the Session, a part of its own, a clip on a lane of the Arrangement,
// the sound of an open clip, a line of code. The files go into samples/ and its strudel.json.
import { until } from './chrome.mjs';

const SONG = `setcpm(120/4)
const BASS = { Low: "c2*4", High: "c3*4" }
const VOX = { One: "bd*2" }
$bass: note("<Low@4 High@4>".pickRestart(BASS)).s("triangle").gain(.4)
$vox: s("<One@4 ~@4>".pickRestart(VOX)).gain(.3)
`;
// A sine as a WAV file of one channel, made in the page: 44 bytes of header, then 16 bit samples.
const WAV = `(name, seconds) => {
	const count = Math.round(44100 * seconds), view = new DataView(new ArrayBuffer(44 + count * 2));
	const word = (at, text) => [...text].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)));
	word(0, 'RIFF'); view.setUint32(4, 36 + count * 2, true); word(8, 'WAVEfmt '); view.setUint32(16, 16, true);
	view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, 44100, true); view.setUint32(28, 88200, true);
	view.setUint16(32, 2, true); view.setUint16(34, 16, true); word(36, 'data'); view.setUint32(40, count * 2, true);
	for (let i = 0; i < count; i++) view.setInt16(44 + i * 2, 9000 * Math.sin(i / 20), true);
	return new File([view.buffer], name, { type: 'audio/wav' });
}`;

/** `text` gives the song in front; `replaceText` writes it. */
export async function testSamples({ js, click, shot, press }, { text, replaceText, shows, check }) {
	/** Drops a file on what `find` gives, at `x` and `y` of its size. */
	const drop = (find, name, seconds, x = 0.5, y = 0.5) =>
		js(`(() => {
			const target = ${find}, box = target.getBoundingClientRect(), dataTransfer = new DataTransfer();
			dataTransfer.items.add((${WAV})(${JSON.stringify(name)}, ${seconds}));
			const event = { bubbles: true, cancelable: true, dataTransfer, clientX: box.x + box.width * ${x}, clientY: box.y + box.height * ${y} };
			target.dispatchEvent(new DragEvent('dragover', event));
			target.dispatchEvent(new DragEvent('drop', event));
		})()`);
	const written = (what, ...parts) => until(what, async () => { const now = await text(); return parts.every((part) => now.includes(part)); }).then(() => true, () => false);
	const cell = (row, column) => `document.querySelectorAll('.session .slot')[${row} * document.querySelectorAll('.session .title:not(.scenes-title)').length + ${column}]`;
	const view = async (name) => {
		await until(`the button of ${name}`, () => js(`!!document.querySelector('.strip-view[data-view="${name}"]')`));
		await click(`.strip-view[data-view="${name}"]`);
	};

	await replaceText(SONG);
	await view('session');
	await shows('two scenes', `document.querySelectorAll('.session .scene').length === 2`);
	await drop(cell(1, 1), 'Choir Ah.wav', 3);
	check('a file on an empty cell is a clip of that part, as long as the scene', await written('the clip', '"<One@4 ChoirAh@4>"', 'ChoirAh: "<choir_ah ~>"'), await text());
	await shows('the clip in its cell', `${cell(1, 1)}.textContent === 'ChoirAh'`);
	await drop(cell(0, 0), 'pad.wav', 5);
	check('a file on a part of notes is a part of its own in that scene', await written('the part', '$pad: s("<Pad@4 ~@4>".pickRestart(PAD))', 'Pad: "<pad ~@2>"'), await text());
	check('the scenes stay', (await js(`document.querySelectorAll('.session .scene').length`)) === 2);
	await shot('web-samples-session');

	await js(`${cell(1, 1)}.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 200 }))`);
	await js(`[...document.querySelectorAll('.menu-item')].find((item) => item.textContent.trim() === 'Edit the clip').click()`);
	await shows('the shape of the sample', `!!document.querySelector('.clip-window:not([hidden])[data-look="sample"] .waveform-wrap') && /seconds/.test(document.querySelector('.clip-window-note').textContent)`);
	await shot('web-clip-window-sample');
	await drop(`document.querySelector('.clip-window-sample')`, 'Breath.wav', 0.5);
	check('a file on the shape of a clip is its sound from then on', await written('the sound', 'ChoirAh: "breath"'), await text());
	await click('.crumbs .place-back');
	await js(`${cell(0, 1)}.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 200 }))`);
	await js(`[...document.querySelectorAll('.menu-item')].find((item) => item.textContent.trim() === 'Edit the clip').click()`);
	await shows('the clip editor', `!!document.querySelector('.clip-window:not([hidden]) .clip-editor')`);
	await shot('web-clip-window-notes');
	await js(`[...document.querySelectorAll('.clip-window-views button')].find((button) => button.textContent === 'Code').click()`);
	await shows('the code of the clip', `!!document.querySelector('.clip-window[data-look="code"] .clip-window-code .cm-line')`);
	await drop(`document.querySelector('.clip-window-box')`, 'Bell.wav', 1);
	check('a file on an open clip is its sound from then on', await written('the sound', 'One: "bell"'), await text());
	check('the clip shows its new sample', await shows('the sample', `[...document.querySelectorAll('.clip-window-views button')].some((button) => button.textContent === 'Sample')`));
	await click('.crumbs .place-back');

	await view('arrangement');
	await shows('the Arrangement', `document.querySelector('.view-webview .viewport-song').innerText.includes('pad')`);
	await drop(`document.querySelector('.arrangement .timeline')`, 'hit.wav', 0.3, 0.3, 0.97);
	check('a file on the empty place of the Arrangement is a part of its own', await written('the part', '$hit: s("<', 'Hit: "hit"'), await text());

	await view('code');
	await drop(`document.querySelector('.view-webview .cm-line')`, 'line.wav', 1);
	check('a file on the code is a line', await written('the line', '$line: s("line")'), await text());

	await click('.rail-button[title^="Share"]');
	const rows = `[...document.querySelectorAll('dialog .missing tr')].slice(1)`;
	check('Share lists the samples that are not in the link', await shows('the list', `${rows}.some((row) => row.innerText.includes('line'))`), await js(`${rows}.map((row) => row.innerText)`));
	const link = () => js(`document.querySelector('dialog .link-row .field').value`);
	const before = await link();
	await js(`(() => { const select = ${rows}[0].querySelector('select'); select.value = 'sound:square'; select.dispatchEvent(new Event('change')); })()`);
	check('another sound in its place changes the link and not the song', (await link()) !== before && !(await text()).includes('// strdltn:'));
	await shot('web-share-missing');
	await js(`${rows}[0].querySelector('.link').click()`);
	check('a click on where it is used goes to the line', await shows('the code', `!document.querySelector('dialog')`));

	await click('.rail-button[title="Files"]');
	await js(`document.querySelector('.file-row[data-path$="samples"] .file-name')?.click()`);
	const files = () => js(`[...document.querySelectorAll('.file-row')].map((row) => row.dataset.path).filter((path) => path.includes('samples/')).map((path) => path.split('samples/')[1]).join()`);
	check('the files are in samples/ with a list', await until('the files', async () => (await files()) === 'bell.wav,breath.wav,choir_ah.wav,hit.wav,line.wav,pad.wav,strudel.json').then(() => true, () => false), await files());
	await shot('web-samples-files');
	await press('Escape', 'Escape');
}
