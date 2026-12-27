// The 0.8 showcase's scenes (video/showcase-0.8.0.json), as driver.cjs plays them: the demo from its first bar to its
// last in one take, no voice. A scene starts on a bar of the song and shows one thing large while it plays there. The song
// is changed only in what each scene puts back at its end, so the arrangement plays as written.
const { tallPanel } = require('./panel.cjs');

const PARK = { x: 2440, y: 700 };
/** The panel's height for a Rack's cards at their tallest, in pixels of the zoomed window. */
const PANEL = 505;

/** The song's bar `bar`, by the clock that started with it. */
const atBar = (ctx, bar) => ctx.sleep(Math.max(0, (bar - ctx.songBar()) * ctx.BAR * 1000));

/** The Rack of a part in the Devices view. */
async function rackOf(ctx, part) {
	await ctx.cmd('strdltn.devices.focus');
	await ctx.api.rackSelect(ctx.uri.toString(), `$${part}`);
	const there = await ctx.until(() => ctx.api.rackPage()?.part === part && (ctx.api.rackPage()?.cards.length ?? 0) > 0, 6000);
	ctx.say(`${ctx.id} rack ${part}: ${there}, ${JSON.stringify(ctx.api.rackPage()?.cards)}`);
}

/** The camera on a card of the Rack, scrolled into sight; says so when it is not there. */
async function closeUp(ctx, card, pad = 40) {
	const css = `[data-card=${JSON.stringify(card)}]`;
	const box = await ctx.zoom({ css, reveal: true }, pad);
	if (!box) ctx.say(`${ctx.id}: WARNING, no card ${card}`);
}

/** The id of the Rack's card with this title: `s` is the sound. */
const cardId = (ctx, title) => ctx.api.rack()?.rack?.cards?.find((c) => c.title === title)?.id;

async function showCode(ctx, text, w = 1300, h = 420) {
	await ctx.scroll(text, 1200);
	const box = await ctx.codeBox(text, w, h);
	if (box) await ctx.zoom({ box }, 0);
	else ctx.say(`${ctx.id}: WARNING, no line ${text}`);
}

/** A scene from bar `from` to bar `to`; a step that fails says so and the take goes on. */
const scene = (id, from, to, ...steps) => ({
	id,
	run: async (ctx) => {
		await atBar(ctx, from);
		for (const [bar, step] of steps) {
			await atBar(ctx, bar);
			const late = ctx.songBar() - bar;
			if (late > 0.5) ctx.say(`${id} bar ${bar}: ${late.toFixed(1)} bars late`);
			await step(ctx).catch((error) => ctx.say(`${id} bar ${bar}: WARNING ${error?.message ?? error}`));
		}
		await atBar(ctx, to);
	},
});

/** The song from its first bar. The clock of the bars is the driver's own `ctx`: a scene has a copy of it. */
async function fromTheTop(ctx) {
	await ctx.seek(0);
	ctx.songStart = Date.now();
}
/** Again once the recording runs, or its first words are missed. */
let restart;

exports.stage = async () => undefined;

exports.setup = async (ctx) => {
	await ctx.cmd('workbench.action.closeSidebar');
	await ctx.cmd('strdltn.view.code');
	await ctx.cmd('strdltn.devices.focus');
	await tallPanel(ctx, PANEL);
	await rackOf({ ...ctx, id: 'setup' }, 'vocals');
	await ctx.scroll('$vocals:', 300);
	await ctx.park(PARK.x, PARK.y);
	await ctx.sleep(1500);
	await fromTheTop(ctx);
	restart = () => fromTheTop(ctx);
};

const knob = (param) => ({ css: `.rack-knob[data-param="${param}"] .knob-dial`, reveal: true });

