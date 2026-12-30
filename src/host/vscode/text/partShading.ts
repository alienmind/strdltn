import * as vscode from 'vscode';
import { partBlocks } from '../../../shared/partBlocks';
import type { Disposable } from '../../model/signal';
import { settings } from '../settings';
import { songOf, songs } from '../songs';
import { editorsOf, isSong } from '../texts';

type Shading = 'tint' | 'box' | 'off';

/** The parts as folds: from the `$name:` line to the last line. */
export const partFolds = (text: string): vscode.FoldingRange[] =>
	partBlocks(text)
		.filter((block) => block.toLine > block.headLine)
		.map((block) => new vscode.FoldingRange(block.headLine, block.toLine, vscode.FoldingRangeKind.Region));

/**
 * Parts as blocks in VS Code's text editor: a fold per part from its `$name:` line to its last line, and its lines
 * tinted in its track color (setting `strdltn.editor.partShading`: tint, box or off). The Collapse and Expand buttons of
 * the song's title bar fold every part, in either editor. View state only. The Strudel editor's side is
 * src/webview/partFold.ts.
 */
export class PartShading implements Disposable {
	private readonly types = new Map<string, vscode.TextEditorDecorationType>();
	private readonly disposables: Disposable[] = [];

	constructor() {
		this.disposables.push(
			vscode.languages.registerFoldingRangeProvider({ language: 'strudel' }, { provideFoldingRanges: (document) => partFolds(songOf(document).text) }),
			vscode.window.onDidChangeVisibleTextEditors((editors) => editors.forEach((e) => this.decorate(e))),
			songs.onChange(({ song }) => editorsOf(song).forEach((editor) => this.decorate(editor))),
			settings.onChange((touches) => {
				if (touches('strdltn.editor.partShading')) vscode.window.visibleTextEditors.forEach((e) => this.decorate(e));
			}),
		);
		vscode.window.visibleTextEditors.forEach((e) => this.decorate(e));
	}

	dispose(): void {
		for (const d of this.disposables) d.dispose();
		for (const type of this.types.values()) type.dispose();
	}

	private type(color: string, shading: Shading): vscode.TextEditorDecorationType {
		const key = `${shading}:${color}`;
		let type = this.types.get(key);
		if (!type) {
			// About 6% of the color over the editor's background: the syntax colors keep their contrast.
			type = vscode.window.createTextEditorDecorationType(
				shading === 'tint' ? { isWholeLine: true, backgroundColor: `${color}10` } : { isWholeLine: true, border: `1px solid ${color}`, borderWidth: '0 0 0 2px' },
			);
			this.types.set(key, type);
		}
		return type;
	}

	private decorate(editor: vscode.TextEditor): void {
		if (!isSong(editor)) return;
		const shading = settings.get<Shading>('strdltn.editor.partShading', 'tint');
		const ranges = new Map<vscode.TextEditorDecorationType, vscode.Range[]>();
		if (shading !== 'off') {
			for (const block of partBlocks(songOf(editor.document).text)) {
				if (!block.color || !/^#[0-9a-f]{6}$/i.test(block.color)) continue;
				const type = this.type(block.color, shading);
				ranges.set(type, [...(ranges.get(type) ?? []), new vscode.Range(block.fromLine, 0, block.toLine, 0)]);
			}
		}
		for (const type of this.types.values()) editor.setDecorations(type, ranges.get(type) ?? []);
	}
}
