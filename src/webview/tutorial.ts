// The HUD of the tutorial game (#6d) in the Strudel editor of a tutorial file: the stage, Verify, Hint, Retry, Next,
// the score, the Hardcore countdown, the red wash that stays until a Verify passes, the green flash, and short sounds
// made with Web Audio. The host decides everything (src/extension/tutorial.ts) and sends the HUD whole; this file
// draws it and sends the buttons back. See "Tutorial game" in doc/ARCHITECTURE.md.
import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';
import type { FromWebview, TutorialView } from '../shared/protocol';
import type { TutorialAction, TutorialHud } from '../shared/tutorial';
import { el } from '../ui/dom.ts';
import { locateCallout } from '../ui/callout.ts';

export interface TutorialDeps {
	post(message: FromWebview): void;
	editor(): EditorView | undefined;
	/** The engine's AudioContext: the sounds play beside the song, on the same clock. */
	audio(): AudioContext | undefined;
	/** Plays the code as Ctrl+Enter does. Verify plays first, so the user hears what is checked. */
	play(): Promise<void>;
}

let deps: TutorialDeps | undefined;
let hud: TutorialHud | null = null;
let root: HTMLElement | undefined;
let wash: HTMLElement | undefined;
/** The last event the page made a sound and a flash for. */
let seenSeq = 0;
let washState: TutorialView['wash'] = 'none';
let collapsed = false;
let markedLine: number | undefined;
/** The host's clock minus ours, from the HUD's `now`. */
let clockSkew = 0;
let countdown: ReturnType<typeof setInterval> | undefined;
let lastTick = -1;
const played: string[] = [];

// ---- The marked line ----

const markLine = StateEffect.define<number | null>();
const lineMark = Decoration.line({ class: 'strdltn-tut-line' });
const markField = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(marks, transaction) {
		marks = marks.map(transaction.changes);
		for (const effect of transaction.effects) {
			if (!effect.is(markLine)) continue;
			const line = effect.value;
			const doc = transaction.state.doc;
			marks = line === null || line < 0 || line >= doc.lines ? Decoration.none : Decoration.set([lineMark.range(doc.line(line + 1).from)]);
		}
		return marks;
	},
	provide: (field) => EditorView.decorations.from(field),
});

/** The editor extension that marks the line a failed check is about. */
export function tutorialExtension(): Extension {
	return markField;
}

// ---- Sounds ----

/** A short tone: frequency, start offset and length in seconds, wave, peak gain. Quiet, so the song stays in front. */
function tone(context: AudioContext, at: number, frequency: number, length: number, type: OscillatorType, peak: number, endFrequency?: number): void {
	const osc = context.createOscillator();
	const gain = context.createGain();
	osc.type = type;
	osc.frequency.setValueAtTime(frequency, at);
	if (endFrequency) osc.frequency.exponentialRampToValueAtTime(endFrequency, at + length);
	gain.gain.setValueAtTime(0.0001, at);
	gain.gain.exponentialRampToValueAtTime(peak, at + 0.012);
	gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
	osc.connect(gain).connect(context.destination);
	osc.start(at);
	osc.stop(at + length + 0.02);
}

type Sfx = 'start' | 'pass' | 'fail' | 'timeout' | 'hint' | 'streak' | 'tick' | 'heartbeat';

