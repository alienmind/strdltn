// The line actions (M = Mute, S = Solo, C = MIDI Capture) as badges before the lines of a song in VS Code's text editor.
// The same `lineActionMap` and pictures as the Strudel editor's margin. They act from their hover: VS Code reports no click
// on a mark, only on a line number.
import * as vscode from 'vscode';
import { type LineAction, lineActionMap, lineActionStateKey, lineActionSvg } from '../../../shared/lineActions';
import { lineColumn } from '../../../shared/sync';
import type { Place } from '../../model/place';
import type { Disposable } from '../../model/signal';
import type { TextNeeds } from '../../model/tabs';
import { placeOf } from '../places';
import { songOf, songs } from '../songs';
import { editorsOf } from '../texts';

function commandUri(command: string, arg: unknown): string {
	return `command:${command}?${encodeURIComponent(JSON.stringify([arg]))}`;
}

function actionHover(uri: Place, action: LineAction, learning: boolean): vscode.MarkdownString {
	const items: string[] = [];
	const uriStr = uri.key;
	if (action.chain !== undefined) {
		const mLabel = action.muted ? '**M** Unmute' : '**M** Mute';
		const sLabel = action.solo ? '**S** Unsolo' : '**S** Solo';
		items.push(`[${mLabel}](${commandUri('strdltn.toggleChainLine', { uri: uriStr, chain: action.chain, button: 'mute' })} "${action.muted ? 'Unmute chain (M)' : 'Mute chain (M)'}")`);
		items.push(`[${sLabel}](${commandUri('strdltn.toggleChainLine', { uri: uriStr, chain: action.chain, button: 'solo' })} "${action.solo ? 'Unsolo chain (S)' : 'Solo chain (S)'}")`);
	}
	if (action.sliderFrom !== undefined) {
		if (learning) {
			items.push('**C** Listening... turn a knob on your MIDI controller');
		} else {
			const cLabel = action.cc === undefined ? '**C** MIDI Capture' : `**C** Unmap CC ${action.cc}`;
			const cTip =
				action.cc === undefined
					? 'MIDI Capture (C): click, then turn a knob on your MIDI controller to map this slider'
					: `MIDI Capture (CC ${action.cc}): mapped - click to unmap`;
			items.push(`[${cLabel}](${commandUri('strdltn.knobLearnAtLine', { uri: uriStr, from: action.sliderFrom, toggle: true })} "${cTip}")`);
		}
	}
	const md = new vscode.MarkdownString(items.join(' &nbsp;|&nbsp; '));
	md.isTrusted = { enabledCommands: ['strdltn.toggleChainLine', 'strdltn.knobLearnAtLine'] };
	return md;
}

export class LineBadges implements Disposable {
	/** One mark type per look, by `lineActionStateKey`. */
	private readonly badgeTypes = new Map<string, vscode.TextEditorDecorationType>();
	private readonly disposables: Disposable[];

	constructor(private readonly needs: Pick<TextNeeds, 'waiting' | 'onWaiting' | 'learn'>) {
		this.disposables = [
			vscode.window.onDidChangeVisibleTextEditors((editors) => editors.forEach((editor) => this.decorate(editor))),
			songs.onChange(({ song }) => editorsOf(song).forEach((editor) => this.decorate(editor))),
			needs.onWaiting((song) => editorsOf(song).forEach((editor) => this.decorate(editor))),
			vscode.window.onDidChangeTextEditorSelection((event) => this.gutterClick(event)),
		];
		vscode.window.visibleTextEditors.forEach((editor) => this.decorate(editor));
	}

	dispose(): void {
		this.disposables.forEach((one) => one.dispose());
		this.badgeTypes.forEach((type) => type.dispose());
	}

	private badgeType(key: string, action: LineAction | undefined, learning: boolean): vscode.TextEditorDecorationType {
		let type = this.badgeTypes.get(key);
		if (!type) {
			const svg = lineActionSvg(action, learning);
			const uri = vscode.Uri.parse(`data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`);
			type = vscode.window.createTextEditorDecorationType({
				before: {
					contentIconPath: uri,
					width: '54px',
					height: '15px',
					margin: '0 8px 0 0',
					textDecoration: 'none; vertical-align: middle;',
				},
			});
			this.badgeTypes.set(key, type);
		}
		return type;
	}

	private decorate(editor: vscode.TextEditor): void {
		if (!editor.document.uri.path.endsWith('.strudel')) return;
		const text = songOf(editor.document).text;
		const map = lineActionMap(text);
		if (map.size === 0) {
			for (const type of this.badgeTypes.values()) editor.setDecorations(type, []);
			return;
		}
		const from = this.needs.waiting(songOf(editor.document));
		const waiting = from === undefined ? undefined : lineColumn(text, from).line;
		const buckets = new Map<string, { action: LineAction | undefined; learning: boolean; items: vscode.DecorationOptions[] }>();
		for (let line = 0; line < editor.document.lineCount; line++) {
			const action = map.get(line);
			const learning = action?.sliderFrom !== undefined && waiting === line;
			const key = lineActionStateKey(action, learning);
			let bucket = buckets.get(key);
			if (!bucket) {
				bucket = { action, learning, items: [] };
				buckets.set(key, bucket);
			}
			const range = new vscode.Range(line, 0, line, 0);
			const hasInteractive = action && (action.chain !== undefined || action.sliderFrom !== undefined);
			bucket.items.push(hasInteractive ? { range, hoverMessage: actionHover(placeOf(editor.document.uri), action, learning) } : { range });
		}
		// Ensure every active state key has a decoration type, and clear any unused cached types.
		for (const [key, bucket] of buckets) this.badgeType(key, bucket.action, bucket.learning);
		for (const [key, type] of this.badgeTypes) editor.setDecorations(type, buckets.get(key)?.items ?? []);
	}

	/**
	 * VS Code reports no direct click on a line decoration. Clicking the line number or glyph
	 * margin selects the whole line with the mouse; on a slider line that starts/toggles MIDI
	 * Capture (C), matching the one-click workflow. M, S, and C are all clickable on hover and
	 * in the line-number context menu.
	 */
	private gutterClick(event: vscode.TextEditorSelectionChangeEvent): void {
		const { textEditor: editor, selections, kind } = event;
		if (kind !== vscode.TextEditorSelectionChangeKind.Mouse || selections.length !== 1 || !editor.document.uri.path.endsWith('.strudel')) return;
		const [selection] = selections;
		if (!selection) return;
		const wholeLine =
			selection.start.character === 0 &&
			((selection.end.line === selection.start.line + 1 && selection.end.character === 0) ||
				(selection.end.line === selection.start.line && selection.end.character === editor.document.lineAt(selection.start.line).text.length && selection.end.character > 0));
		if (!wholeLine) return;
		const line = selection.start.line;
		const action = lineActionMap(songOf(editor.document).text).get(line);
		if (action?.sliderFrom === undefined) return;
		this.needs.learn(songOf(editor.document), action.sliderFrom);
	}
}
