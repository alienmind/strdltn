// The MIDI mappings of the song Music Controls name (the song of its MIDI MAP and Stop), from MAPPINGS: a popup over the
// song's main view in the Strudel editor (the code, the Arrangement or the Session), or a quick pick over VS Code's text
// editor, which has no page of ours. A row's Remove takes the knob off as a second click on the knob button does, then
// the popup gets the rows again. MAPPINGS' right-click removes every mapping. The song is the one Music Controls show,
// not the active tab's, so a floated Faders or Devices tab in front does not make the commands miss it.
import { actions, type Disposable, notices, type Song, texts } from '#host';
import { offsetAt } from '../shared/sync';
import { mappingFrom, mappingRows } from '../shared/mappings';
import type { KnobLearn } from './knobs';
import type { Session } from './session';

export interface MappingsHost {
	/** The song Music Controls name. */
	front(): Song | undefined;
	/** A visible page of the Strudel editor that shows this song, for the popup. */
	pageOf(document: Song): Session | undefined;
	knobs: KnobLearn;
}

/** Remove in the popup: the row's slider is found in the text as it is now, by CC and line, and the rows go back. */
export async function removeMapping(session: Session, knobs: KnobLearn, cc: number, line: number): Promise<void> {
	const from = mappingFrom(session.document.text, cc, line);
	if (from !== undefined) await knobs.unmap(session.document, from);
	session.post({ type: 'mappings', rows: mappingRows(session.document.text) });
}

export function registerMappings(host: MappingsHost): Disposable[] {
	return [
		actions.register('strdltn.mappings.show', () => showMappings(host)),
		actions.register('strdltn.mappings.clear', () => {
			const document = host.front();
			if (!document) return void notices.tell('strdltn: open a song to remove its MIDI mappings.');
			return host.knobs.unmapAll(document);
		}),
	];
}

async function showMappings(host: MappingsHost): Promise<void> {
	const document = host.front();
	if (!document) return void notices.tell('strdltn: open a song to see its MIDI mappings.');
	const rows = mappingRows(document.text);
	const session = host.pageOf(document);
	if (session) return session.post({ type: 'mappings', rows });
	if (!rows.length) return void notices.tell('strdltn: this song has no MIDI mappings: MIDI MAP in the menu of Music Controls makes them.');
	const picked = await notices.pick(rows.map((row) => ({ label: `CC ${row.cc}`, description: `line ${row.line}`, detail: row.code, row })), { hint: 'MIDI mappings of the song: pick one to show its line' });
	if (!picked) return;
	await texts.open(document, offsetAt(document.text, Math.max(0, picked.row.line - 1), 0));
}
