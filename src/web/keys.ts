// The keys of package.json (`ctrl+alt+a`), matched to a key press.
export interface Pressed {
	key: string;
	code: string;
	ctrlKey: boolean;
	altKey: boolean;
	shiftKey: boolean;
	metaKey: boolean;
}

const NAMES: Record<string, string> = { enter: 'Enter', tab: 'Tab', left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', escape: 'Escape', space: ' ' };

export function matches(binding: string, event: Pressed): boolean {
	const parts = binding.toLowerCase().split('+');
	const key = parts.pop() ?? '';
	const held = (name: string) => parts.includes(name);
	if (held('ctrl') !== event.ctrlKey || held('alt') !== event.altKey || held('shift') !== event.shiftKey || (held('cmd') || held('meta')) !== event.metaKey) return false;
	const named = NAMES[key];
	if (named) return event.key === named;
	// With Alt held some layouts give another sign, so the letter's own key counts too.
	return event.key.toLowerCase() === key || event.code === `Key${key.toUpperCase()}`;
}

/** Ctrl+Z, and Ctrl+Y or Ctrl+Shift+Z. */
export function undoKey({ key, ctrlKey, metaKey, altKey, shiftKey }: Pressed): 'undo' | 'redo' | undefined {
	if (altKey || !(ctrlKey || metaKey)) return undefined;
	const letter = key.toLowerCase();
	if (letter === 'z') return shiftKey ? 'redo' : 'undo';
	return letter === 'y' && !shiftKey ? 'redo' : undefined;
}

/** The key as it is written in a menu. */
export const written = (binding: string): string =>
	binding
		.split('+')
		.map((part) => ({ cmd: '⌘', left: '←', right: '→' })[part] ?? part[0]!.toUpperCase() + part.slice(1))
		.join('+');
