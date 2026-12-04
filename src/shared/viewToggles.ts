// The row of switches of the Browser view that are settings of their own: each one shows a boolean setting of
// `strdltn.*` and writes it, so the Settings UI and the view always say the same. Built so far: "Visuals in editor"
// (`strdltn.visuals.inEditor`). Room is kept for its pair, "Code on stage" (`strdltn.stage.showCode`), which is not
// built yet.

export interface ViewToggle {
	/** The setting below `strdltn.`. */
	setting: string;
	label: string;
	/** The tooltip: what on and off do. */
	title: string;
	/** The setting's default in package.json. */
	byDefault: boolean;
}

export const VIEW_TOGGLES: readonly ViewToggle[] = [
	{
		setting: 'visuals.inEditor',
		label: 'Visuals in editor',
		title: 'Visuals in editor: Hydra, scopes, piano rolls and the highlight behind the code of a playing song. Off: none of them draws or runs there, which saves CPU (setting strdltn.visuals.inEditor)',
		byDefault: true,
	},
];

/** The value of every switch, read with `get(setting)`; a value that is not a boolean counts as the default. */
export function readToggles(get: (setting: string) => unknown): Record<string, boolean> {
	return Object.fromEntries(VIEW_TOGGLES.map((toggle) => {
		const value = get(toggle.setting);
		return [toggle.setting, typeof value === 'boolean' ? value : toggle.byDefault];
	}));
}

/** The setting a switch of the view may write; undefined for any other name, so a message cannot set another setting. */
export function toggleSetting(setting: unknown): string | undefined {
	return VIEW_TOGGLES.find((toggle) => toggle.setting === setting)?.setting;
}
