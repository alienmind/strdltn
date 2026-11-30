import * as vscode from 'vscode';
import { partBlocks } from '../shared/partBlocks';
import { lf } from '../shared/sync';

type Shading = 'tint' | 'box' | 'off';

export interface PartShadingActions {
	/** Collapse or Expand in the Strudel editor in front; false when the front tab is not one. */
	foldInPage(fold: boolean): boolean;
}

/**
 * Parts as blocks in VS Code's text editor: a fold per part from its `$name:` line to its last line, and its lines
 * tinted in its track color (setting `strdltn.editor.partShading`: tint, box or off). The Collapse and Expand buttons of
 * the song's title bar fold every part, in either editor. View state only. The Strudel editor's side is
 * src/webview/partFold.ts.
 */
export class PartShading implements vscode.Disposable {
	private readonly types = new Map<string, vscode.TextEditorDecorationType>();
	private readonly disposables: vscode.Disposable[] = [];

	constructor(private readonly actions: PartShadingActions) {
		this.disposables.push(
			vscode.languages.registerFoldingRangeProvider({ language: 'strudel' }, { provideFoldingRanges: (document) => this.ranges(document) }),
			vscode.window.onDidChangeVisibleTextEditors((editors) => editors.forEach((e) => this.decorate(e))),
			vscode.workspace.onDidChangeTextDocument((event) => {
				for (const editor of vscode.window.visibleTextEditors) if (editor.document === event.document) this.decorate(editor);
			}),
			vscode.workspace.onDidChangeConfiguration((event) => {
				if (event.affectsConfiguration('strdltn.editor.partShading')) vscode.window.visibleTextEditors.forEach((e) => this.decorate(e));
			}),
			vscode.commands.registerCommand('strdltn.parts.collapse', () => this.fold(true)),
			vscode.commands.registerCommand('strdltn.parts.expand', () => this.fold(false)),
		);
		vscode.window.visibleTextEditors.forEach((e) => this.decorate(e));
	}

	dispose(): void {
		for (const d of this.disposables) d.dispose();
		for (const type of this.types.values()) type.dispose();
	}

	private ranges(document: vscode.TextDocument): vscode.FoldingRange[] {
		return partBlocks(lf(document.getText()))
			.filter((block) => block.toLine > block.headLine)
			.map((block) => new vscode.FoldingRange(block.headLine, block.toLine, vscode.FoldingRangeKind.Region));
	}

	private async fold(on: boolean): Promise<void> {
		if (this.actions.foldInPage(on)) return;
		const editor = vscode.window.activeTextEditor;
		if (editor?.document.languageId !== 'strudel') return;
		const lines = this.ranges(editor.document).map((range) => range.start);
		await vscode.commands.executeCommand(on ? 'editor.fold' : 'editor.unfold', { levels: 1, selectionLines: lines });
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
		if (editor.document.languageId !== 'strudel') return;
		const shading = vscode.workspace.getConfiguration('strdltn.editor').get<Shading>('partShading', 'tint');
		const ranges = new Map<vscode.TextEditorDecorationType, vscode.Range[]>();
		if (shading !== 'off') {
			for (const block of partBlocks(lf(editor.document.getText()))) {
				if (!block.color || !/^#[0-9a-f]{6}$/i.test(block.color)) continue;
				const type = this.type(block.color, shading);
				ranges.set(type, [...(ranges.get(type) ?? []), new vscode.Range(block.fromLine, 0, block.toLine, 0)]);
			}
		}
		for (const type of this.types.values()) editor.setDecorations(type, ranges.get(type) ?? []);
	}
}
