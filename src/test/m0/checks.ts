// The assertions of the integration test. A check does not stop the run: it is recorded under `checks` in the result
// file, keyed by the id of doc/PENDING-TESTING.md it covers, and scripts/test-vscode.mjs prints the table at the end.
import { isDeepStrictEqual } from 'node:util';

export interface Check {
	id: string;
	label: string;
	ok: boolean;
	actual: unknown;
	expected: unknown;
}

/** Long values are cut so the table and the JSON stay readable. */
function short(value: unknown): unknown {
	if (typeof value === 'string') return value.length > 300 ? `${value.slice(0, 300)}...` : value;
	if (value === undefined || value === null || typeof value !== 'object') return value;
	const json = JSON.stringify(value);
	return json.length > 400 ? `${json.slice(0, 400)}...` : value;
}

export class Checks {
	readonly list: Check[] = [];

	/** `actual` deep-equals `expected`. */
	expect(id: string, label: string, actual: unknown, expected: unknown): boolean {
		return this.record(id, label, isDeepStrictEqual(actual, expected), actual, expected);
	}

	/** `value` is truthy. */
	expectTrue(id: string, label: string, value: unknown): boolean {
		return this.record(id, label, !!value, value, 'truthy');
	}

	/** `actual` is a string that matches `pattern`. */
	expectMatch(id: string, label: string, actual: unknown, pattern: RegExp): boolean {
		return this.record(id, label, typeof actual === 'string' && pattern.test(actual), actual, String(pattern));
	}

	private record(id: string, label: string, ok: boolean, actual: unknown, expected: unknown): boolean {
		this.list.push({ id, label, ok, actual: short(actual), expected: short(expected) });
		return ok;
	}
}
