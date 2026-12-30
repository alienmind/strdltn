/**
 * The arguments of a command with `change` applied to each, and to each value of a plain object. An object where nothing
 * changes stays the same object.
 */
export function eachArg(args: unknown[], change: (value: unknown) => unknown): unknown[] {
	return args.map((arg) => {
		if (typeof arg !== 'object' || arg === null || Object.getPrototypeOf(arg) !== Object.prototype) return change(arg);
		const entries = Object.entries(arg);
		const changed = entries.map(([name, value]) => [name, change(value)] as const);
		return changed.some(([, value], i) => value !== entries[i]?.[1]) ? Object.fromEntries(changed) : arg;
	});
}
