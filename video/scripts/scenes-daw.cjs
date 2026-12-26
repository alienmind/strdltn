// The 0.8 video's scenes (video/strdltn-v0.8.0.json), as driver.cjs plays them: one take (capture.mjs, ONE_TAKE) of
// examples/12-video.strudel, which plays on from the first scene to the last. Each scene's steps are groups spread over
// the length of its voice, as in scenes-fm1.cjs. A group that fails says so in driver.log and the take goes on.
//
// The Arrangement's lanes are one canvas, so a clip has no element to aim at: its place is worked out from the
// timeline's box after Fit (zoom = (width - 8) / bars, no scroll) and the lane's header, which sits level with it.
const RIGHT_PARK = { x: 1840, y: 170 };
// 12-video.strudel: 202 bars; its sections in the order of the Session's scene buttons.
const SONG_BARS = 202;
const SECTION = { DROP: 4, ACID: 5, MELODIC: 7 };
const DROP_BAR = 50;
const panelTab = (name) => ({ in: 'workbench', css: '.part.panel .action-item', text: `strdltn::${name}` });
// A button of the song tab's title bar, by its command title.
const titleButton = (title) => ({ in: 'workbench', css: '.editor-actions .action-label', title: `^strdltn: ${title}` });

/** The groups of a scene, each started at its share of the scene. */
async function steps(ctx, groups) {
	for (let i = 0; i < groups.length; i++) {
		await ctx.at((ctx.S * i) / groups.length);
		try {
			await groups[i]();
		} catch (error) {
			ctx.say(`${ctx.id} step ${i}: ${error?.message ?? error}`);
		}
	}
	// The last picture, mostly the code, stays long enough to read when the gestures ran past the voice.
	await ctx.sleep(1800);
}

/** The song tab in a view, by its title bar button as a hand would; the command when the button is not found. */
async function showView(ctx, view) {
	const titles = { arrangement: 'Arrangement', session: 'Session', code: 'Code' };
	if (!(await ctx.click(titleButton(titles[view])))) await ctx.cmd(`strdltn.view.${view}`);
	await ctx.sleep(500);
}

/** The camera on the code that holds `text`, scrolled into sight in the Strudel editor. */
async function zoomCode(ctx, text, w = 1000, h = 360) {
	// Again when the line is not drawn yet: the editor lays its lines out anew after a view was shown over it.
	let box;
	for (let tries = 0; tries < 5 && !box; tries++) {
		await ctx.scroll(text, 700);
		await ctx.sleep(300);
		box = await ctx.codeBox(text, w, h);
	}
	if (box) await ctx.zoom({ box }, 0);
	else ctx.say(`${ctx.id}: no code line ${text}`);
}

/** The Arrangement fitted to the window, and where bar `bar` of lane `part` is on the screen. */
async function laneSpot(ctx, part, bar) {
	const timeline = await ctx.find({ css: '.arrangement .timeline' });
	const head = await ctx.find({ css: '.arrangement .head', text: part });
	if (!timeline || !head) throw new Error(`no lane ${part}`);
	const zoom = Math.max(2, (timeline.w - 8) / SONG_BARS);
	return { x: timeline.x + bar * zoom, y: head.y + head.h / 2, zoom, timeline, head };
}

async function fit(ctx) {
	await ctx.click({ css: '.arrangement-panel .tool', text: 'Fit' });
	await ctx.sleep(400);
}

/** The band of a lane, a few bars either side of `from` to `to`, for the camera. */
const laneBox = (spot, from, to) => ({ box: { x: spot.timeline.x + from * spot.zoom - 40, y: spot.head.y - 60, w: (to - from) * spot.zoom + 80, h: 160 } });

/** A Rack's card of a kind (`distort`), by the id the page puts in `data-card`. */
function cardId(ctx, pattern) {
	return ctx.api.rack()?.rack?.cards?.find((c) => pattern.test(`${c.kind} ${c.title}`))?.id;
}

