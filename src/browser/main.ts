// The entry of the Browser's page. Built as dist/browser.js; the page is in page.ts.
import './browser.css';
import './filter.css';
import './foot.css';
import './packImport.css';
import type { FromBrowser, ToBrowser } from '../shared/browser.ts';
import { must } from '../shared/must.ts';
import { vscodeApi } from '../ui/dom.ts';
import '../ui/callout.ts';
import { BrowserPage } from './page.ts';

const page = new BrowserPage(must(document.getElementById('app') ?? undefined, 'the app element'), vscodeApi<FromBrowser>());
window.addEventListener('message', (event: MessageEvent<ToBrowser>) => page.hear(event.data));
page.post({ type: 'ready' });