function sfx(name: Sfx): void {
	if (!hud?.sfx) return;
	const context = deps?.audio();
	// Without a running context (no click in the page yet) there is no sound; the list says so for the test.
	if (!context || context.state !== 'running') return void played.push(`${name}:silent`);
	played.push(name);
	const t = context.currentTime + 0.02;
	switch (name) {
		case 'start':
			tone(context, t, 660, 0.09, 'triangle', 0.05);
			tone(context, t + 0.09, 990, 0.12, 'triangle', 0.05);
			break;
		case 'pass':
			[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
				tone(context, t + i * 0.085, f, 0.22, 'triangle', 0.07);
				tone(context, t + i * 0.085, f * 2, 0.12, 'square', 0.012);
			});
			break;
		case 'streak':
			[523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => {
				tone(context, t + i * 0.06, f, 0.2, 'triangle', 0.07);
				tone(context, t + i * 0.06, f * 1.5, 0.1, 'square', 0.012);
			});
			break;
		case 'fail':
			tone(context, t, 110, 0.28, 'sawtooth', 0.045, 82);
			tone(context, t, 116, 0.28, 'sawtooth', 0.03, 86);
			break;
		case 'timeout':
			tone(context, t, 220, 0.18, 'square', 0.03, 196);
			tone(context, t + 0.2, 165, 0.4, 'sawtooth', 0.04, 98);
			break;
		case 'hint':
			tone(context, t, 520, 0.14, 'sine', 0.05);
			break;
		case 'tick':
			tone(context, t, 1200, 0.03, 'sine', 0.035);
			break;
		case 'heartbeat':
			tone(context, t, 62, 0.1, 'sine', 0.16, 48);
			tone(context, t + 0.16, 58, 0.12, 'sine', 0.12, 44);
			break;
	}
}

// ---- The page ----