/** The part's Rack in strdltn::Devices, as the cursor on its line makes it. */
async function rackOf(ctx, label) {
	await ctx.api.revealText(`${label}:`);
	await ctx.api.rackSelect(ctx.uri.toString(), label);
	await ctx.until(() => ctx.api.rackPage()?.part === label.slice(1) && (ctx.api.rackPage()?.cards.length ?? 0) > 0, 8000);
	if (!(await ctx.click(panelTab('Devices')))) await ctx.cmd('strdltn.devices.focus');
}

/** A section launched from the Session's scene buttons, as Live's; it lands on the next bar line. */
async function launchSection(ctx, section) {
	const known = ctx.api.arrangement().jumps.length;
	ctx.api.arrangementMessage({ type: 'launch', section });
	return ctx.until(() => ctx.api.arrangement().jumps.slice(known).some((j) => j.state === 'landed' && j.section === section), 8000);
}

/** The pages a scene opened over the song (the clip editor, a menu) go, and the song tab shows its code. */
async function backToCode(ctx) {
	await ctx.key('Escape');
	ctx.api.clipCloseAll();
	await ctx.cmd('strdltn.view.code');
}

/**
 * Every tab but the song's goes (a tutorial stage, a tour page) and the song comes back to the front, playing. Never
 * "close the active editor": when the other tab has gone first, that closes the song, and the take goes silent.
 */
async function songToFront(ctx) {
	const { vscode } = ctx;
	const song = ctx.uri.toString();
	const others = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => !(t.input instanceof vscode.TabInputCustom && t.input.uri.toString() === song));
	if (others.length) await vscode.window.tabGroups.close(others, true).then(undefined, (e) => ctx.say(`close tabs: ${e?.message ?? e}`));
	await ctx.open();
	if (!ctx.api.sessions().some((s) => s.uri === song && s.started)) await ctx.play();
	await ctx.cmd('strdltn.view.code');
	await ctx.cmd('workbench.action.focusActiveEditorGroup');
}

/** A slider ridden by hand through `values`, a step every `ms`. */
async function ride(ctx, constant, values, ms = 300) {
	const index = ctx.sliderOf(constant);
	if (index < 0) throw new Error(`no slider ${constant}`);
	for (const v of values) {
		ctx.api.mixerSlider(index, String(v));
		await ctx.sleep(ms);
	}
}

exports.setup = async (ctx) => {
	await ctx.cmd('strdltn.view.code');
	await ctx.park(RIGHT_PARK.x, RIGHT_PARK.y);
};

const hook = {
	id: '01-hook',
	before: async (ctx) => {
		await ctx.seek(DROP_BAR);
		await ctx.sleep(800);
	},
	run: async (ctx) => {
		await steps(ctx, [
			() => ctx.full(),
			() => zoomCode(ctx, '$kick:', 1000, 220),
			() => zoomCode(ctx, '$bass:', 1100, 300),
			() => ctx.full(),
		]);
	},
};

const fourViews = {
	id: '02-four-views',
	run: async (ctx) => {
		const mode = () => ctx.api.arrangement().state?.mode;
		await steps(ctx, [
			async () => {
				await ctx.zoom({ region: 'editor' }, 0);
				await showView(ctx, 'arrangement');
			},
			() => showView(ctx, 'session'),
			// Tab goes between the two when the page lets the key through to VS Code; the command when it does not.
			async () => {
				for (const want of ['arrangement', 'session']) {
					await ctx.key('Tab');
					if (!(await ctx.until(() => mode() === want, 1500))) await ctx.cmd('strdltn.view.toggleArrangementSession');
					await ctx.sleep(900);
				}
			},
			async () => {
				await showView(ctx, 'code');
				await ctx.full();
			},
		]);
	},
};

