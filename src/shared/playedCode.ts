// Whether the code differs from what is heard, for the mark on Play. A slider that moves is heard at once and a comment
// never is, so neither counts.
import { withoutComments } from './diagnostic.ts';

const heard = (code: string): string =>
	withoutComments(code)
		.replace(/\bslider\s*\(\s*-?[\d.]+(?:e-?\d+)?/g, 'slider(')
		.replace(/\s+/g, ' ')
		.trim();

export class PlayedCode {
	private tried = '';
	private played: string | undefined;

	/** The engine reads `code` now; it is played when `good` follows. */
	reads(code: string): void {
		this.tried = code;
	}

	good(): void {
		this.played = heard(this.tried);
	}

	/** `code` would sound different from what was played last. False before the first play. */
	differs(code: string): boolean {
		return this.played !== undefined && heard(code) !== this.played;
	}
}
