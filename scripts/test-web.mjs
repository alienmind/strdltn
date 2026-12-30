// Drives the two web pages (`pnpm build:web`) in a headless Chrome that is silent on the speakers: `node scripts/test-web.mjs
// tool`, `phone`, `app` or `play` for one of them. `WEB_URL` is a page that is served already (not for `app`, which takes
// the server away).
import { testPage } from './web/chrome.mjs';
import { testApp } from './web/app.test-page.mjs';
import { testPhone } from './web/phone.test-page.mjs';
import { testPlay } from './web/play.test-page.mjs';
import { testTool } from './web/tool.test-page.mjs';

const PAGES = { tool: { folder: 'dist-web', test: testTool }, phone: { folder: 'dist-web', test: testPhone }, app: { folder: 'dist-web', test: testApp }, play: { folder: 'dist-play', test: testPlay } };
const wanted = process.argv.slice(2);
let ok = true;
for (const [name, { folder, test }] of Object.entries(PAGES)) if (!wanted.length || wanted.includes(name)) ok = (await testPage({ folder, url: process.env.WEB_URL }, test)) && ok;
process.exit(ok ? 0 : 1);
