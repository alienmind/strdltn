import * as vscode from 'vscode';
import type { Place } from '../model/place';
import type { EditorKind, Tab, Tabs } from '../model/tabs';
import { placeOf, uriOf } from './places';

/** The id of our editor in package.json. */
export const SONG_EDITOR = 'strdltn.editor';

function kindOf(input: unknown): EditorKind | undefined {
	if (input instanceof vscode.TabInputText) return 'text';
	return input instanceof vscode.TabInputCustom && input.viewType === SONG_EDITOR ? 'song' : undefined;
}

function tabOf(tab: vscode.Tab): Tab {
	const { input } = tab;
	return {
		title: tab.label,
		...(input instanceof vscode.TabInputText || input instanceof vscode.TabInputCustom ? { place: placeOf(input.uri), editor: kindOf(input) } : {}),
		unsaved: tab.isDirty,
		close: async () => void (await vscode.window.tabGroups.close(tab, true)),
	};
}

const openWith = (place: Place, editor: EditorKind, column?: vscode.ViewColumn) =>
	vscode.commands.executeCommand('vscode.openWith', uriOf(place), editor === 'song' ? SONG_EDITOR : 'default', column);

/** The tab that shows a file: the one in front, else the first. */
function shownIn(place: Place): { editor: EditorKind; column: vscode.ViewColumn } | undefined {
	const { all, activeTabGroup } = vscode.window.tabGroups;
	for (const group of [activeTabGroup, ...all]) {
		const tab = group.activeTab && tabOf(group.activeTab).place?.same(place) ? group.activeTab : group.tabs.find((one) => tabOf(one).place?.same(place));
		const editor = tab && tabOf(tab).editor;
		if (editor) return { editor, column: group.viewColumn };
	}
	return undefined;
}

/**
 * Shows `to` where the tab of an unsaved song is, and closes that one without VS Code's question: its text is in `to`.
 * Only the editor in front can be closed so.
 */
export async function moveTab(from: Place, to: Place, as?: EditorKind): Promise<void> {
	const shown = shownIn(from);
	if (shown) {
		await openWith(from, shown.editor, shown.column);
		if (tabs.front?.place?.same(from)) await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
	}
	await openWith(to, as ?? shown?.editor ?? 'song', shown?.column);
}

export const tabs: Tabs = {
	get all() {
		return vscode.window.tabGroups.all.flatMap((group) => group.tabs).map(tabOf);
	},
	get front() {
		const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
		return tab && tabOf(tab);
	},
	show: async (place, editor) => void (await (editor ? openWith(place, editor) : vscode.commands.executeCommand('vscode.open', uriOf(place)))),
	swap: async (place, editor) => {
		const document = vscode.workspace.textDocuments.find(({ isUntitled, uri }) => isUntitled && placeOf(uri).same(place));
		if (document) {
			// VS Code drops the text of an unsaved document when its tab changes the editor (measured in 1.130): a new one gets it.
			const next = await vscode.workspace.openTextDocument({ language: document.languageId, content: document.getText() });
			// It opens before the old tab closes: VS Code gives a changed document a text tab of its own when it has none for a moment
			// (about 0.8 s), and on a slow machine the song then had two.
			const to = placeOf(next.uri);
			await openWith(to, editor, shownIn(place)?.column);
			return moveTab(place, to, editor);
		}
		const shows = (tab: vscode.Tab | undefined) => !!tab && tabOf(tab).place?.key === place.key;
		const { all, activeTabGroup } = vscode.window.tabGroups;
		const group = shows(activeTabGroup.activeTab) ? activeTabGroup : all.find((one) => one.tabs.some(shows));
		await openWith(place, editor, group?.viewColumn);
		// openWith swaps the tab in place (measured in 1.130). If a build leaves the old tab open, it closes here, so the
		// file is never shown twice.
		const other = editor === 'song' ? 'text' : 'song';
		await Promise.all(tabs.all.filter((tab) => tab.place?.key === place.key && tab.editor === other).map((tab) => tab.close()));
	},
	onChange: (listener) => vscode.Disposable.from(vscode.window.tabGroups.onDidChangeTabs(() => listener()), vscode.window.tabGroups.onDidChangeTabGroups(() => listener())),
};
