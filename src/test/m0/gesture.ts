// Real mouse and key input on an element of a webview, sent by the runner (scripts/test-vscode.mjs, "real mouse
// gestures"). The format of the actions and of `read` is described there.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import type { Ctx } from './context';
import { until } from './wait';

type Mods = { ctrl?: boolean; shift?: boolean; alt?: boolean };
export type GestureAction =
	| ({ click: true; dx?: number; dy?: number } & Mods)
	| { dblclick: true; dx?: number; dy?: number }
	| { rightclick: true }
	| ({ drag: number; dx?: number; hold?: number; fromX?: number } & Mods)
	| ({ wheel: number; dx?: number } & Mods)
	| { hover: true }
	| ({ key: string } & Mods)
	| { type: string }
	| { drop: { name: string; base64: string }[] }
	| { wait: number };

export interface ReadElement {
	rect: { x: number; y: number; w: number; h: number };
	classes: string[];
	text: string;
	styles: Record<string, string>;
	/** A canvas only: whether anything is drawn on it. */
	painted?: boolean;
}

export interface Gestured {
	error?: string;
	x?: number;
	y?: number;
	after?: string | null;
	/** The DevTools target of the webview it found: a read again goes to the same page. */
	target?: string;
	read?: { count: number; elements: ReadElement[] };
}

type Read = { selector?: string; all?: boolean; styles?: string[] };

let made = 0;

/** One request to the runner, and its answer. */
async function ask(t: Ctx, selector: string, actions: GestureAction[], nth: number, read: Read | undefined, target?: string): Promise<Gestured> {
	if (!t.shots) return { error: 'no runner' };
	const name = `gesture-${++made}`;
	writeFileSync(join(t.shots, `${name}.gesture`), JSON.stringify({ selector, nth, actions, read, target }));
	const out = join(t.shots, `${name}.gestured`);
	if (!(await until(() => existsSync(out), 20000))) return { error: 'the runner did not answer' };
	return JSON.parse(readFileSync(out, 'utf8')) as Gestured;
}

/**
 * Sends `actions` to element `nth` of `selector` in the first webview that shows one, then reads `read` (the same
 * element by default). With `until`, reads again until what was read passes it or `ms` pass: a page that redraws
 * after the host wrote the edit. Resolves to what the runner answered last, or an error when there is no runner or no
 * answer.
 */
export async function gesture(
	t: Ctx,
	selector: string,
	actions: GestureAction[],
	options: { nth?: number; read?: Read; until?: (read: Gestured) => boolean; ms?: number; target?: string } = {},
): Promise<Gestured> {
	const nth = options.nth ?? 0;
	// `target`: the page of an earlier answer, when another page may show the same selector (a menu left open there).
	let answer = await ask(t, selector, actions, nth, options.read, options.target);
	const test = options.until;
	if (!test || answer.error || test(answer)) return answer;
	// The same page again, also when the element clicked is gone (a menu that closed).
	const target = answer.target;
	await until(async () => test((answer = await ask(t, selector, [], nth, options.read, target))) || !!answer.error, options.ms ?? 5000);
	return answer;
}

/** Only reads: the elements of `selector` (all of them), with the computed styles asked for. */
export async function look(t: Ctx, selector: string, styles: string[] = []): Promise<Gestured> {
	return gesture(t, selector, [], { read: { all: true, styles } });
}

/** Reads `selector` (all of them) until what was read passes `test` or `ms` pass, and resolves to the last read. */
export async function lookUntil(t: Ctx, selector: string, test: (read: Gestured) => boolean, ms = 5000, styles: string[] = []): Promise<Gestured> {
	let seen = await look(t, selector, styles);
	await until(async () => test(seen) || test((seen = await look(t, selector, styles))), ms);
	return seen;
}

/**
 * The panel maximized, whatever an earlier step left: VS Code keeps a panel maximized when it is closed and opened
 * again, so a toggle alone may restore it instead. `selector` is an element of the page in the panel; its page's height
 * says which way the toggle went.
 */
export async function maximizePanel(t: Ctx, selector: string): Promise<void> {
	const pageHeight = async () => (await gesture(t, selector, [], { read: { selector: 'body' } })).read?.elements[0]?.rect.h ?? 0;
	const before = await pageHeight();
	if (!before) return;
	await vscode.commands.executeCommand('workbench.action.toggleMaximizedPanel');
	const after = await t.steady(pageHeight, 3000, 300);
	if ((after ?? 0) < before) await vscode.commands.executeCommand('workbench.action.toggleMaximizedPanel');
}

/**
 * A test for the `until` of `gesture`: what is read passes `test` and is the same as the read before it, so a
 * transition (a fold that animates its width) is over. Given a read instead, it must differ from that one.
 */
export function settled(test: Gestured | ((read: Gestured) => boolean)): (read: Gestured) => boolean {
	const key = (g: Gestured) => JSON.stringify(g.read);
	const passes = typeof test === 'function' ? test : (read: Gestured) => key(read) !== key(test);
	let last = '';
	return (read) => {
		const now = key(read);
		const still = now === last;
		last = now;
		return still && passes(read);
	};
}