const STYLE = `
#tut-wash { position: fixed; inset: 0; z-index: 2; pointer-events: none; opacity: 0; transition: opacity .25s; }
#tut-wash.fail { opacity: 1; background: rgba(241, 76, 76, .13); box-shadow: inset 0 0 0 2px rgba(241, 76, 76, .55), inset 0 0 80px rgba(241, 76, 76, .25); }
#tut-wash.pass { background: rgba(63, 185, 80, .2); box-shadow: inset 0 0 0 2px rgba(63, 185, 80, .7); animation: tut-flash 1.1s ease-out forwards; }
@keyframes tut-flash { 0% { opacity: 1; } 100% { opacity: 0; } }
.strdltn-tut-line { background: rgba(241, 76, 76, .18); box-shadow: inset 3px 0 0 #f14c4c; }
#tut-hud { position: fixed; z-index: 3; top: 10px; right: 14px; width: 308px; max-height: calc(100vh - 20px); display: flex; flex-direction: column;
	border-radius: 6px; border: 1px solid var(--vscode-panel-border, rgba(128,128,128,.35)); border-top: 3px solid var(--tut-accent, #3794ff);
	background: var(--vscode-editorWidget-background, #252526); color: var(--vscode-editorWidget-foreground, var(--vscode-foreground, #ccc));
	box-shadow: 0 6px 22px rgba(0,0,0,.4); font: 12px/1.4 var(--vscode-font-family, system-ui, sans-serif); user-select: none; }
#tut-hud.fail { --tut-accent: #f14c4c; }
#tut-hud.pass { --tut-accent: #3fb950; }
#tut-hud .tut-head { display: flex; align-items: center; gap: 6px; padding: 5px 8px; cursor: grab; border-bottom: 1px solid var(--vscode-panel-border, rgba(128,128,128,.3));
	background: color-mix(in srgb, var(--vscode-foreground, #fff) 4%, transparent); }
#tut-hud .tut-head:active { cursor: grabbing; }
#tut-hud .tut-tag { font-size: 10px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--tut-accent, #3794ff); }
#tut-hud .tut-title { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#tut-hud .tut-stars { font-family: var(--vscode-editor-font-family, monospace); color: #e5a00d; letter-spacing: 1px; }
#tut-hud .tut-fold { border: 0; background: none; color: inherit; cursor: pointer; width: 18px; height: 18px; padding: 0; opacity: .75; font-size: 11px; }
#tut-hud .tut-fold:hover { opacity: 1; }
#tut-hud .tut-body { padding: 8px 10px 9px; overflow: auto; display: flex; flex-direction: column; gap: 7px; user-select: text; }
#tut-hud.collapsed .tut-body { display: none; }
#tut-hud .tut-meta { display: flex; justify-content: space-between; font-size: 11px; opacity: .8; }
#tut-hud .tut-steps { display: flex; gap: 3px; }
#tut-hud .tut-steps i { flex: 1; height: 3px; border-radius: 2px; background: rgba(128,128,128,.3); }
#tut-hud .tut-steps i.done { background: #3fb950; }
#tut-hud .tut-steps i.here { background: var(--tut-accent, #3794ff); }
#tut-hud .tut-brief { margin: 0; }
#tut-hud ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 2px; font-size: 11.5px; }
#tut-hud li { display: flex; align-items: center; gap: 6px; }
#tut-hud li::before { content: ''; flex: none; width: 8px; height: 8px; border-radius: 50%; border: 1px solid rgba(128,128,128,.6); }
#tut-hud li.ok::before { background: #3fb950; border-color: #3fb950; }
#tut-hud li.bad::before { background: #f14c4c; border-color: #f14c4c; }
#tut-hud .tut-msg { padding: 5px 7px; border-radius: 4px; font-size: 11.5px; }
#tut-hud .tut-msg.fail { background: rgba(241, 76, 76, .16); border: 1px solid rgba(241, 76, 76, .45); }
#tut-hud .tut-msg.pass { background: rgba(63, 185, 80, .14); border: 1px solid rgba(63, 185, 80, .45); }
#tut-hud .tut-hint { padding: 4px 7px; border-left: 2px solid #e5a00d; background: rgba(229, 160, 13, .08); font-size: 11.5px; }
#tut-hud .tut-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; text-align: center; }
#tut-hud .tut-stat { padding: 3px 0; border-radius: 3px; background: rgba(0,0,0,.18); box-shadow: inset 0 1px 2px rgba(0,0,0,.4); }
#tut-hud .tut-stat b { display: block; font: 600 13px var(--vscode-editor-font-family, monospace); font-variant-numeric: tabular-nums; }
#tut-hud .tut-stat span { font-size: 9.5px; text-transform: uppercase; letter-spacing: .05em; opacity: .7; }
#tut-hud .tut-hc { display: flex; align-items: center; gap: 6px; font-size: 11px; }
#tut-hud .tut-bar { flex: 1; height: 6px; border-radius: 3px; overflow: hidden; background: rgba(0,0,0,.25); }
#tut-hud .tut-bar i { display: block; height: 100%; width: 100%; background: #e5a00d; transition: width .2s linear; }
#tut-hud .tut-bar.low i { background: #f14c4c; }
#tut-hud .tut-time { width: 34px; text-align: right; font-family: var(--vscode-editor-font-family, monospace); font-variant-numeric: tabular-nums; }
#tut-hud .tut-actions { display: flex; gap: 5px; }
#tut-hud button.tool { height: 22px; padding: 0 8px; border-radius: 3px; border: 1px solid transparent; cursor: pointer; font: 11px var(--vscode-font-family, sans-serif);
	background: var(--vscode-button-secondaryBackground, #3a3d41); color: var(--vscode-button-secondaryForeground, #fff); }
#tut-hud button.tool:hover { background: var(--vscode-button-secondaryHoverBackground, #45494e); }
#tut-hud button.tool.accent { background: var(--vscode-button-background, #0e639c); color: var(--vscode-button-foreground, #fff); font-weight: 600; }
#tut-hud button.tool.accent:hover { background: var(--vscode-button-hoverBackground, #1177bb); }
#tut-hud button.tool.on { background: #e5a00d; color: #111; }
#tut-hud button.tool:disabled { opacity: .45; cursor: default; }
#tut-hud .tut-grow { flex: 1; }
#tut-hud .tut-foot { display: flex; justify-content: space-between; align-items: center; font-size: 10.5px; opacity: .75; }
#tut-hud .tut-foot button { border: 0; background: none; color: inherit; cursor: pointer; padding: 0; font: inherit; text-decoration: underline dotted; }
`;

/** The host keeps where the HUD was left: a webview's own storage does not outlive its tab. */
function savePlace(): void {
	if (!root) return;
	const box = root.getBoundingClientRect();
	deps?.post({ type: 'tutorialPlace', place: { ...(root.style.left ? { x: Math.round(box.left), y: Math.round(box.top) } : {}), collapsed } });
}

export function initTutorial(d: TutorialDeps): void {
	// The guided tour's bubble points at a line of the code by its offset, and stays right of the code's text.
	locateCallout(
		(offset) => d.editor()?.coordsAtPos(Math.min(offset, d.editor()?.state.doc.length ?? 0)),
		() => codeRight(d.editor()),
	);
	deps = d;
}

