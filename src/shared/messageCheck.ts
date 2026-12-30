// Checks of a webview's message before the host acts on it: a page can be one refresh behind the song, or send a number it
// measured from pixels, and a wrong shape would be written into the song. A table says, for each type that writes, what
// each field must be; a type that is not in the table is not checked.

export type Fields = Record<string, unknown>;
export type Check = (value: unknown) => boolean;
export type Checks = Record<string, Record<string, Check>>;

export const isText = (value: unknown): value is string => typeof value === 'string';
export const isFlag: Check = (value) => typeof value === 'boolean';
export const isNumber: Check = (value) => Number.isFinite(value);
/** An index, an offset or a count: a whole number from 0. */
export const isIndex: Check = (value) => Number.isSafeInteger(value) && (value as number) >= 0;
export const isPositive: Check = (value) => Number.isFinite(value) && (value as number) > 0;
export const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
export const isBytes: Check = (value) => ArrayBuffer.isView(value) || value instanceof ArrayBuffer;
export const optional = (check: Check): Check => (value) => value === undefined || check(value);
export const oneOf = (...values: readonly unknown[]): Check => (value) => values.includes(value);
export const within = (low: number, high: number): Check => (value) => Number.isFinite(value) && (value as number) >= low && (value as number) <= high;
export const listOf = (check: Check): Check => (value) => Array.isArray(value) && value.every(check);
export const shape = (checks: Record<string, Check>): Check => (value) => isFields(value) && Object.entries(checks).every(([name, check]) => check(value[name]));

/** The audio files of a drop (sampleClip.ts `SampleFile`). */
export const isSamples: Check = listOf(shape({ name: isText, data: isBytes, seconds: isPositive }));

/** What is wrong with a message, or undefined when it is well formed or of a type that is not checked. */
export function messageProblem(message: unknown, checks: Checks): string | undefined {
	if (!isFields(message)) return 'not an object';
	if (!isText(message.type)) return 'no type';
	if (!Object.hasOwn(checks, message.type)) return undefined;
	const wrong = Object.entries(checks[message.type] ?? {}).find(([name, check]) => !check(message[name]));
	return wrong && `${message.type}: wrong ${wrong[0]}`;
}
