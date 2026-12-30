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