/** The right edge of the text of the code lines on screen; 0 while the editor is hidden (the Arrangement or Session shows). */
function codeRight(view: EditorView | undefined): number {
	if (!view || !(view.dom as HTMLElement).offsetParent) return 0;
	let right = 0;
	for (const { from, to } of view.visibleRanges) {
		for (let pos = from; pos <= to; ) {
			const line = view.state.doc.lineAt(pos);
			const end = view.coordsAtPos(line.to);
			if (end && end.bottom > 0 && end.top < innerHeight) right = Math.max(right, end.right);
			pos = line.to + 1;
		}
	}
	return right;
}

function action(name: TutorialAction): void {
	deps?.post({ type: 'tutorial', action: name });
}

/** Verify: play the code (the click is the gesture the audio needs), then the host checks it. */
export async function verifyFromPage(): Promise<void> {
	if (!hud || !deps) return;
	await deps.play().catch(() => undefined);
	action('verify');
}

function build(place: TutorialHud['place']): void {
	if (root) return;
	const style = document.head.appendChild(el('style'));
	style.textContent = STYLE;
	wash = document.body.appendChild(el('div'));
	wash.id = 'tut-wash';
	wash.addEventListener('animationend', () => wash?.classList.remove('pass'));
	root = document.body.appendChild(el('div'));
	root.id = 'tut-hud';
	collapsed = !!place.collapsed;
	if (place.x !== undefined && place.y !== undefined) {
		root.style.left = `${Math.max(0, Math.min(window.innerWidth - 80, place.x))}px`;
		root.style.top = `${Math.max(0, Math.min(window.innerHeight - 30, place.y))}px`;
		root.style.right = 'auto';
	}
	// Drag by the head. A click on its fold button is not a drag.
	root.addEventListener('pointerdown', (event) => {
		const head = (event.target as HTMLElement).closest('.tut-head');
		if (!head || (event.target as HTMLElement).closest('button') || !root) return;
		const box = root.getBoundingClientRect();
		const dx = event.clientX - box.left;
		const dy = event.clientY - box.top;
		head.setPointerCapture(event.pointerId);
		const move = (e: PointerEvent) => {
			if (!root) return;
			root.style.left = `${Math.max(0, Math.min(window.innerWidth - 60, e.clientX - dx))}px`;
			root.style.top = `${Math.max(0, Math.min(window.innerHeight - 24, e.clientY - dy))}px`;
			root.style.right = 'auto';
		};
		const up = () => {
			head.removeEventListener('pointermove', move as EventListener);
			head.removeEventListener('pointerup', up);
			savePlace();
		};
		head.addEventListener('pointermove', move as EventListener);
		head.addEventListener('pointerup', up);
	});
}

function tool(label: string, title: string, onClick: () => void, className = ''): HTMLButtonElement {
	const b = el('button', `tool ${className}`.trim(), label);
	b.type = 'button';
	b.title = title;
	b.addEventListener('click', onClick);
	return b;
}

/** The title bar of the HUD: the stage, its stars and the fold button. */
function drawHead(root: HTMLElement, h: TutorialHud): void {
	const head = root.appendChild(el('div', 'tut-head'));
	head.title = 'Drag to move';
	head.appendChild(el('span', 'tut-tag', 'Tutorial'));
	head.appendChild(el('span', 'tut-title', `${h.stage.chapter}.${h.stage.index} ${h.stage.title}`));
	if (h.stars) head.appendChild(el('span', 'tut-stars', '*'.repeat(h.stars) + '-'.repeat(3 - h.stars))).title = `${h.stars} of 3 stars`;
	const fold = head.appendChild(el('button', 'tut-fold', collapsed ? '\u25B8' : '\u25BE'));
	fold.type = 'button';
	fold.title = collapsed ? 'Show the tutorial' : 'Fold the tutorial';
	fold.addEventListener('click', () => {
		collapsed = !collapsed;
		savePlace();
		draw();
	});
}

