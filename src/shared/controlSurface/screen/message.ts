// The short messages on the screen of a Push: large, over the controls, and gone by themselves.
import type { ScreenView } from './view.ts';

const SHORTEST = 1500;
const LONGEST = 5000;
const PER_LETTER = 45;

/** How long a message can be read, in ms. */
export const messageMs = (text: string): number => Math.min(LONGEST, Math.max(SHORTEST, text.length * PER_LETTER));

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function withMessage(view: ScreenView, text: string | undefined): ScreenView {
	if (!text || view.kind === 'logo') return view;
	return view.kind === 'page' ? { ...view, message: capital(text) } : { ...view, line: capital(text) };
}