exports.list = [
	scene('01-code', 0, 10,
		[0, async (ctx) => {
			await restart();
			await ctx.full();
		}],
		[4, (ctx) => showCode(ctx, '$vocals:')],
		[8.5, async (ctx) => {
			await ctx.full();
			await rackOf(ctx, 'kick');
			await ctx.scroll('$kick:', 1500);
		}]),
	scene('02-kick', 10, 17,
		[10, (ctx) => ctx.zoom({ region: 'panel' }, 0)],
		[12, (ctx) => closeUp(ctx, 'drum-rack', 20)]),
	scene('03-steps', 17, 26,
		[17, async (ctx) => {
			await ctx.api.clipOpen(ctx.uri, '$kick', 17);
			await ctx.sleep(300);
			await ctx.zoom({ css: '.clip-editor-box' }, 20);
		}],
		[24.5, async (ctx) => {
			await ctx.full();
			ctx.api.clipCloseAll();
			await rackOf(ctx, 'bass');
			await ctx.scroll('$bass:', 1200);
		}]),
	scene('04-bass', 26, 34,
		[26, (ctx) => ctx.zoom({ region: 'panel' }, 0)],
		[28, (ctx) => closeUp(ctx, 'filter')],
		[32.5, async (ctx) => {
			await ctx.zoom({ region: 'panel' }, 0);
			await rackOf(ctx, 'acid');
		}]),
	scene('05-acid', 34, 42,
		[34, (ctx) => closeUp(ctx, cardId(ctx, 'Distort'))],
		[35, (ctx) => ctx.drag(knob('distort'), null, { by: { x: 0, y: -70 } })],
		[37, (ctx) => showCode(ctx, 'const ACID_DRIVE')],
		[39.5, (ctx) => closeUp(ctx, 'filter')],
		[41.3, (ctx) => ctx.full()]),
	scene('06-build', 42, 50,
		[42, (ctx) => ctx.cmd('strdltn.view.arrangement')],
		[42.6, (ctx) => ctx.click({ css: '.arrangement-panel .tool', text: 'Fit' })],
		[43.4, (ctx) => ctx.zoom({ region: 'editor' }, 0)],
		[45, (ctx) => ctx.click({ css: '.tool[data-show="lanes"]' })],
		[48.8, async (ctx) => {
			await ctx.full();
			await ctx.cmd('strdltn.mixer.focus');
			// Every part's strip: the Faders show the parts of the selection.
			ctx.api.mixerSelect(0, ctx.text().length);
		}]),
	scene('07-drop', 50, 58,
		[50, (ctx) => ctx.zoom({ region: 'panel' }, 0)],
		[56.6, async (ctx) => {
			await ctx.full();
			await ctx.cmd('strdltn.view.code');
			await ctx.scroll('$pad:', 1500);
		}]),
	scene('08-pad', 58, 70,
		[58, async (ctx) => {
			await rackOf(ctx, 'pad');
			await ctx.zoom({ region: 'panel' }, 0);
		}],
		[60.5, (ctx) => closeUp(ctx, cardId(ctx, 'scale'))],
		[63, (ctx) => closeUp(ctx, cardId(ctx, 's'))],
		[65.5, (ctx) => closeUp(ctx, 'filter')],
		[69, (ctx) => ctx.full()]),
	scene('09-session', 70, 80,
		[70, (ctx) => ctx.cmd('strdltn.view.session')],
		[71, (ctx) => ctx.zoom({ region: 'editor' }, 0)],
		[72, (ctx) => ctx.click({ css: '.session .slot.filled', title: '^Clip Drop of bass in FINAL DROP', reveal: true })],
		[78.8, async (ctx) => {
			await ctx.full();
			await ctx.cmd('strdltn.view.code');
			await rackOf(ctx, 'fm');
			await ctx.scroll('$fm:', 1200);
		}]),
	scene('10-synth', 80, 89,
		[80.5, (ctx) => ctx.zoom({ region: 'panel' }, 0)],
		[82.5, (ctx) => closeUp(ctx, cardId(ctx, 's'))]),
	// The last note is in bar 100 and the song starts again at bar 104: the end card stands on the silence between.
	scene('11-outro', 89, 102.5,
		[89, (ctx) => ctx.full()],
		[91, (ctx) => ctx.scroll('$riser:', 2500)]),
];
