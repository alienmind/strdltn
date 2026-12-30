import * as vscode from 'vscode';
import type { Log } from '../model/model';

export function openLog(name: string): Log {
	const channel = vscode.window.createOutputChannel(name);
	return { line: (text) => channel.appendLine(text), show: () => channel.show(true), dispose: () => channel.dispose() };
}
