// The page of the Strudel editor and the stage: its HTML and its Content Security Policy. The styles of the parts the
// page draws itself (the dock of the stage, the audio unlock overlay, the error toast) are src/webview/page.css.
import { type Place, uriOf } from '#host';
import * as vscode from 'vscode';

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

export function editorPageHtml(webview: vscode.Webview, extensionUri: Place): string {
	const script = webview.asWebviewUri(uriOf(extensionUri.at('dist', 'webview.js')));
	// The page's own styles (page.css) and the pieces it imports: part folds, the viewport's Arrangement and Session, the clip popup.
	const styles = webview.asWebviewUri(uriOf(extensionUri.at('dist', 'webview.css')));
	// What each relaxed rule is for: 'unsafe-eval', Strudel evaluates the user's code; data: in script-src,
	// superdough loads its AudioWorklets from data: URLs.
	// - https://unpkg.com: upstream initHydra() imports hydra-synth from there at run time.
	// - 'unsafe-inline' styles: CodeMirror and the Strudel themes inject style elements.
	// - https: in connect-src: sample packs such as github:tidalcycles/dirt-samples.
	const csp = [
		`default-src 'none'`,
		`script-src ${webview.cspSource} https://unpkg.com data: blob: 'unsafe-eval'`,
		`worker-src ${webview.cspSource} data: blob:`,
		`style-src ${webview.cspSource} 'unsafe-inline'`,
		`img-src ${webview.cspSource} https: data: blob:`,
		`media-src ${webview.cspSource} https: data: blob:`,
		`font-src ${webview.cspSource} https: data:`,
		`connect-src ${webview.cspSource} https: data: blob:`,
	].join('; ');
	return /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${styles}">
</head>
<body>
${PAGE_BODY}<script type="module" src="${script}"></script>
</body>
</html>`;
}
