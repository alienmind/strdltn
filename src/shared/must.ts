// A checked read for a value the caller knows is there: an item at an index a loop or a test has just measured.

/** The value, or an error that names what was missing. Better than `!`: a wrong invariant fails here, with a reason. */
export function must<T>(value: T | undefined, what = 'value'): T {
	if (value === undefined) throw new Error(`${what} is missing`);
	return value;
}
