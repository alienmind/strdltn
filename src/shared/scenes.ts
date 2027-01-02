// The scenes of a song whose parts are in clip form (partClips.ts), as a comment of the song:
//
//     // INTRO 16, KICK 16, UPPER 8 = 40 bars
//
// Without it the scenes are the bars where some selector changes run, so a clip taken out of the Session could join two
// scenes into one and lose their names. The comment counts only when its scenes add up to the length of the selectors: a
// song that grew or shrank since goes by its selectors again. The number behind `=` is for the reader: a scene typed into
// the list by hand counts before anybody corrects the sum.
import type { ArrangementSection } from './controls.ts';

const ENTRY = String.raw`[A-Z][A-Za-z0-9_-]*(?: [A-Z0-9][A-Za-z0-9_-]*)*? \d+`;
const GAP = String.raw`\s*(?:\/\/\s*)?`;
const LIST = new RegExp(String.raw`^[ \t]*\/\/${GAP}(${ENTRY}(?:,${GAP}${ENTRY})*)${GAP}= \d+ bars[ \t]*\r?$`, 'm');

/** Where the list of scenes is written, and the scenes it names; undefined when the song has none (of `total` bars). */
function listOf(code: string, total?: number): { from: number; to: number; sections: ArrangementSection[] } | undefined {
	const match = LIST.exec(code);
	if (!match?.[1]) return undefined;
	let start = 0;
	const sections = match[1].split(',').map((entry) => {
		const [, label = '', bars = '0'] = /([A-Z].*) (\d+)\s*$/.exec(entry) ?? [];
		const section = { label, start, cycles: Number(bars) };
		start += section.cycles;
		return section;
	});
	if ((total !== undefined && start !== total) || sections.some((section) => section.cycles < 1)) return undefined;
	return { from: match.index, to: match.index + match[0].length, sections };
}

/** Names to pick from where nothing can be typed well. */
export const SCENE_NAMES = ['INTRO', 'VERSE', 'BUILD', 'DROP', 'BREAK', 'DOWN', 'PEAK', 'CHORUS', 'OUTRO'];

/** The scenes a comment of the song lists, when they are `total` bars long together; without a total, any. */
export const listedScenes = (code: string, total?: number): ArrangementSection[] | undefined => listOf(code, total)?.sections;

/** The list for `sections`. A name that would not be read back, as one with a sign in it, gives way to its number. */
export function scenesComment(sections: readonly ArrangementSection[]): string {
	const name = (label: string, i: number) => (new RegExp(`^${ENTRY}$`).test(`${label} 1`) ? label : `S${i + 1}`);
	return `// ${sections.map((s, i) => `${name(s.label, i)} ${s.cycles}`).join(', ')} = ${sections.reduce((sum, s) => sum + s.cycles, 0)} bars`;
}

/** The list of a song of `total` bars, written for `sections`; no edit in a song without one. */
export function sceneListEdit(code: string, total: number, sections: readonly ArrangementSection[]): { from: number; to: number; insert: string }[] {
	const list = listOf(code, total);
	return list ? [{ from: list.from, to: list.to, insert: scenesComment(sections) }] : [];
}

/** The song with its scenes listed in a comment above `at`, the first statement that places clips, or in the first line. */
export function writeScenes(code: string, sections: readonly ArrangementSection[], at: number): string {
	const line = code.lastIndexOf('\n', at - 1) + 1;
	return `${code.slice(0, line)}${scenesComment(sections)}\n${code.slice(line)}`;
}
