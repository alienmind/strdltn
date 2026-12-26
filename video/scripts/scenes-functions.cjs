// The functions video's scenes (video/strudel-functions.json, written by functions-build.mjs), as driver.cjs plays them:
// one take of one song that has a line per group of functions. Each step of a scene is a cue on its first words: S on its
// line, its Rack in the Devices view, and a mark for the composition, which draws the device large (src/Lesson.tsx).
const path = require('path');
const { START } = require('./cues.cjs');
const script = require(path.join(__dirname, '..', 'strudel-functions.json'));

/** Seconds from the edit to the new part's sound and devices, which its first words wait for. */
const LEAD = 0.9;
/** The panel's height for a Rack's cards at their tallest (`--rack-card-h` in src/devices/rack.css) and its tabs, in pixels of the zoomed window. */
const PANEL = 590;
/** Words of a line that name its cue. */
const WORDS = 4;
/** The cards of the Rack's page that are not a card of its model. */
const PAGE_CARDS = { Notes: 'notes', 'Drum Rack': 'drum-rack', Sequence: 'sequence', lpf: 'filter', hpf: 'filter', bpf: 'filter' };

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
	const cards = ctx.api.rack()?.rack?.cards ?? [];
	return [...new Set(names.map((name) => {
		const id = PAGE_CARDS[name] ?? cards.find((c) => c.title === name || c.kind === name)?.id;
		if (!id) ctx.say(`${ctx.id} ${part}: WARNING, no card ${name} in ${cards.map((c) => c.title).join(', ')}`);
		return id;
	}).filter(Boolean))];
}

async function show(ctx, step, seen) {
	await solo(ctx, [step.part, ...(step.with ? [step.with] : [])]);
	await ctx.scroll(`$${step.part}:`, 400);
	const cards = await rack(ctx, step.part, step.cards);
	const css = cards.map((id) => `[data-card=${JSON.stringify(id)}]`);
	await ctx.rpc('mark', { step: step.part, line: { css: '.cm-line', has: `$${step.part}:`, start: true }, cards: css });
	seen();
	// What the song's page says of the line, for the log: an error, and a picture with no notes in it.
	const wrong = ctx.vscode.languages.getDiagnostics(ctx.uri).map((d) => d.message);
	const lens = Object.entries(ctx.api.rackPage()?.lens ?? {}).filter(([, notes]) => !notes).map(([card]) => card);
	if (wrong.length || lens.length) ctx.say(`${ctx.id} ${step.part}: WARNING ${wrong.join('; ')} ${lens.length ? `no notes in ${lens.join(', ')}` : ''}`);
	if (!step.turn) return;
	const [param, up] = step.turn;
	await ctx.sleep(1600);
	await ctx.drag({ css: `.rack-knob[data-param=${JSON.stringify(param)}]`, reveal: true }, null, { by: { x: 0, y: -up } });
	await ctx.sleep(300);
	await ctx.park(ctx.PARK.x, ctx.PARK.y);
}

const firstWords = (text) => text.split(/\s+/).slice(0, WORDS).join(' ');

/** The window as every scene has it: the song over a panel as high as a Rack, and no side bar. */
exports.stage = async (ctx) => {
	await ctx.cmd('workbench.action.closeSidebar');
	await ctx.cmd('strdltn.devices.focus');
	await ctx.cmd('workbench.action.focusActiveEditorGroup');
};

exports.setup = async (ctx) => {
	await ctx.cmd('strdltn.view.code');
	await exports.stage(ctx);
	// The panel as high as a whole Rack. Run from an extension, the size commands change the editor also when the panel
	// has the focus: a lower editor is a higher panel.
	const height = async () => Math.round((await ctx.find({ css: '.part.panel', in: 'workbench' }))?.h ?? 0);
	const heights = [await height()];
	while (heights.at(-1) < PANEL && heights.length < 10) {
		await ctx.cmd('workbench.action.decreaseViewHeight');
		await ctx.sleep(150);
		heights.push(await height());
	}
	ctx.say(`${heights.at(-1) < PANEL ? 'WARNING: ' : ''}panel ${heights.join(', ')} px high of ${PANEL}`);
	await ctx.cmd('workbench.action.focusActiveEditorGroup');
	await ctx.park(2440, 760);
};

exports.list = script.scenes.map((scene) => ({
	id: scene.id,
	keep: true,
	cues: (ctx) => scene.steps.map((step, i) => [
		i || scene.id !== script.scenes[0].id ? firstWords(step.cue) : START,
		(c) => show({ ...ctx, PARK: { x: 2440, y: 760 } }, step, c.seen),
		{ lead: LEAD },
	]),
}));