const session = {
	id: '03-session',
	before: (ctx) => ctx.cmd('strdltn.view.session'),
	run: async (ctx) => {
		const drop = { css: '.session .slot.filled', title: '^Clip Drop of bass in DROP', reveal: true };
		await steps(ctx, [
			// The menu is a <select>: its native list does not take DevTools input, so the hand points at it and the pick
			// goes in as the page sends it.
			async () => {
				await ctx.zoom({ region: 'sidebar' }, 0);
				await ctx.hover({ css: '.song-quantize select' });
				await ctx.api.browserMessage({ type: 'quantize', value: '2bars' });
				await ctx.sleep(1200);
			},
			async () => {
				await ctx.zoom({ region: 'editor' }, 0);
				await ctx.click(drop);
				await ctx.zoom(drop, 160);
				const landed = await ctx.until(() => ctx.api.arrangement().launches.some((l) => l.chain === '$bass'), 9000);
				ctx.say(`03 bass Drop launched: ${landed}`);
			},
			async () => {
				await showView(ctx, 'code');
				await zoomCode(ctx, '// @quantize', 1000, 200);
				await ctx.sleep(1500);
				await zoomCode(ctx, 'const BASS = {', 1100, 300);
			},
		]);
	},
};

const arrangement = {
	id: '04-arrangement',
	// The gestures and the code: longer than the voice.
	extra: 4,
	before: (ctx) => ctx.cmd('strdltn.view.arrangement'),
	run: async (ctx) => {
		let spot;
		await steps(ctx, [
			// The snare rests from bar 66 to 146: a double click draws an empty clip of one bar there. One bar is about 7 px
			// wide at Fit, too narrow to have an edge to take (clipEditing.ts), so the stretch is shown on the Roll clip.
			async () => {
				await fit(ctx);
				spot = await laneSpot(ctx, 'snare', 72.5);
				await ctx.zoom(laneBox(spot, 30, 92), 0);
				await ctx.click({ x: spot.x, y: spot.y }, { double: true });
				await ctx.sleep(500);
				ctx.say(`04 drawn: ${ctx.text().match(/^\$snare: s\("[^"]*"/m)?.[0]}`);
			},
			// The Roll clip, bars 42 to 50, two bars later.
			async () => {
				spot = await laneSpot(ctx, 'snare', 46);
				await ctx.drag({ x: spot.x, y: spot.y }, null, { by: { x: 2 * spot.zoom, y: 0 } });
			},
			// Moved, it ends on bar 52: its right edge, a few pixels in, made two bars longer.
			async () => {
				await ctx.sleep(600);
				const edge = await laneSpot(ctx, 'snare', 52);
				await ctx.drag({ x: edge.x - 3, y: edge.y }, null, { by: { x: 2 * edge.zoom, y: 0 } });
				await ctx.sleep(600);
				await ctx.key('d', ['ctrl']);
			},
			async () => {
				await showView(ctx, 'code');
				await zoomCode(ctx, '$snare:', 1200, 200);
			},
		]);
	},
};

const clipCode = {
	id: '05-clip-code',
	before: (ctx) => ctx.cmd('strdltn.view.arrangement'),
	run: async (ctx) => {
		await steps(ctx, [
			// The vocals' Phrase clip, bars 26 to 42.
			async () => {
				await fit(ctx);
				const spot = await laneSpot(ctx, 'vocals', 34);
				await ctx.zoom({ region: 'editor' }, 0);
				await ctx.click({ x: spot.x, y: spot.y }, { double: true });
				await ctx.sleep(700);
				await ctx.zoom({ css: '.clip-popup-box' }, 30);
			},
			async () => {
				await ctx.click({ css: '.clip-popup-code' });
				await ctx.sleep(400);
				await zoomCode(ctx, 'const VOCALS = {', 1100, 320);
			},
			async () => {
				await ctx.zoom({ region: 'editor' }, 0);
				await ctx.cmd('strdltn.view.back');
			},
		]);
	},
};

/** The bass's clip Verse (bars 26 to 42) in the piano roll: Edit notes in its code popup, the API when that fails. */
async function openVerse(ctx) {
	await ctx.cmd('strdltn.view.arrangement');
	await fit(ctx);
	const spot = await laneSpot(ctx, 'bass', 34);
	await ctx.click({ x: spot.x, y: spot.y }, { double: true });
	await ctx.sleep(600);
	if (!(await ctx.click({ css: '.clip-popup .tool', text: 'Edit notes' }))) await ctx.api.clipOpen(ctx.uri, '$bass', 26);
	await ctx.until(() => ctx.api.clips().some((c) => c.visible), 5000);
	await ctx.sleep(600);
}

