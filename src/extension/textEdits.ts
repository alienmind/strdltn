import { notices, type Song } from '#host';
import type { Edits } from '../shared/chains';

/** Applies edits made on the text of `document` as one undo step. A refusal shows in the status bar. True when the text changed. */
export async function applyEdits(document: Song, result: Edits): Promise<boolean> {
	if ('refused' in result) {
		notices.hint(`strdltn: ${result.refused}`, 5000);
		return false;
	}
	return result.edits.length > 0 && document.edit(result.edits);
}
