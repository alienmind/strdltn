// The check of a message from a song's page before the host acts on it. A song is a program that runs in that page, so
// what comes from it is not trusted to have the shape the protocol gives it. Checked here: the messages that write a
// file or edit the song, where a wrong shape would throw half way through the work or write something meant for nobody.

import { type Checks, isFields, isIndex as isOffset, isText, messageProblem, optional } from './messageCheck.ts';

const isBytes = (value: unknown): boolean => ArrayBuffer.isView(value) || value instanceof ArrayBuffer;
const isUpdate = (value: unknown): boolean => isFields(value) && isText(value.client) && Array.isArray(value.changes);

const CHECKS: Checks = {
	push: { version: isOffset, updates: (value) => Array.isArray(value) && value.every(isUpdate) },
	audio: { kind: (value) => value === 'record' || value === 'render', wav: isBytes, seconds: Number.isFinite, peak: optional((value) => typeof value === 'number') },
	cacheFiles: { id: isOffset, base: isText, files: (value) => Array.isArray(value) && value.every(isText) },
	firmwareStoreRead: { id: isOffset, firmware: isText },
	firmwareStore: { firmware: isText, name: isText, data: (value) => value === null || isBytes(value) },
	dropItem: { offset: isOffset, id: optional(isText), text: optional(isText), index: optional(isOffset) },
	toggleChain: { chain: isOffset, button: (value) => value === 'mute' || value === 'solo' },
	mappingRemove: { cc: isOffset, line: isOffset },
	knobLearnAt: { from: optional(isOffset), toggle: optional((value) => typeof value === 'boolean') },
};

/** What is wrong with a message of the page, or undefined when it is well formed or of a type that is not checked. */
export function pageMessageProblem(message: unknown): string | undefined {
	return messageProblem(message, CHECKS);
}
