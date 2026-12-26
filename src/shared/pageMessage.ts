// The check of a message from a song's page before the host acts on it. A song is a program that runs in that page, so
// what comes from it is not trusted to have the shape the protocol gives it. Checked here: the messages that write a
// file or edit the song, where a wrong shape would throw half way through the work or write something meant for nobody.

type Fields = Record<string, unknown>;

const isText = (value: unknown): value is string => typeof value === 'string';
const isOffset = (value: unknown): boolean => Number.isSafeInteger(value) && (value as number) >= 0;
const isBytes = (value: unknown): boolean => ArrayBuffer.isView(value) || value instanceof ArrayBuffer;
const optional = (check: (value: unknown) => boolean) => (value: unknown) => value === undefined || check(value);
const isUpdate = (value: unknown): boolean => {
	const update = value as Fields | null;
	return typeof update === 'object' && update !== null && isText(update.client) && Array.isArray(update.changes);
};

const CHECKS: Record<string, Record<string, (value: unknown) => boolean>> = {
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
	if (typeof message !== 'object' || message === null) return 'not an object';
	const fields = message as Fields;
	if (!isText(fields.type)) return 'no type';
	if (!Object.hasOwn(CHECKS, fields.type)) return undefined;
	const wrong = Object.entries(CHECKS[fields.type] ?? {}).find(([name, check]) => !check(fields[name]));
	return wrong && `${fields.type}: wrong ${wrong[0]}`;
}