/**
 * Two notes drawn in the middle rows of the roll. Its rows are the scale's (the part writes degrees) and centred on the
 * Verse's notes, -20, -7 and -6, so the middle is an empty row: a click there adds a note.
 */
async function drawTwoNotes(ctx) {
	const roll = await ctx.find({ css: '.clip-editor .roll canvas' });
	if (!roll) throw new Error('no piano roll');
	const keys = 56;
	const ruler = 20;
	const velocity = Math.round(Math.max(28, Math.min(64, roll.h * 0.22)));
	const middle = roll.y + ruler + (roll.h - ruler - velocity) / 2;
	const across = (f) => roll.x + keys + (roll.w - keys) * f;
	await ctx.zoom({ box: roll }, 20);
	await ctx.click({ x: across(0.3), y: middle });
	await ctx.sleep(700);
	await ctx.click({ x: across(0.58), y: middle - 24 });
}

const pianoRoll = {
	id: '06-piano-roll',
	run: async (ctx) => {
		await steps(ctx, [
			async () => {
				await ctx.zoom({ css: '.controls-scale' }, 60);
				await ctx.hover({ css: '.controls-scale .scale-root' });
				await ctx.sleep(500);
				await ctx.hover({ css: '.controls-scale .scale-mode' });
			},
			async () => {
				await openVerse(ctx);
				await ctx.zoom({ css: '.clip-editor-box' }, 10);
				await ctx.hover({ css: '.clip-editor .tool', text: 'Scale' });
			},
			() => drawTwoNotes(ctx),
			async () => {
				await backToCode(ctx);
				await zoomCode(ctx, 'const BASS = {', 1100, 300);
			},
		]);
	},
	after: backToCode,
};

/** The Drum Rack's pad of a sound the kit has: the shaker, else another the part does not play yet. */
async function darkPad(ctx) {
	for (const sound of ['sh', 'cb', 'oh', 'cp']) {
		const pad = { css: `.pad[data-sound="${sound}"]:not(.on)` };
		if (await ctx.find(pad)) return pad;
	}
	return null;
}

const drums = {
	id: '07-drums',
	before: async (ctx) => {
		await ctx.cmd('strdltn.view.code');
		ctx.say(`07 MELODIC landed: ${await launchSection(ctx, SECTION.MELODIC)}`);
	},
	run: async (ctx) => {
		let pad;
		await steps(ctx, [
			async () => {
				await rackOf(ctx, '$perc');
				await ctx.zoom({ region: 'panel' }, 0);
				await ctx.hover({ css: '[data-card="drum-rack"]' });
			},
			async () => {
				pad = await darkPad(ctx);
				if (!pad) throw new Error('no dark pad on $perc');
				await ctx.click(pad);
				await ctx.sleep(1500);
				await ctx.zoom({ css: '[data-card="sequence"]', reveal: true }, 30);
				await ctx.sleep(1800);
				await ctx.click({ css: pad.css.replace(':not(.on)', '') });
			},
			async () => {
				if (!(await ctx.click({ css: '[data-card="sequence"] .card-expand', reveal: true }))) await ctx.api.clipOpen(ctx.uri, '$perc');
				await ctx.sleep(800);
				await ctx.zoom({ css: '.clip-editor-box' }, 10);
			},
			async () => {
				await backToCode(ctx);
				await zoomCode(ctx, '$perc:', 1100, 200);
			},
		]);
	},
	after: backToCode,
};

/** The filter's node, from the frequency and Q the Rack reads: x its frequency on a log axis, y its Q up to 24. */
async function filterNode(ctx) {
	const curve = await ctx.find({ css: '[data-card="filter"] canvas.filter-curve', reveal: true });
	const band = ctx.api.rackCurve()?.spec?.bands?.find((b) => b.type === 'lowpass');
	if (!curve || !band) return null;
	const unit = Math.log(Math.max(20, Math.min(20000, band.freq)) / 20) / Math.log(1000);
	return { x: curve.x + unit * curve.w, y: curve.y + curve.h - (Math.min(24, band.q) / 24) * curve.h };
}

