// What `#desktop` is in the extension's build: the parts that need a computer around them, with its programs, its files
// and a server of our own. The web build has none of them (src/host/web/desktop.ts), so whoever asks goes on without.
// Only this folder and src/host/vscode/ import `node:*`.
import * as parts from './parts';

export type Desktop = typeof parts;
export const desktop: Desktop | undefined = parts;
