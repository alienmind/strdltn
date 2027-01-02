// What the head of a Rack has for the functions of the song: the button that makes one of a part's devices, and on the Rack
// of a function who an edit changes and the button that closes it.
import type { FromDevices } from '../shared/devices.ts';
import { el } from '../ui/dom.ts';

/** Two devices that come together in one. Our own drawing. */
const SHARE_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="1.5" y="1.5" width="5" height="5" rx="1"/><rect x="1.5" y="9.5" width="5" height="5" rx="1"/><rect x="10" y="5.5" width="5" height="5" rx="1"/><path d="M6.5 4h1.2v8H6.5M7.7 8H10"/></svg>';

export function shareButton(post: (message: FromDevices) => void): HTMLElement {
	const button = el('button', 'head-btn rack-share');
	button.innerHTML = SHARE_ICON;
	button.title = 'Make a shared device: some devices of this part become one that every part can use';
	button.setAttribute('aria-label', 'Make a shared device');
	button.addEventListener('click', () => post({ type: 'rackShareForm' }));
	return button;
}

export function changes(users: readonly string[]): string {
	return users.length ? `an edit here changes ${users.join(', ')}` : 'no part uses it yet';
}

export function closeBodyButton(name: string, post: (message: FromDevices) => void): HTMLElement {
	const button = el('button', 'head-btn body-close', '\u00d7');
	button.title = 'Close: the function stays in the song';
	button.addEventListener('click', () => post({ type: 'rackBody', name, on: false }));
	return button;
}