/**
 * The end of the decay of $roll's envelope: attack not written (0.001 s), decay .15 of the knob's 2 s, sustain 0. Each
 * stage has a quarter of the picture, as wide as the square root of its time over its longest; 5 px of padding.
 */
async function decayCorner(ctx) {
	const box = await ctx.find({ css: '.adsr-device .env-box', reveal: true });
	if (!box) return null;
	const across = 0.25 * Math.sqrt(0.001 / 2) + 0.25 * Math.sqrt(0.15 / 2);
	return { x: box.x + 5 + across * (box.w - 10), y: box.y + box.h - 5 };
}

const deviceChain = {
	id: '08-device-chain',
	before: async (ctx) => {
		await ctx.cmd('strdltn.view.code');
		ctx.say(`08 ACID landed: ${await launchSection(ctx, SECTION.ACID)}`);
	},
	run: async (ctx) => {
		let distort;
		await steps(ctx, [
			async () => {
				await rackOf(ctx, '$roll');
				await ctx.zoom({ region: 'panel' }, 0);
				await ctx.drag({ css: '.rack-knob[data-param="lpq"] .knob-dial', reveal: true }, null, { by: { x: 0, y: -40 } });
			},
			async () => {
				const node = await filterNode(ctx);
				if (node) await ctx.drag(node, null, { by: { x: 45, y: -12 } });
				else ctx.say('08: no filter node');
				const corner = await decayCorner(ctx);
				if (corner) await ctx.drag(corner, null, { by: { x: 25, y: 0 } });
				else ctx.say('08: no envelope');
			},
			async () => {
				const id = cardId(ctx, /distort/i);
				if (!id) throw new Error('no Distort card');
				distort = { css: `[data-card="${id}"] .power`, reveal: true };
				await ctx.zoom({ css: `[data-card="${id}"]` }, 40);
				await ctx.click(distort);
				await ctx.sleep(1800);
				await ctx.click(distort);
			},
			async () => {
				await ctx.cmd('workbench.action.focusActiveEditorGroup');
				await zoomCode(ctx, '$roll:', 1100, 200);
			},
		]);
	},
};

const KEYBOARD = 'MIDI Keyboard';
/** Notes played on a keyboard, as the MIDI bridge takes them from a port: [MIDI pitch, ms held], legato. */
async function playKeys(ctx, notes) {
	for (const [pitch, held] of notes) {
		ctx.api.midiInject(KEYBOARD, [0x90, pitch, 100]);
		await ctx.sleep(held);
		ctx.api.midiInject(KEYBOARD, [0x80, pitch, 0]);
	}
}
// F phrygian, the song's scale, an eighth at 133 BPM being 226 ms.
const RIFF = [29, 41, 32, 41, 34, 41, 32, 36].map((pitch) => [pitch, 226]);