/** Score, streak and rank, and the Hardcore switch with its countdown. */
function drawStats(body: HTMLElement, h: TutorialHud): void {
	const stats = body.appendChild(el('div', 'tut-stats'));
	const stat = (value: string, label: string, title?: string) => {
		const box = stats.appendChild(el('div', 'tut-stat'));
		box.appendChild(el('b', '', value));
		box.appendChild(el('span', '', label));
		if (title) box.title = title;
	};
	stat(String(h.score), 'Score');
	stat(`${h.streak} x${h.multiplier}`, 'Streak', `Best streak ${h.bestStreak}. The combo multiplies the next pass.`);
	stat(h.rank, 'Rank');

	const hc = body.appendChild(el('div', 'tut-hc'));
	hc.appendChild(tool('Hardcore', `Hardcore: pass before the time runs out (par ${h.hardcore.parSeconds} s) for a speed bonus`, () => action('hardcore'), h.hardcore.on ? 'on' : ''));
	const bar = hc.appendChild(el('div', 'tut-bar'));
	const fill = bar.appendChild(el('i'));
	const time = hc.appendChild(el('span', 'tut-time', ''));
	bar.hidden = time.hidden = !h.hardcore.on;
	startCountdown(bar, fill, time);
}

/** Verify, Hint, Retry, Next, and the foot with the keys and the sound effects switch. */
function drawActions(body: HTMLElement, h: TutorialHud): void {
	const actions = body.appendChild(el('div', 'tut-actions'));
	actions.appendChild(tool('Verify', 'Play the code and check it (Ctrl+Alt+V)', () => void verifyFromPage(), 'accent'));
	const hint = actions.appendChild(tool(`Hint (${h.hintsLeft})`, 'Show the next hint. Each costs 25 points at the pass', () => action('hint')));
	hint.disabled = h.passed || h.hintsLeft === 0;
	actions.appendChild(el('span', 'tut-grow'));
	actions.appendChild(tool('Retry', 'Start the stage again from its starter code', () => action('retry')));
	const next = actions.appendChild(tool('Next', h.next ? `Next: ${h.next.title}` : 'This is the last stage', () => action('next'), h.passed ? 'accent' : ''));
	next.disabled = !h.passed || !h.next;

	const foot = body.appendChild(el('div', 'tut-foot'));
	foot.appendChild(el('span', '', 'Ctrl+Alt+V verifies, Ctrl+Enter plays'));
	foot.appendChild(tool(h.sfx ? 'Sound effects on' : 'Sound effects off', 'The game sounds, not the song', () => action('sfx'), '')).className = '';
}

function draw(): void {
	if (!root || !wash) return;
	if (!hud) {
		root.hidden = true;
		wash.className = '';
		setMark(undefined);
		return;
	}
	const h = hud;
	root.hidden = false;
	const result = h.result;
	const failing = (!!result && !result.passed) || !!h.hardcore.timedOut;
	root.className = `${collapsed ? 'collapsed ' : ''}${failing ? 'fail' : h.passed ? 'pass' : ''}`;
	root.replaceChildren();

	drawHead(root, h);

	const body = root.appendChild(el('div', 'tut-body'));
	const meta = body.appendChild(el('div', 'tut-meta'));
	meta.appendChild(el('span', '', `Chapter ${h.stage.chapter}: ${h.stage.chapterTitle}`));
	meta.appendChild(el('span', '', `Stage ${h.stage.index} / ${h.stage.count}`));
	const steps = body.appendChild(el('div', 'tut-steps'));
	for (let i = 1; i <= h.stage.count; i++) steps.appendChild(el('i', i < h.stage.index || (i === h.stage.index && h.passed) ? 'done' : i === h.stage.index ? 'here' : ''));
	body.appendChild(el('p', 'tut-brief', h.stage.brief));

	const checks = body.appendChild(el('ul'));
	h.stage.checks.forEach((label, i) => {
		const r = result?.results[i];
		checks.appendChild(el('li', r ? (r.ok ? 'ok' : 'bad') : '', label));
	});

	let message: string | undefined;
	if (h.hardcore.timedOut && !h.passed) message = 'Time is up. Retry starts a fresh timed run.';
	else if (result && !result.passed) message = result.failed?.message;
	else if (h.passed) message = `Passed${result?.points !== undefined ? `: +${result.points} points` : ''}${result?.firstTry ? ', first try' : ''}${result?.noHint ? ', no hints' : ''}. Jam a little, then Next.`;
	if (message) body.appendChild(el('div', `tut-msg ${failing ? 'fail' : 'pass'}`, message));
	for (const hint of h.hints) body.appendChild(el('div', 'tut-hint', hint));

	drawStats(body, h);

	drawActions(body, h);

	// The wash: red from a failure until a pass, a green flash on a pass.
	const nextWash: TutorialView['wash'] = failing ? 'fail' : h.passed && h.seq > seenSeq && (h.event === 'pass' || h.event === 'streak') ? 'pass' : washState === 'pass' && h.passed ? 'pass' : 'none';
	if (nextWash === 'fail') wash.className = 'fail';
	else if (nextWash === 'pass' && h.seq > seenSeq) {
		wash.className = '';
		void wash.offsetWidth;
		wash.className = 'pass';
	} else if (nextWash === 'none') wash.className = '';
	washState = nextWash;
	setMark(failing ? result?.failed?.line : undefined);

	if (h.seq > seenSeq) {
		seenSeq = h.seq;
		if (h.event) sfx(h.event);
	}
	report();
}

