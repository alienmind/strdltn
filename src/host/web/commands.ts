// The commands of the tool: the page runs them from its buttons, keys and command list.
import type { Actions } from '../model/model';
import { disposable } from '../model/signal';

const commands = new Map<string, (...args: never[]) => unknown>();

export async function runCommand(name: string, ...args: unknown[]): Promise<unknown> {
	const command = commands.get(name);
	if (!command) throw new Error(`the web editor has no command ${name}`);
	return (command as (...args: unknown[]) => unknown)(...args);
}

export const actions: Actions = {
	register: (name, run) => {
		commands.set(name, run);
		return disposable(() => commands.delete(name));
	},
	run: async <T>(name: string, ...args: unknown[]) => (await runCommand(name, ...args)) as T,
	names: async () => [...commands.keys()],
};