const midi = {
	id: '09-midi',
	// The take needs its count-in and a few bars: longer than the voice.
	extra: 4,
	before: async (ctx) => {
		await ctx.api.browserMessage({ type: 'recordInput', input: 'all' });
		await ctx.api.browserMessage({ type: 'overdub', on: false });
		await ctx.cmd('strdltn.view.code');
		// A section where the bass has a clip: the take goes into the clip that plays.
		ctx.say(`09 DROP landed: ${await launchSection(ctx, SECTION.DROP)}`);
	},
	run: async (ctx) => {
		await steps(ctx, [
			async () => {
				await rackOf(ctx, '$bass');
				await ctx.zoom({ region: 'panel' }, 0);
				await ctx.click({ css: '.rack-midi' });
				await ctx.sleep(500);
				await ctx.zoom({ css: '.menu' }, 40);
				await ctx.hover({ css: '.menu .menu-item', nth: 1 });
			},
			async () => {
				await ctx.key('Escape');
				await ctx.zoom({ region: 'panel' }, 0);
				const live = { css: '.rack .part-live' };
				await ctx.click(live);
				await playKeys(ctx, RIFF);
				await ctx.click(live);
			},
			// A: a bar of count-in, then the keys go into the bass's clip. A again ends the take, and it is written.
			async () => {
				const phase = () => ctx.api.clips().find((c) => c.label === '$bass')?.record.phase;
				const arm = { css: '.rack .part-arm' };
				await ctx.click(arm);
				if (!(await ctx.until(() => phase() === 'recording', 6000))) throw new Error(`the take did not start: ${phase()}`);
				await playKeys(ctx, RIFF);
				await ctx.click(arm);
				await ctx.sleep(400);
				ctx.say(`09 take: ${ctx.text().match(/^ {2}Drop: .*$/m)?.[0]}`);
				await zoomCode(ctx, 'const BASS = {', 1100, 300);
				await ctx.sleep(900);
			},
			// The notification with the .mid file's name is the proof: toasts show for this scene.
			async () => {
				await ctx.toasts(true);
				await ctx.zoom({ region: 'sidebar' }, 0);
				await ctx.click({ css: '.render-midi' });
				// The list of lengths: 16 bars, since the whole song holds the window for some 12 s.
				await ctx.sleep(500);
				await ctx.type('16');
				await ctx.key('Enter');
				await ctx.sleep(2500);
				await ctx.full();
			},
		]);
	},
	after: async (ctx) => {
		await ctx.key('Escape');
		await ctx.toasts(false);
	},
};

/** The points of a slider's automation lane, `[bar, value, bend?]`. */
async function lanePoints(ctx, name) {
	const lane = (await ctx.api.automation(ctx.uri)).view.lanes.find((l) => l.key.includes(name));
	if (!lane) throw new Error(`no automation lane ${name}`);
	return lane.points;
}

/** The two neighbouring points farthest apart in time. */
function longestSegment(points) {
	const pairs = points.slice(1).map((p, i) => [points[i], p]);
	if (!pairs.length) throw new Error('no segment drawn');
	return pairs.reduce((best, pair) => (pair[1][0] - pair[0][0] > best[1][0] - best[0][0] ? pair : best));
}

/** Where a bar and a value (0 to 1) of an automation lane are on the screen, the Arrangement fitted. */
async function automationSpot(ctx, name) {
	const timeline = await ctx.find({ css: '.arrangement .timeline' });
	const head = await ctx.find({ css: '.arrangement .head.auto', has: name });
	if (!timeline || !head) throw new Error(`no lane ${name}`);
	const zoom = Math.max(2, (timeline.w - 8) / SONG_BARS);
	const pad = 5;
	return { top: head.y, x: (bar) => timeline.x + bar * zoom, y: (value) => head.y + pad + (1 - value) * (head.h - 2 * pad) };
}

/** The Arrangement scrolled down, as a hand turns the wheel, to the automation lane `name`: the lanes are below the parts. */
async function laneInSight(ctx, name) {
	for (let tries = 0; tries < 6; tries++) {
		const timeline = await ctx.find({ css: '.arrangement .timeline' });
		const head = await ctx.find({ css: '.arrangement .head.auto', has: name });
		// Clear of the overview at the bottom of the canvas.
		if (timeline && head && head.y + head.h < timeline.y + timeline.h - 60) return;
		await ctx.wheel({ css: '.arrangement .timeline' }, 240, 3);
	}
	throw new Error(`the lane ${name} did not come into sight`);
}

