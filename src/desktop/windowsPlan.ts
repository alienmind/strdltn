import type { Log } from '#host';
import type { CheckFacts } from '../shared/performanceCheck';
import { parseActiveScheme } from '../shared/windowsPower';
import { run } from './linuxSystem';

/** Windows' active power plan; powercfg answers in some tens of ms. Undefined on another system. */
export async function windowsPlan(output: Log): Promise<CheckFacts['power']> {
	if (process.platform !== 'win32') return undefined;
	try {
		const profile = parseActiveScheme(await run('powercfg', ['/getactivescheme']));
		return profile ? { profile, source: 'powercfg' } : undefined;
	} catch (error) {
		output.line(`performance check: powercfg failed (${String(error)})`);
		return undefined;
	}
}
