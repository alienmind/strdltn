// Real mouse and key input on an element of a webview, sent by the runner (scripts/test-vscode.mjs, "real mouse
// gestures"). The format of the actions and of `read` is described there.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Ctx, sleep } from './context';

type Mods = { ctrl?: boolean; shift?: boolean; alt?: boolean };
export type GestureAction =
	| ({ click: true; dx?: number; dy?: number } & Mods)
	| { dblclick: true; dx?: number; dy?: number }
	| { rightclick: true }
	| ({ drag: number; dx?: number } & Mods)
	| ({ wheel: number; dx?: number } & Mods)
	| { hover: true }
	| ({ key: string } & Mods)
	| { wait: number };

export interface ReadElement {
	rect: { x: number; y: number; w: number; h: number };
	classes: string[];
	text: string;
	styles: Record<string, string>;
}

export interface Gestured {
	error?: string;
	x?: number;
	y?: number;
	after?: string | null;
	read?: { count: number; elements: ReadElement[] };
}

let made = 0;

/**
 * Sends `actions` to element `nth` of `selector` in the first webview that shows one, then reads `read` (the same
 * element by default). Resolves to what the runner answered, or an error when there is no runner or no answer.
 */
export async function gesture(t: Ctx, selector: string, actions: GestureAction[], options: { nth?: number; read?: { selector?: string; all?: boolean; styles?: string[] } } = {}): Promise<Gestured> {
	if (!t.shots) return { error: 'no runner' };
	const name = `gesture-${++made}`;
	writeFileSync(join(t.shots, `${name}.gesture`), JSON.stringify({ selector, nth: options.nth ?? 0, actions, read: options.read }));
	const out = join(t.shots, `${name}.gestured`);
	if (!(await t.until(() => existsSync(out), 20000))) return { error: 'the runner did not answer' };
	await sleep(400);
	return JSON.parse(readFileSync(out, 'utf8')) as Gestured;
}

/** Only reads: the elements of `selector` (all of them), with the computed styles asked for. */
export async function look(t: Ctx, selector: string, styles: string[] = []): Promise<Gestured> {
	return gesture(t, selector, [], { read: { all: true, styles } });
}
