// The icons of a phone's bar, drawn larger than the page's own (icons.ts) and in two tones: a quiet shape, and the part of
// it that lights up in the color of the view (phone.css).
const icon = (quiet: string, lit: string) =>
	`<svg viewBox="0 0 24 24" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g class="quiet">${quiet}</g><g class="lit">${lit}</g></svg>`;
const pad = (x: number, y: number) => `<rect class="solid" x="${x}" y="${y}" width="5.4" height="5.4" rx="1.4"/>`;
const bar = (x: number, y: number, width: number) => `<rect class="solid" x="${x}" y="${y}" width="${width}" height="4" rx="1.4"/>`;

export const PHONE_ICONS = {
	/** The logo is a picture: its shape is cut out of the color. The address is here, as a build reads one in a style sheet as a file to bundle. */
	browser: '<span class="logo" style="--logo: url(media/strdltn.svg)"></span>',
	session: icon(pad(9.3, 2.8) + pad(2.8, 9.3) + pad(15.8, 9.3) + pad(2.8, 15.8) + pad(9.3, 15.8), pad(2.8, 2.8) + pad(15.8, 2.8) + pad(9.3, 9.3) + pad(15.8, 15.8)),
	arrangement: icon(bar(2.5, 4, 7) + bar(15, 10, 6.5) + bar(2.5, 16, 5), bar(11, 4, 10.5) + bar(5.5, 10, 8) + bar(9, 16, 12.5)),
	code: icon('<path d="M8 6l-5.5 6L8 18M16 6l5.5 6L16 18"/>', '<path d="M13.6 4.5l-3.2 15"/>'),
	devices: icon('<circle cx="12" cy="12.5" r="5.2"/>', '<path d="M5.6 18.9a9 9 0 1 1 12.8 0M12 12.5l3-3.4"/>'),
	mixer: icon('<path d="M5 3v18M12 3v18M19 3v18"/>', '<path d="M2.8 15h4.4M9.8 7.5h4.4M16.8 12h4.4" stroke-width="3.6"/>'),
} as const;
