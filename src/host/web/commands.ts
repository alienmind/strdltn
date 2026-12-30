// The commands: the extension's own, and the ones of VS Code it calls.
import { Disposable } from './basics';
import { post } from './shell';

type Command = (...args: unknown[]) => unknown;
const commands = new Map<string, Command>();
/** Commands of VS Code that have nothing to do here. */
const IDLE = /^(workbench\.action\.(keepEditor|moveEditorToNewWindow|focusPanel)|workbench\.view\.extension\.strdltn|notebook\.|simpleBrowser\.|editor\.)/;

export function registerCommand(name: string, run: Command, self?: unknown): Disposable {
	commands.set(name, self ? run.bind(self) : run);
	return new Disposable(() => commands.delete(name));
}

export async function executeCommand(name: string, ...args: unknown[]): Promise<unknown> {
	const command = commands.get(name);
	if (command) return command(...args);
	if (name.endsWith('.focus')) return post({ type: 'reveal', view: name.slice(0, -'.focus'.length), focus: true });
	if (IDLE.test(name)) return undefined;
	throw new Error(`the web editor has no command ${name}`);
}

/** For a command whose answer nobody waits for. */
export function runCommand(name: string, ...args: unknown[]): void {
	executeCommand(name, ...args).catch((error: unknown) => console.error(name, error));
}

export const commandNames = (): string[] => [...commands.keys()];
