import * as vscode from 'vscode';
import type { Choice, Notices, PickOptions } from '../model/model';

const optionsOf = ({ title, hint, searchDescription }: PickOptions) => ({ title, placeHolder: hint, matchOnDescription: searchDescription, matchOnDetail: searchDescription });

/** The choices as VS Code draws them. Each carries its own, so the one picked is found again. */
const rows = <T extends Choice>(choices: readonly T[]) =>
	choices.map((choice) => ({
		label: choice.label,
		description: choice.description,
		detail: choice.detail,
		picked: choice.picked,
		kind: choice.heading ? vscode.QuickPickItemKind.Separator : vscode.QuickPickItemKind.Default,
		choice,
	}));

export const notices: Notices = {
	tell: async (text, ...buttons) => vscode.window.showInformationMessage(text, ...buttons),
	warn: async (text, ...buttons) => vscode.window.showWarningMessage(text, ...buttons),
	fail: async (text, ...buttons) => vscode.window.showErrorMessage(text, ...buttons),
	confirm: async ({ text, detail, warning }, ...buttons) => (warning ? vscode.window.showWarningMessage : vscode.window.showInformationMessage)(text, { modal: true, detail }, ...buttons),
	hint: (text, ms) => vscode.window.setStatusBarMessage(text, ms),
	pick: async (choices, options = {}) => (await vscode.window.showQuickPick(rows(choices), optionsOf(options)))?.choice,
	pickMany: async (choices, options = {}) => (await vscode.window.showQuickPick(rows(choices), { ...optionsOf(options), canPickMany: true }))?.map(({ choice }) => choice),
	line: async ({ title, prompt, value, hint, problem }) => vscode.window.showInputBox({ title, prompt, value, placeHolder: hint, validateInput: problem }),
	during: async ({ title, cancellable, quiet }, run) =>
		vscode.window.withProgress({ location: quiet ? vscode.ProgressLocation.Window : vscode.ProgressLocation.Notification, title, cancellable }, (progress, token) =>
			run({
				report: (message, increment) => progress.report({ message, increment }),
				get cancelled() {
					return token.isCancellationRequested;
				},
				onCancel: (listener) => token.onCancellationRequested(() => listener()),
			}),
		),
	status: (action) => {
		// On the right, beside the language of the file: it is about the file in front.
		const item = vscode.window.createStatusBarItem('strdltn.status', vscode.StatusBarAlignment.Right, 101);
		item.name = 'strdltn';
		item.command = action;
		return {
			show: ({ text, hint, bad }) => {
				item.text = text;
				item.tooltip = hint;
				item.backgroundColor = bad ? new vscode.ThemeColor('statusBarItem.errorBackground') : undefined;
				item.show();
			},
			hide: () => item.hide(),
			dispose: () => item.dispose(),
		};
	},
};
