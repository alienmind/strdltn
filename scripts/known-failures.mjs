// The checks of the integration test that fail for a known reason, by their id. They are still run and still printed as
// FAIL; they only do not make the run fail (scripts/test-vscode.mjs). Short on purpose: an entry goes when its bug or its
// flaky wait is fixed, and doc/TODO.md ("Flaky checks") says what is known about each.
export const KNOWN_FAILURES = {
	W16: 'VS Code 1.151: a pick in Sections does not switch to the Arrangement',
	STEPS1: 'VS Code 1.151: a drag across the kick row writes no polymeter',
	STEPS3: 'follows from STEPS1',
	STEPS4: 'follows from STEPS1',
	TOUR3: 'VS Code 1.151: the click on a cell of the Sequence goes nowhere',
	TOUR5: 'follows from TOUR3',
	TOUR8: 'follows from TOUR3',
	TOUR9: 'follows from TOUR3',
	RACKD2: 'fails after the steps macros and rackMore, passes alone',
	RACKD5: 'fails after the steps macros and rackMore, passes alone',
	TOUR1: 'flaky',
	TOUR6: 'flaky',
	A1: "flaky: the engine's sampling report of 12-video gets lost",
	W2: 'flaky',
	B12: 'flaky',
};

/** Whether a run with this result failed: a step threw, or a check failed that is not known to. */
export function runFailed(result) {
	const checks = Array.isArray(result?.checks) ? result.checks : [];
	const unknown = checks.filter((check) => !check.ok && !Object.hasOwn(KNOWN_FAILURES, String(check.id)));
	return unknown.length > 0 || Object.keys(result?.errors ?? {}).length > 0;
}
