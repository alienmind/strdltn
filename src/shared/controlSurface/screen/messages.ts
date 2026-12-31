// What the tool and the thread with the display of a Push say to each other: on the web the page is that thread.
import type { ScreenView } from './view.ts';

export type ToDisplay = { type: 'show'; view: ScreenView } | { type: 'close' };
export type FromDisplay = { type: 'open' } | { type: 'failed'; reason: string };
