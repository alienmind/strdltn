// The keys that act on the whole song wherever the hand is in the Arrangement or the Session, with Live's own
// combinations. Pure, so the table is tested without a page; src/arrangement/songKeys.ts listens.
import type { Quantize } from './quantize.ts';

/** What a view of the song can open beside itself. */
export type OpenedView = 'browser' | 'faders' | 'devices';

export type SongKey =
	/** Space: from the cursor, or stop. Shift+Space: on from where it stopped. */
	| { do: 'play'; on?: boolean }
	/** The next of the code, the Arrangement and the Session; the clip's window. */
	| { do: 'view' }
	| { do: 'clip' }
	| { do: 'open'; view: OpenedView }
	/** Back to Arrangement. */
	| { do: 'release' }
	| { do: 'quantize'; value: Quantize }
	/** Mute or solo of a part: `part` counts from 0, without it the one the cursor is on. */
	| { do: 'toggle'; button: 'mute' | 'solo'; part?: number };

/** Live's Ctrl+6 to Ctrl+0. */
const QUANTIZE: Record<string, Quantize> = { 6: '1/16', 7: '1/8', 8: '1/4', 9: '1bar', 0: 'none' };
const VIEWS: Record<string, OpenedView> = { b: 'browser', 5: 'browser', m: 'faders', 4: 'devices' };

export type KeyPress = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

/** What a key asks of the whole song, or undefined. */
export function songKeyOf({ key, ctrlKey, metaKey, altKey, shiftKey }: KeyPress): SongKey | undefined {
	const ctrl = ctrlKey || metaKey;
	const name = key.toLowerCase();
	if (ctrl && altKey) {
		const view = shiftKey ? undefined : VIEWS[name];
		if (view) return { do: 'open', view };
		return name === '3' && !shiftKey ? { do: 'clip' } : undefined;
	}
	if (altKey) return undefined;
	if (ctrl) {
		if (key === ' ' && !shiftKey) return { do: 'play' };
		const value = shiftKey ? undefined : QUANTIZE[name];
		return value && { do: 'quantize', value };
	}
	if (key === ' ') return { do: 'play', ...(shiftKey ? { on: true } : {}) };
	if (key === 'Tab') return { do: shiftKey ? 'clip' : 'view' };
	if (key === 'F12') return { do: 'clip' };
	if (key === 'F10') return { do: 'release' };
	const part = /^F([1-8])$/.exec(key)?.[1];
	if (part && !shiftKey) return { do: 'toggle', button: 'mute', part: Number(part) - 1 };
	if (name === 's') return { do: 'toggle', button: 'solo' };
	return undefined;
}
