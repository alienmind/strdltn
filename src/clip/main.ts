// strdltn::Clip, the editor tab of one part of a song: the page around one clip editor (editor.ts).
import type { FromClip, ToClip } from '../shared/clipView.ts';
import { vscodeApi } from '../ui/dom.ts';
import { mountClipEditor } from './editor.ts';
import './page.css';

const vscode = vscodeApi<FromClip>();
const post = (message: FromClip) => vscode.postMessage(message);
const app = document.getElementById('app');
if (!app) throw new Error('the clip page has no #app');
const editor = mountClipEditor(app, post);
window.addEventListener('message', (event: MessageEvent<ToClip>) => editor.set(event.data));
window.addEventListener('error', (event) => post({ type: 'log', message: `error: ${event.message}` }));
post({ type: 'ready' });
