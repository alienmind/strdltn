// The icons of the page's bars, a phone's and the rail, drawn larger than the page's own (icons.ts) and in two tones: a quiet
// shape, and the part of it that lights up in the color of what it opens (neonKey.css).
const icon = (quiet: string, lit: string) =>
	`<svg viewBox="0 0 24 24" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g class="quiet">${quiet}</g><g class="lit">${lit}</g></svg>`;
const pad = (x: number, y: number) => `<rect class="solid" x="${x}" y="${y}" width="5.4" height="5.4" rx="1.4"/>`;
const bar = (x: number, y: number, width: number) => `<rect class="solid" x="${x}" y="${y}" width="${width}" height="4" rx="1.4"/>`;

export const NEON_ICONS = {
	/** The logo is a picture: its shape is cut out of the color. The address is here, as a build reads one in a style sheet as a file to bundle. */
	browser: '<span class="logo" style="--logo: url(media/strdltn.svg)"></span>',
	session: icon(pad(9.3, 2.8) + pad(2.8, 9.3) + pad(15.8, 9.3) + pad(2.8, 15.8) + pad(9.3, 15.8), pad(2.8, 2.8) + pad(15.8, 2.8) + pad(9.3, 9.3) + pad(15.8, 15.8)),
	arrangement: icon(bar(2.5, 4, 7) + bar(15, 10, 6.5) + bar(2.5, 16, 5), bar(11, 4, 10.5) + bar(5.5, 10, 8) + bar(9, 16, 12.5)),
	code: icon('<path d="M8 6l-5.5 6L8 18M16 6l5.5 6L16 18"/>', '<path d="M13.6 4.5l-3.2 15"/>'),
	devices: icon('<circle cx="12" cy="12.5" r="5.2"/>', '<path d="M5.6 18.9a9 9 0 1 1 12.8 0M12 12.5l3-3.4"/>'),
	mixer: icon('<path d="M5 3v18M12 3v18M19 3v18"/>', '<path d="M2.8 15h4.4M9.8 7.5h4.4M16.8 12h4.4" stroke-width="3.6"/>'),
	waves: icon('<path d="M3 10v4M6.6 7v10M17.4 8v8M21 10.5v3"/>', '<path d="M10.200 3.500v17M13.800 6v12"/>'),
	full: icon('<rect x="2.8" y="4" width="18.4" height="16" rx="2.2"/>', '<path d="M13.500 7.500h4v4M10.500 16.500h-4v-4"/>'),
	files: icon('<path d="M4.5 7.5v12a1.5 1.5 0 0 0 1.5 1.5h9"/>', '<path d="M8.5 3h6.500l4.5 4.500v9.500h-11zM15 3v4.500h4.5"/>'),
	panel: icon('<rect x="2.8" y="4" width="18.4" height="16" rx="2.2"/>', '<rect class="solid" x="5.4" y="13" width="13.2" height="4.5" rx="1.2"/>'),
	layout: icon('<rect x="2.8" y="4" width="18.4" height="16" rx="2.2"/>', '<path d="M9.2 4.500v15M9.7 12.500h11"/>'),
	push: icon('<rect x="2.8" y="2.8" width="18.4" height="18.4" rx="2.2"/>', '<path d="M6 6.5h12"/><path d="M7 11.500h.01M12 11.500h.01M17 11.500h.01M7 16.800h.01M12 16.800h.01M17 16.800h.01" stroke-width="3.2"/>'),
	share: icon('<path d="M8.3 10.700l7.2-3.800M8.3 13.300l7.2 3.8"/>', '<circle cx="5.9" cy="12" r="2.7"/><circle cx="18" cy="5.7" r="2.7"/><circle cx="18" cy="18.3" r="2.7"/>'),
	manual: icon('<path d="M12 6.500C9.5 4.7 6.5 4.3 3 4.500v13.500c3.5-.2 6.5.2 9 2 2.5-1.8 5.5-2.2 9-2V4.500c-3.5-.2-6.5.2-9 2z"/>', '<path d="M12 6.500v13"/>'),
	settings: icon('<path d="M12 2.800v2.700M12 18.500v2.700M2.8 12h2.700M18.5 12h2.700M5.5 5.500l1.9 1.900M16.6 16.600l1.9 1.900M18.5 5.500l-1.9 1.900M7.4 16.600l-1.9 1.9"/>', '<circle cx="12" cy="12" r="3.6"/>'),
	'sign-out': icon('<path d="M13.5 4H4.500v16h9"/>', '<path d="M9.5 12h11.500M17 8l4 4-4 4"/>'),
} as const;
