// Serves the web editor of `pnpm build:web` on this computer: `pnpm web`. Always the same port, because the browser keeps
// the songs by the address.
import { serve } from './chrome.mjs';

const PORT = 4190;
await serve('dist-web', { files: {} }, PORT);
console.log(`the web editor: http://localhost:${PORT}  (Ctrl+C stops it)`);