const automation = {
	id: '10-automation',
	// The lane is drawn and bent on camera: longer than the voice.
	extra: 3,
	before: async (ctx) => {
		await ctx.cmd('strdltn.view.code');
		// The Faders view shows the strip of the part the cursor is in.
		await ctx.api.revealText('$vocals:');
		await ctx.cmd('strdltn.mixer.focus');
	},
	run: async (ctx) => {
		const record = { css: 'button.record.automation' };
		const fader = () => ({ css: `section.strip[data-chain="${ctx.chain('vocals')}"] input[type=range]` });
		await steps(ctx, [
			async () => {
				await ctx.zoom({ region: 'sidebar' }, 0);
				if (!(await ctx.click(record))) ctx.api.automationRecord(true);
				await ctx.zoom({ region: 'panel' }, 0);
				await ctx.hover(fader());
				// The vocals' fader (0 to 1) down and up again, as a hand rides it.
				await ride(ctx, 'VOCALS_VOL', [0.5, 0.42, 0.34, 0.28, 0.34, 0.45, 0.56, 0.62, 0.56]);
				if (!(await ctx.click(record))) ctx.api.automationRecord(false);
			},
			async () => {
				await showView(ctx, 'arrangement');
				await fit(ctx);
				await ctx.click({ css: '.tool[data-show="lanes"]' });
				await ctx.zoom({ region: 'editor' }, 0);
				await laneInSight(ctx, 'VOCALS_VOL');
				await ctx.hover({ css: '.arrangement .head.auto', has: 'VOCALS_VOL' });
			},
			// A ramp drawn by hand after the ride, then its line pulled up into a curve with Shift.
			async () => {
				const spot = await automationSpot(ctx, 'VOCALS_VOL');
				const at = (bar, value) => ({ x: spot.x(bar), y: spot.y(value) });
				await ctx.zoom({ box: { x: spot.x(100) - 40, y: spot.top - 60, w: spot.x(170) - spot.x(100) + 80, h: 170 } }, 0);
				// In short steps: the hand's path is an arc, and over the whole length it leaves the lane.
				const [from, to] = [at(110, 0.15), at(160, 0.9)];
				const step = { x: (to.x - from.x) / 5, y: (to.y - from.y) / 5 };
				await ctx.drag(from, null, { steps: Array(5).fill(step) });
				await ctx.sleep(500);
				const points = await lanePoints(ctx, 'VOCALS_VOL');
				const [a, b] = longestSegment(points.filter(([bar]) => bar >= 105 && bar <= 165));
				await ctx.drag(at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), null, { by: { x: 0, y: 12 }, modifiers: ['shift'] });
				ctx.say(`10 bent: ${JSON.stringify((await lanePoints(ctx, 'VOCALS_VOL')).filter(([bar]) => bar >= 105 && bar <= 165))}`);
			},
			async () => {
				await showView(ctx, 'code');
				await zoomCode(ctx, '.gain(arrange(', 1200, 220);
			},
		]);
	},
	after: async (ctx) => {
		ctx.api.automationRecord(false);
		await ctx.cmd('strdltn.view.code');
	},
};

const faders = {
	id: '11-faders',
	run: async (ctx) => {
		const { api } = ctx;
		await steps(ctx, [
			async () => {
				await ctx.zoom({ region: 'panel' }, 0);
				await ctx.hover({ css: '.macro-bar .macros' });
				for (const v of [0.1, 0.25, 0.4, 0.55, 0.7, 0.8]) {
					await api.mixerMacro(0, { value: v });
					await ctx.sleep(250);
				}
			},
			async () => {
				await ctx.hover({ css: '.macro-bar .slots' });
				await api.mixerSnapshot(0, 'store');
				await ride(ctx, 'PAD_VOL', [0.2, 0.12, 0.06]);
				await ride(ctx, 'HH_VOL', [0.12, 0.06, 0.02]);
			},
			async () => {
				await ctx.hover({ css: '.macro-bar .morph' });
				for (let i = 1; i <= 8; i++) {
					api.mixerMorph(0, i / 8);
					await ctx.sleep(250);
				}
				await zoomCode(ctx, '// @macro 1 BUILDUP', 1100, 260);
			},
		]);
	},
};

