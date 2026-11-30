// The page of the strdltn::Arrangement and strdltn::Session views: one ArrangementPanel (panel.ts) on the page's root,
// with the host's messages forwarded to it and the webview's saved state as its store. The host's `mode` message says
// which of the two views this page is.
import './page.css';
import type { FromArrangement, ToArrangement } from '../shared/arrangement.ts';
import { vscodeApi } from '../ui/dom.ts';
import { ArrangementPanel } from './panel.ts';

const vscode = vscodeApi<FromArrangement>();
const post = (message: FromArrangement) => vscode.postMessage(message);
const root = document.getElementById('app');
if (!root) throw new Error('the page has no #app');

const panel = new ArrangementPanel({
	root,
	post,
	state: { get: () => vscode.getState(), set: (value) => vscode.setState(value) },
	mode: 'arrangement',
});
window.addEventListener('message', (event: MessageEvent<ToArrangement>) => panel.handle(event.data));
window.addEventListener('error', (event) => post({ type: 'log', message: `error: ${event.message}` }));
post({ type: 'ready' });
