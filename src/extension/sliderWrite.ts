// A fader moved while no engine has the song: its number is written into the code after a pause, read again from
// the text as it is then. One timer per slider: a macro moves several at once, and one shared timer wrote only the last.
import * as vscode from 'vscode';
import { readChains } from '../shared/chains';
import { lf, lineColumn } from '../shared/sync';

/** How long a fader waits after its last move before it writes the code. As the stage's sliders did. */
const WRITE_PAUSE = 150;

export class SliderWrites {
	private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();

	/** Writes `value` as the number of slider `index` of `document` once the fader rests. */
	write(document: vscode.TextDocument, index: number, value: string): void {
		clearTimeout(this.timers.get(index));
		this.timers.set(index, setTimeout(() => {
			this.timers.delete(index);
			const text = lf(document.getText());
			const fresh = readChains(text);
			const target = 'error' in fresh ? undefined : fresh.sliders[index];
			if (!target || text.slice(target.from, target.to) === value) return;
			const from = lineColumn(text, target.from);
			const to = lineColumn(text, target.to);
			const edit = new vscode.WorkspaceEdit();
			edit.replace(document.uri, new vscode.Range(from.line, from.character, to.line, to.character), value);
			void vscode.workspace.applyEdit(edit);
		}, WRITE_PAUSE));
	}
}
