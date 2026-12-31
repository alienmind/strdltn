// The names of a song in its code: errors underlined where they are, the song's own functions in the completion and in
// the signature.
const EDITOR = `document.querySelector('.view-webview .cm-content')`;
const VIEW = `(${EDITOR}.cmTile ?? ${EDITOR}.cmView).view`;
const SONG = 'const bend = (f, p) => f.gain(p)\n$a: s("sawtoth*4").gain(.2)\n$b: bend(note("c"), .1)\n';
const MARKS = `[...document.querySelectorAll('.view-webview .song-problem')].map((one) => [one.textContent, one.title])`;

export async function testWords({ js, click, press, shot, type }, { replaceText, shows, check }) {
	const marked = (what, message) => shows(what, `${MARKS}.some(([text, title]) => text === ${JSON.stringify(what)} && title.includes(${JSON.stringify(message)}))`);
	const none = () => shows('no mark', `!document.querySelector('.view-webview .song-problem')`);
	const type_ = async (at, text) => {
		await js(`(() => { const view = ${VIEW}; const at = view.state.doc.toString().indexOf(${JSON.stringify(at)}) + ${at.length}; view.focus(); view.dispatch({ selection: { anchor: at } }); })()`);
		for (const letter of text) await type(letter);
	};
	const play = async (song) => {
		await replaceText(song);
		await js(`${VIEW}.focus()`);
		await press('Enter', 'Enter', 2);
	};

	await replaceText('$a: s("bd"\n$b: s("hh")\n');
	check('a bracket that is not closed is underlined while typing', await marked('(', 'the ( is not closed'), await js(MARKS));
	await replaceText(SONG);
	check('the mark goes when the code is right again', await none());
	await play(SONG);
	check('a sound nobody has is underlined with the one that was meant', await marked('sawtoth', 'Did you mean sawtooth?'), await js(MARKS));
	await shot('web-words-sound');
	await play(SONG.replace('sawtoth', 'sawtooth').replace('note(', 'noet('));
	check('so is a function', await marked('noet', 'Did you mean note?'), await js(MARKS));
	check('and the message of the error says it', await shows('the message', `document.querySelector('.view-webview .err-msg')?.textContent.includes('Did you mean note?')`), await js(`document.querySelector('.view-webview .err-msg')?.textContent`));
	await play(SONG.replace('sawtoth', 'sawtooth'));
	check('correct code has no mark', await none(), await js(MARKS));
	const status = (word) => shows(word, `document.querySelector('.status').textContent.includes('${word}')`);
	await status('playing');
	await click('.strip .stop');
	check('Stop ends it, also after an error', await status('stopped'), await js(`document.querySelector('.status').textContent`));

	await type_('$b: ', 'ben');
	check('the completion has the function of the song, with its parameters', await shows('the list', `[...document.querySelectorAll('.cm-tooltip-autocomplete li')].some((one) => one.textContent.includes('bend') && one.textContent.includes('(f, p)'))`));
	check('and those of Strudel', await shows('the rest', `document.querySelectorAll('.cm-tooltip-autocomplete li').length > 1`));
	await shot('web-words-completion');
	await press('Escape', 'Escape');
	await type_('$b: ben', 'd(');
	check('its signature shows while typing', await shows('the signature', `document.querySelector('.fn-sig')?.textContent.includes('bend(f, p)')`));
	await press('Escape', 'Escape');
}