function setMark(line: number | undefined): void {
	const view = deps?.editor();
	if (!view || line === markedLine) return;
	markedLine = line;
	view.dispatch({ effects: markLine.of(line ?? null) });
	if (line !== undefined && line < view.state.doc.lines) view.dispatch({ effects: EditorView.scrollIntoView(view.state.doc.line(line + 1).from, { y: 'nearest' }) });
}

function secondsLeft(): number | undefined {
	if (!hud?.hardcore.on || hud.hardcore.endsAt === undefined) return undefined;
	return Math.max(0, (hud.hardcore.endsAt - (Date.now() + clockSkew)) / 1000);
}

function startCountdown(bar: HTMLElement, fill: HTMLElement, time: HTMLElement): void {
	clearInterval(countdown);
	const update = () => {
		const left = secondsLeft();
		if (left === undefined || !hud) {
			fill.style.width = hud?.hardcore.timedOut ? '0%' : '100%';
			time.textContent = hud?.hardcore.timedOut ? '0 s' : hud?.hardcore.on ? `${hud.hardcore.parSeconds} s` : '';
			return;
		}
		fill.style.width = `${(100 * left) / Math.max(1, hud.hardcore.parSeconds)}%`;
		time.textContent = `${Math.ceil(left)} s`;
		bar.classList.toggle('low', left <= 5);
		// A tick each second of the last five, and a heartbeat under it in the last three.
		const whole = Math.ceil(left);
		if (left > 0 && whole <= 5 && whole !== lastTick) {
			lastTick = whole;
			sfx(whole <= 3 ? 'heartbeat' : 'tick');
		}
	};
	update();
	if (secondsLeft() !== undefined) countdown = setInterval(update, 100);
}

function report(): void {
	if (!hud) return;
	const view: TutorialView = { seq: hud.seq, wash: washState, collapsed, sfx: played.slice(-20) };
	const message = root?.querySelector('.tut-msg')?.textContent ?? undefined;
	if (message) view.message = message;
	if (markedLine !== undefined) view.line = markedLine;
	const left = secondsLeft();
	if (left !== undefined) view.secondsLeft = Math.round(left * 10) / 10;
	deps?.post({ type: 'tutorialView', view });
}

/** The host's HUD for this file, or null for a file that is not a stage. */
export function setTutorialHud(next: TutorialHud | null): void {
	hud = next;
	if (next) {
		clockSkew = next.now - Date.now();
		build(next.place);
		// A new attempt (Start, Retry): the red wash goes until the next failure.
		if (next.event === 'start' && next.seq > seenSeq) washState = 'none';
		if (lastTick >= 0 && secondsLeft() !== undefined && secondsLeft()! > 5) lastTick = -1;
	}
	if (!next && !root) return;
	draw();
}
