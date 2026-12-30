// The page of the Strudel editor and the stage. The styles of the parts the page draws itself (the dock of the stage, the
// audio unlock overlay, the error toast) and of the pieces it imports are in src/webview/page.css.
import type { PageContent } from '#host';

/** The elements the page script fills: the editor, the stage's dock, the error toast and the audio unlock overlay. */
const PAGE_BODY = `<div id="editor"></div>
<div id="dock"></div>
<div id="error-toast" role="alert">
	<span class="err-dot"></span>
	<span class="err-msg"></span>
	<button class="err-jump" type="button" hidden>Jump to error</button>
	<button class="err-close" type="button" title="Dismiss">&times;</button>
</div>
<div id="unlock">
	<div class="unlock-card">
		<div class="unlock-mark"><em>[str]</em>dltn Live<em>[code]</em></div>
		<button class="unlock-play" type="button">&#9654; Enable Audio &amp; Play</button>
		<div class="unlock-hint">Webviews require one click before starting Web Audio.</div>
	</div>
</div>
`;

/**
 * What each relaxed rule is for: 'unsafe-eval', Strudel evaluates the user's code; data: in script-src, superdough loads
 * its AudioWorklets from data: URLs.
 * - https://unpkg.com: upstream initHydra() imports hydra-synth from there at run time.
 * - 'unsafe-inline' styles: CodeMirror and the Strudel themes inject style elements.
 * - https: in connect-src: sample packs such as github:tidalcycles/dirt-samples.
 */
export const EDITOR_PAGE: PageContent = {
	name: 'webview',
	body: PAGE_BODY,
	module: true,
	policy: {
		'script-src': "'self' https://unpkg.com data: blob: 'unsafe-eval'",
		'worker-src': "'self' data: blob:",
		'img-src': "'self' https: data: blob:",
		'media-src': "'self' https: data: blob:",
		'font-src': "'self' https: data:",
		'connect-src': "'self' https: data: blob:",
	},
};
