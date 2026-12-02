// Experiment switches for the performance measurements, set by the host from STRDLTN_PERF_FLAGS (a comma list) in a
// meta tag. Empty in normal use, so every switch is off.
const flags = new Set(
	(document.querySelector('meta[name="strdltn-perf"]')?.getAttribute('content') ?? '')
		.split(',')
		.map((flag) => flag.trim())
		.filter(Boolean),
);

export function perfFlag(name: string): boolean {
	return flags.has(name);
}

/** The value of a `name=value` switch. */
export function perfValue(name: string): string | undefined {
	for (const flag of flags) if (flag.startsWith(`${name}=`)) return flag.slice(name.length + 1);
	return undefined;
}
