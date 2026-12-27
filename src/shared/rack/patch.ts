// The modules of a Kabelsalat patch, `saw(sFreq).lpf(800).mul(.3).out()`, in the order the signal goes through them,
// for the card of `.K(...)`. Only the spine of the patch: what a module takes in is in its tooltip.
//
// To change the behavior, add a case to patch.test.ts first.

export interface PatchModule {
	name: string;
	/** The module as the code writes it. */
	full: string;
}

const PAIRS: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };

/** Where the bracket at `at` closes, strings and nested ones skipped; the end of the text when it does not. */
function closing(text: string, at: number): number {
	const open: string[] = [];
	for (let i = at; i < text.length; i++) {
		const c = text[i] ?? '';
		if ('"\'`'.includes(c)) {
			i = text.indexOf(c, i + 1);
			if (i < 0) return text.length;
		} else if (PAIRS[c]) open.push(PAIRS[c]);
		else if (c === open.at(-1)) {
			open.pop();
			if (!open.length) return i + 1;
		}
	}
	return text.length;
}

/** The calls of the patch's last expression: its source, then each module after it. Comments are left out. */
export function patchModules(source: string): PatchModule[] {
	const text = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1').trim();
	const modules: PatchModule[] = [];
	const call = /\.?\s*([A-Za-z_$][\w$]*)\s*\(/y;
	// A function of several statements: the patch is what its last one says.
	const body = /^(?:\(\)|\w+)\s*=>\s*\{([\s\S]*)\}$/.exec(text)?.[1]?.trim();
	const chain = body === undefined ? text : (body.split(/;\s*|\n(?=\s*[A-Za-z])/).filter((part) => part.trim()).at(-1) ?? '').trim();
	for (let at = 0; at < chain.length; ) {
		call.lastIndex = at;
		const found = call.exec(chain);
		if (!found?.[1]) break;
		const end = closing(chain, call.lastIndex - 1);
		modules.push({ name: found[1], full: chain.slice(at, end).replace(/^\s*\.\s*/, '').trim() });
		at = end + (/^\s*/.exec(chain.slice(end))?.[0].length ?? 0);
	}
	return modules;
}
