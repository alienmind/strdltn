// The icons of the page, for the names package.json and the extension use (`$(add)`): 16 by 16 and stroked, as the
// Browser's (src/browser/icons.ts), or a picture of the extension.
import { ICONS } from '../browser/icons';

const svg = (body: string) => `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const OWN: Record<string, string> = {
	home: svg('<path d="M2 7.5l6-5 6 5M3.5 6.5v7h3.5v-4h2v4h3.5v-7"/>'),
	refresh: svg('<path d="M13 8a5 5 0 1 1-1.6-3.7M13 2v3h-3"/>'),
	gear: svg('<circle cx="8" cy="8" r="2"/><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6L5 5M11 11l1.4 1.4M12.4 3.6L11 5M5 11l-1.4 1.4"/>'),
	window: svg('<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M2 5.8h12"/>'),
	'layout-panel': svg('<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M2 9.5h12"/>'),
	layout: svg('<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M6 3v10M6 8.500h8"/>'),
	maximize: svg('<path d="M9.5 2.500h4v4M6.5 13.500h-4v-4M13.5 2.500l-4.500 4.500M2.5 13.500L7 9"/>'),
	restore: svg('<path d="M13 7H9V3M3 9h4v4M9 7l4.500-4.500M7 9l-4.500 4.500"/>'),
	'expand-all': svg('<path d="M4.5 6L8 2.5 11.5 6M4.5 10L8 13.5 11.5 10"/>'),
	'collapse-all': svg('<path d="M4.5 2.5L8 6l3.5-3.5M4.5 13.5L8 10l3.5 3.5"/>'),
	eye: svg('<path d="M1.5 8S4 3.8 8 3.8 14.5 8 14.5 8 12 12.2 8 12.2 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="1.9"/>'),
	'eye-closed': svg('<path d="M1.5 7S4 10.8 8 10.8 14.5 7 14.5 7M3.6 9.4L2.4 11M8 10.8v2M12.4 9.4l1.2 1.6"/>'),
	pulse: svg('<path d="M1.5 8.5H4l1.8-5 3 9.5 2-4.5h3.7"/>'),
	'symbol-color': svg('<path d="M8 2a6 6 0 1 0 0 12c1.2 0 1.4-.9 1-1.7-.5-1 .2-1.8 1.2-1.8H12a2 2 0 0 0 2-2C14 4.5 11.3 2 8 2z"/><circle cx="5" cy="7" r=".7" fill="currentColor"/><circle cx="8" cy="4.8" r=".7" fill="currentColor"/><circle cx="11" cy="7" r=".7" fill="currentColor"/>'),
	'debug-pause': svg('<path d="M5.5 3.500v9M10.5 3.500v9" stroke-width="1.8"/>'),
	'debug-stop': svg('<rect x="4" y="4" width="8" height="8" rx=".6" fill="currentColor"/>'),
	sparkle: svg('<path d="M7 2.500l1.3 3.700L12 7.5 8.3 8.8 7 12.5 5.7 8.8 2 7.500l3.7-1.300zM12.5 11v3M11 12.500h3"/>'),
	'list-tree': svg('<path d="M2.5 3.500h6M6 8h7.500M6 12.500h7.500M3.5 3.500v9H6M3.5 8H6"/>'),
	export: svg('<path d="M8 10V2.500M5 5.200l3-2.7 3 2.700M2.5 9.500v4h11v-4"/>'),
	check: svg('<path d="M3 8.5l3.300 3.300L13 4.800" stroke-width="1.6"/>'),
	files: svg('<path d="M5.5 1.500h4.500l3 3v7H5.500z"/><path d="M10 1.500v3h3M5.5 4.500H3v10h7.500v-3"/>'),
	branch: svg('<circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="5.5" r="1.5"/><path d="M4.5 5v6M11.5 7c0 3-7 1.500-7 4"/>'),
	share: svg('<circle cx="4" cy="8" r="1.8"/><circle cx="12" cy="3.8" r="1.8"/><circle cx="12" cy="12.2" r="1.8"/><path d="M5.6 7.200l4.8-2.500M5.6 8.800l4.8 2.5"/>'),
	'sign-out': svg('<path d="M9.5 2.500h-7v11h7M6.5 8h8M12 5.500L14.5 8 12 10.5"/>'),
	loading: svg('<path d="M8 2a6 6 0 1 1-6 6"/>'),
	globe: svg('<circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2c2.2 2 2.2 10 0 12M8 2c-2.2 2-2.2 10 0 12"/>'),
	trash: svg('<path d="M2.5 4.500h11M6 4.500V2.500h4v2M4 4.500l.7 9h6.600l.7-9"/>'),
	rename: svg('<path d="M3 13l.7-2.800L11 3l2 2-7.2 7.300z"/>'),
	upload: svg('<path d="M8 11V3M4.8 6.200L8 3l3.2 3.200M2.5 10.500v3h11v-3"/>'),
	'new-folder': svg('<path d="M1.5 4v8.500h13v-7H7.500L6 4z"/><path d="M11 7.500v3.500M9.2 9.200h3.6"/>'),
	'new-file': svg('<path d="M4 1.500h5l3 3v10H4z"/><path d="M8 7v5M5.5 9.500h5"/>'),
	picture: svg('<rect x="2" y="3" width="12" height="10" rx="1"/><circle cx="5.5" cy="6.3" r="1.1"/><path d="M2.5 12l3.5-3.5 2 2 3-3.5 3 3.5"/>'),
	text: svg('<path d="M4 1.500h5l3 3v10H4zM6 7.500h4M6 9.500h4M6 11.500h3"/>'),
	'list-filter': svg('<path d="M2 4h12M4.500 8h7M6.500 12h3"/>'),
	knobs: svg('<circle cx="5" cy="5" r="3"/><path d="M5 5L6.8 3.200M11.5 8.500a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM11.5 11.500L9.7 9.700M2.5 12h4M9.5 4.500h4"/>'),
	faders: svg('<path d="M4 2v5M4 10.500V14M8 2v2M8 7.500V14M12 2v7M12 12.500V14M2.500 8.700h3M6.500 5.700h3M10.500 10.700h3"/>'),
	more: svg('<circle cx="3.5" cy="8" r=".8" fill="currentColor"/><circle cx="8" cy="8" r=".8" fill="currentColor"/><circle cx="12.5" cy="8" r=".8" fill="currentColor"/>'),
};
const SAME: Record<string, string> = { 'arrow-left': 'back', 'arrow-right': 'forward', 'layout-grid': 'gallery', 'open-preview': 'screen', 'arrow-swap': 'swap', book: 'text' };

/** `value`: a name, `$(name)`, or the address of a picture. */
export function iconHtml(value: string): string {
	if (value.includes('/')) return `<img src="${value}" width="16" height="16" alt="">`;
	const name = value.replace(/^\$\(|~spin|\)$/g, '');
	return OWN[name] ?? ICONS[SAME[name] ?? name] ?? '';
}

/** A text of the status bar: its `$(name)` signs become icons. */
export function withIcons(node: HTMLElement, text: string): void {
	node.replaceChildren(
		...text.split(/(\$\([\w~-]+\))/).filter(Boolean).map((part) => {
			if (!part.startsWith('$(')) return document.createTextNode(part);
			const sign = document.createElement('span');
			sign.className = part.includes('~spin') ? 'spin' : 'sign';
			sign.innerHTML = iconHtml(part);
			return sign;
		}),
	);
}
