// The active power plan of Windows, from `powercfg /getactivescheme`, for the performance check. The tool prints
// `Power Scheme GUID: 381b4222-...  (Balanced)` with the words in the language of Windows, so the plan is told by its
// GUID first and by the name in parentheses only for a plan someone made. Windows 11's "power mode" (Best performance,
// Balanced, Best power efficiency) sits on top of the plan and is not in this output.
//
// To change the behavior, add a case to windowsPower.test.ts first.

/** The plans Windows ships, by GUID: their names are the same in every language this way. */
const PLANS: Record<string, string> = {
	'381b4222-f694-41f0-9685-ff5bb260df2e': 'Balanced',
	'8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c': 'High performance',
	'a1841308-3541-4fab-bc81-f71556f20b4a': 'Power saver',
	'e9a42b02-d5df-448d-aa00-03f14749eb61': 'Ultimate Performance',
};

/** The plan's name, or undefined when the text holds no GUID. */
export function parseActiveScheme(text: string | undefined): string | undefined {
	const match = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s*(?:\(([^)]*)\))?/i.exec(text ?? '');
	if (!match?.[1]) return undefined;
	return PLANS[match[1].toLowerCase()] ?? (match[2]?.trim() || match[1]);
}

/** A plan or profile that keeps the CPU slow to save power: Windows' Power saver, Linux' power-saver, low-power, quiet. */
export function savesPower(profile: string): boolean {
	return /power[ -]?saver?|low-power|quiet/i.test(profile);
}
