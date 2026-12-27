// The functions video's scenes (the scripts that functions-build.mjs writes, one per language), as driver.cjs plays them:
// one take of one song that has a line per group of functions. Each step of a scene is a cue on its first words: S on its
// line, its Rack in the Devices view, and a mark for the composition, which draws the device large (src/Lesson.tsx).
const fs = require('fs');
const path = require('path');
const { START } = require('./cues.cjs');
const { tallPanel } = require('./panel.cjs');

/** Seconds from the edit to the new part's sound and devices, which its first words wait for. */
const LEAD = 0.9;
/** The panel's height for a Rack's cards at their tallest (`--rack-card-h` in src/devices/rack.css) and its tabs, in pixels of the zoomed window. */
const PANEL = 590;
/** Seconds before its words that a number changes, and that the hand leaves for a knob. */
const [CHANGE_LEAD, TURN_LEAD, EDITOR_LEAD] = [0.25, 1, 0.8];
/** The song's drum parts, name and code. */
const DRUMS = new Map([...fs.readFileSync(path.join(__dirname, '..', 'songs', 'functions.strudel'), 'utf8').matchAll(/^S?\$(\w+): (s\(.*)$/gm)].map(([, name, code]) => [name, code.trim()]));
/** Words of a line that name its cue. */
const WORDS = 4;
/** The cards of the Rack's page that are not a card of its model. */
const PAGE_CARDS = { Notes: 'notes', 'Drum Rack': 'drum-rack', Sequence: 'sequence', lpf: 'filter', hpf: 'filter', bpf: 'filter', 'Low-pass': 'filter', 'High-pass': 'filter', 'Band-pass': 'filter' };

/** S on the parts in `names` and on no other, in the song's text. */
async function solo(ctx, names) {
	const { vscode } = ctx;
	const document = vscode.workspace.textDocuments.find((d) => d.uri.toString() === ctx.uri.toString());
	const edit = new vscode.WorkspaceEdit();
	document.getText().split(/\r?\n/).forEach((line, i) => {
		const [, s, name] = /^(S?)\$(\w+):/.exec(line) ?? [];
		if (!name || names.includes(name) === !!s) return;
		edit.replace(document.uri, new vscode.Range(i, 0, i, s.length), s ? '' : 'S');
	});
	await vscode.workspace.applyEdit(edit);
	await ctx.cmd('strdltn.play');
}

/** The Rack of `part` in the page, and the page's ids of the cards named in the script. */
async function rack(ctx, part, names) {
	await ctx.api.rackSelect(ctx.uri.toString(), `S$${part}`);
	await ctx.until(() => ctx.api.rackPage()?.part === part && (ctx.api.rackPage()?.cards.length ?? 0) > 0, 6000);
	return idsOf(ctx, part, names);
}

const cardsOf = (ctx) => ctx.api.rack()?.rack?.cards ?? [];
const idCss = (ids) => ids.map((id) => `[data-card=${JSON.stringify(id)}]`);

/** The page's ids of the cards named in the script. */
function idsOf(ctx, part, names) {
	const cards = cardsOf(ctx);
	return [...new Set(names.map((name) => {
		const id = PAGE_CARDS[name] ?? cards.find((c) => c.title === name || c.kind === name)?.id;
		if (!id) ctx.say(`${ctx.id} ${part}: WARNING, no card ${name} in ${cards.map((c) => c.title).join(', ')}`);
		return id;
	}).filter(Boolean))];
}

/** What the cards say, to know when the Rack has read the line again. */
const saying = (ctx) => JSON.stringify(cardsOf(ctx).map((c) => [c.title, c.params.map((p) => [p.name, p.kind, p.value, p.text])]));

/** The cards to point at after a change: the step's that are still there, and those the change brought. */
function namesAfter(ctx, names, before) {
	const cards = cardsOf(ctx);
	const kept = names.filter((name) => PAGE_CARDS[name] || cards.some((c) => c.title === name || c.kind === name));
	const fresh = cards.map((c) => c.title).filter((title) => !before.includes(title));
	return kept.length + fresh.length ? [...kept, ...fresh] : names;
}

/** The functions of the step that its line has now, for the composition to light. */
function functionsOn(ctx, step) {
	const line = ctx.text().split(/\r?\n/).find((l) => l.startsWith(`S$${step.part}: `)) ?? '';
	return (step.functions ?? []).filter((name) => new RegExp(`\\b${name}\\b`).test(line));
}

/** After a change the frame and the magnifier go to the devices the line has now, once they are drawn. */
async function follow(ctx, step, shown, run, named) {
	const [said, before] = [saying(ctx), cardsOf(ctx).map((c) => c.title)];
	await run();
	await ctx.until(() => saying(ctx) !== said, 2500);
	const ids = cardsOf(ctx).map((c) => c.id).join();
	await ctx.until(() => ctx.api.rackPage()?.part === step.part && ctx.api.rackPage()?.cards.map((c) => c.id).join() === ids, 2500);
	const names = named ? named.split('|') : namesAfter(ctx, shown.names, before);
	shown.names = names;
	shown.css = idCss(idsOf(ctx, step.part, names));
	if (ctx.api.clips().some((clip) => clip.visible)) return markEditor(ctx, step);
	await ctx.rpc('mark', { step: step.part, line: lineOf(step), cards: shown.css, again: true, swap: true, on: functionsOn(ctx, step) });
}

/** Pieces of the part's line for others, `[from, to]`, and the song plays it: the number in the code, its knob and the sound at once. */
async function change(ctx, part, pairs) {
	const { vscode } = ctx;
	const document = vscode.workspace.textDocuments.find((d) => d.uri.toString() === ctx.uri.toString());
	const row = document.getText().split(/\r?\n/).findIndex((line) => line.startsWith(`S$${part}:`));
	const old = row < 0 ? '' : document.lineAt(row).text;
	const text = pairs.reduce((line, [from, to]) => line.replace(from, () => to), old);
	if (text === old) return ctx.say(`${ctx.id} ${part}: WARNING, nothing to change for ${JSON.stringify(pairs)}`);
	const edit = new vscode.WorkspaceEdit();
	edit.replace(document.uri, document.lineAt(row).range, text);
	await vscode.workspace.applyEdit(edit);
	await ctx.cmd('strdltn.play');
}

/** A knob dragged up by `up` pixels, and the song plays the number it wrote. */
async function turn(ctx, param, up) {
	await ctx.drag({ css: `.rack-knob[data-param=${JSON.stringify(param)}]`, reveal: true }, null, { by: { x: 0, y: -up } });
	await ctx.sleep(300);
	await ctx.cmd('strdltn.play');
	await ctx.park(ctx.PARK.x, ctx.PARK.y);
}

/**
 * The drum parts that do not play, emptied while the step sequencer is open, as it has a row for each drum of the song;
 * `silence` keeps the number of parts, and so their colors. They come back from the song as it was built.
 */
async function otherDrums(ctx, shown) {
	const { vscode } = ctx;
	const document = vscode.workspace.textDocuments.find((d) => d.uri.toString() === ctx.uri.toString());
	const edit = new vscode.WorkspaceEdit();
	document.getText().split(/\r?\n/).forEach((line, i) => {
		const [, name, code] = /^\$(\w+): (.*)$/.exec(line) ?? [];
		if (!name || !DRUMS.has(name)) return;
		const wanted = shown ? DRUMS.get(name) : 'silence';
		if (code !== wanted) edit.replace(document.uri, new vscode.Range(i, 0, i, line.length), `$${name}: ${wanted}`);
	});
	if (edit.size) await vscode.workspace.applyEdit(edit);
}

/** The part's piano roll or step sequencer over the song, and a mark of its own, so the picture shows it and not the cards. */
async function openEditor(ctx, step) {
	await ctx.api.clipOpen(ctx.uri, `S$${step.part}`);
	if (!(await ctx.until(() => ctx.api.clips().some((c) => c.visible), 4000))) return ctx.say(`${ctx.id} ${step.part}: WARNING, no clip editor`);
	await otherDrums(ctx, false);
	await ctx.sleep(300);
	await markEditor(ctx, step);
}

/** The editor hides the line, so its code goes with the mark, for the composition to write. */
function markEditor(ctx, step) {
	const line = ctx.text().split(/\r?\n/).find((l) => l.startsWith(`S$${step.part}: `)) ?? '';
	return ctx.rpc('mark', { step: step.part, line: null, cards: ['.clip-editor-box'], again: true, code: line.replace(/^\S+ /, '') });
}

async function closeEditor(ctx, step, css) {
	await otherDrums(ctx, true);
	ctx.api.clipCloseAll();
	await ctx.sleep(200);
	await ctx.rpc('mark', { step: step.part, line: lineOf(step), cards: css, again: true });
}

const lineOf = (step) => ({ css: '.cm-line', has: `$${step.part}:`, start: true });

async function show(ctx, step, cue) {
	if (ctx.api.clips().length) await otherDrums(ctx, true);
	ctx.api.clipCloseAll();
	await solo(ctx, [step.part, ...(step.with ?? [])]);
	await ctx.scroll(`$${step.part}:`, 400);
	const cards = await rack(ctx, step.part, step.cards);
	const shown = { names: step.cards, css: idCss(cards) };
	await ctx.rpc('mark', { step: step.part, line: lineOf(step), cards: shown.css, on: functionsOn(ctx, step) });
	cue.seen();
	// What the song's page says of the line, for the log: an error, and a picture with no notes in it.
	const wrong = ctx.vscode.languages.getDiagnostics(ctx.uri).map((d) => d.message);
	const lens = Object.entries(ctx.api.rackPage()?.lens ?? {}).filter(([, notes]) => !notes).map(([card]) => card);
	if (wrong.length || lens.length) ctx.say(`${ctx.id} ${step.part}: WARNING ${wrong.join('; ')} ${lens.length ? `no notes in ${lens.join(', ')}` : ''}`);
	// What it does on later words, in their order.
	const acts = [
		...(step.change ?? []).map(([words, ...rest]) => ({ words, lead: CHANGE_LEAD, run: () => follow(ctx, step, shown, () => change(ctx, step.part, rest.filter(Array.isArray)), rest.find((r) => typeof r === 'string')) })),
		...(step.turn ? [{ words: step.turn[2], lead: TURN_LEAD, run: () => turn(ctx, step.turn[0], step.turn[1]) }] : []),
		...(step.editor ?? []).map((words, i) => ({ words, lead: EDITOR_LEAD, run: () => (i ? closeEditor(ctx, step, shown.css) : openEditor(ctx, step)) })),
	].sort((a, b) => step.cue.indexOf(a.words) - step.cue.indexOf(b.words));
	for (const act of acts) {
		await cue.until(act.words, act.lead);
		await act.run();
	}
}

const firstWords = (text) => text.split(/\s+/).slice(0, WORDS).join(' ');

/** The window as every scene has it: the song over a panel as high as a Rack, and no side bar. */
const stage = async (ctx) => {
	await ctx.cmd('workbench.action.closeSidebar');
	await ctx.cmd('strdltn.devices.focus');
	await ctx.cmd('workbench.action.focusActiveEditorGroup');
};

const setup = async (ctx) => {
	await ctx.cmd('strdltn.view.code');
	await stage(ctx);
	// The panel as high as a whole Rack.
	await tallPanel(ctx, PANEL);
	await ctx.park(2440, 760);
};

/** The scenes of one language's script. */
exports.of = (script) => ({
	outro: (script.endSeconds ?? 5) + 1.5,
	stage,
	setup,
	list: script.scenes.map((scene) => ({
		id: scene.id,
		keep: true,
		cues: (ctx) => scene.steps.map((step, i) => [
			i || scene.id !== script.scenes[0].id ? firstWords(step.cue) : START,
			(c) => show({ ...ctx, PARK: { x: 2440, y: 760 } }, step, c),
			{ lead: LEAD },
		]),
	})),
});