const live = {
	id: '11b-live',
	run: async (ctx) => {
		const strip = `section.strip[data-chain="${ctx.chain('bass')}"]`;
		await steps(ctx, [
			async () => {
				// The Faders show the strips of the parts under the cursor.
				await ctx.api.revealText('$bass:');
				if (!(await ctx.click(panelTab('Faders')))) await ctx.cmd('strdltn.mixer.focus');
				await ctx.zoom({ region: 'panel' }, 0);
				await ctx.click({ css: `${strip} input[type=range]` }, { right: true });
				await ctx.sleep(500);
				await ctx.click({ css: '.menu .menu-item', text: 'Modulate' });
				await ctx.sleep(600);
				await ctx.zoom({ css: '.popover.lfo' }, 40);
			},
			async () => {
				await ctx.key('Escape');
				await ctx.zoom({ region: 'panel' }, 0);
				const button = { css: `${strip} .part-live` };
				await ctx.click(button);
				await ctx.sleep(1800);
				await ctx.click(button);
			},
		]);
	},
	after: (ctx) => ctx.key('Escape'),
};

const code = {
	id: '12-code',
	before: (ctx) => ctx.cmd('strdltn.view.code'),
	run: async (ctx) => {
		await steps(ctx, [
			async () => {
				await zoomCode(ctx, '$acid:', 1100, 320);
				await ctx.hover({ code: '.lpf(perlin' });
				await ctx.sleep(1800);
				// A scratch line under BEAT; the song is put back after the scene, and Undo takes it out on camera.
				await ctx.click({ code: 'const BEAT = 60 / 133', at: 'end' });
				await ctx.key('Enter');
				await ctx.type('x.rib(');
				await ctx.sleep(1500);
				await ctx.key('Escape');
				for (let i = 0; i < 3; i++) await ctx.key('z', ['ctrl']);
			},
			// The title bar's list of sections: MELODIC shows in the Arrangement; the Code button comes back.
			async () => {
				await ctx.zoom({ region: 'editor' }, 0);
				if (!(await ctx.click(titleButton('Show a section')))) await ctx.cmd('strdltn.view.sections');
				await ctx.sleep(500);
				await ctx.type('MELODIC');
				await ctx.key('Enter');
				await ctx.sleep(1500);
				await showView(ctx, 'code');
			},
			async () => {
				await ctx.click(titleButton('Collapse all parts'));
				await ctx.sleep(2200);
				await ctx.click(titleButton('Expand all parts'));
			},
		]);
	},
	after: async (ctx) => {
		await ctx.key('Escape');
		await ctx.cmd('strdltn.parts.expand');
	},
};

const learn = {
	id: '13-learn',
	run: async (ctx) => {
		const { api } = ctx;
		await steps(ctx, [
			async () => {
				await api.tourStart(true);
				await ctx.sleep(800);
				await ctx.zoom({ css: '.tour-callout:not([hidden])' }, 60);
				for (let i = 0; i < 2; i++) {
					if (!(await ctx.click({ css: '.tour-callout:not([hidden]) .tour-skip' }))) await api.tourAction('skip');
					await ctx.sleep(900);
				}
				if (!(await ctx.click({ css: '.tour-callout:not([hidden]) .tour-stop' }))) await api.tourAction('stop');
			},
			async () => {
				const stage = await api.tutorialOpen('1-1');
				ctx.say(`13 tutorial: ${stage?.uri}`);
				await ctx.sleep(1200);
				await ctx.zoom({ region: 'editor' }, 0);
				const verify = { css: 'button', text: 'Verify' };
				if (!(await ctx.click(verify)) && stage) await api.tutorialVerify(ctx.vscode.Uri.parse(stage.uri));
			},
		]);
	},
	after: songToFront,
};

const close = {
	id: '14-close',
	// Five seconds more than the voice, for the end card over the song.
	extra: 5,
	run: async (ctx) => {
		await steps(ctx, [
			async () => {
				await ctx.cmd('strdltn.view.code');
				await ctx.full();
				await ctx.park(RIGHT_PARK.x, RIGHT_PARK.y);
			},
		]);
	},
};

// The scene's id goes into the ctx its steps see, so a failed step names its scene in driver.log.
const withId = (scene) => ({ ...scene, run: (ctx) => scene.run({ ...ctx, id: scene.id }) });
exports.list = [hook, fourViews, session, arrangement, clipCode, pianoRoll, drums, deviceChain, midi, automation, faders, live, code, learn, close].map(withId);
