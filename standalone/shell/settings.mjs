// What the launcher hands the workbench. configurationDefaults are defaults, not user
// settings: the user can still change each one, and the change is kept in the browser
// profile (the web workbench keeps user settings in IndexedDB).
export const productConfiguration = {
	nameShort: 'strdltn',
	nameLong: 'strdltn',
	// The server passes VS Code's voice service URL to the page; strdltn has no voice chat.
	voiceWsUrl: '',
};

export const windowIndicator = { label: '$(music) strdltn', tooltip: 'strdltn' };

export const configurationDefaults = {
	'workbench.startupEditor': 'none',
	'workbench.welcomePage.walkthroughs.openOnInstall': false,
	'workbench.tips.enabled': false,
	'workbench.enableExperiments': false,
	'workbench.secondarySideBar.defaultVisibility': 'hidden',
	'workbench.layoutControl.enabled': false,
	'workbench.editor.empty.hint': 'hidden',
	'workbench.activity.showAccounts': false,
	'window.commandCenter': false,
	'window.title': '${dirty}${activeEditorShort}${separator}${rootName}${separator}strdltn',
	'telemetry.telemetryLevel': 'off',
	'telemetry.feedback.enabled': false,
	'security.workspace.trust.enabled': false,
	'chat.disableAIFeatures': true,
	'chat.commandCenter.enabled': false,
	'extensions.ignoreRecommendations': true,
	'extensions.autoCheckUpdates': false,
	'extensions.autoUpdate': false,
	'update.mode': 'none',
	'editor.minimap.enabled': false,
	'git.enabled': false,
	'npm.autoDetect': 'off',
	'terminal.integrated.enablePersistentSessions': false,
};
