// The Content Security Policy of a page in a webview.

/** What every page starts with: our own files, and no script but the one with the nonce. */
const STRICT: Readonly<Record<string, string>> = {
	'default-src': "'none'",
	'script-src': '',
	'style-src': "'self' 'unsafe-inline'",
	'img-src': "'self' data:",
	'font-src': "'self'",
};

/** `own` is the webview's word for its own files. */
export function policyText(rules: Readonly<Record<string, string>>, own: string, nonce: string): string {
	return Object.entries({ ...STRICT, ...rules })
		.map(([directive, sources]) => {
			// A nonce would turn 'unsafe-inline' off.
			const more = directive === 'script-src' && !sources.includes("'unsafe-inline'") ? ` 'nonce-${nonce}'` : '';
			return `${directive} ${sources.replaceAll("'self'", own)}${more}`.replace(/ +/g, ' ');
		})
		.join('; ');
}
