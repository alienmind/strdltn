// The Linux part of `strdltn: Performance check` (src/extension/performanceCheck.ts): the facts of the machine and
// what would help (src/shared/linuxAdvice.ts), the action buttons of the check's dialog, a row of the Welcome tab and
// one notification per window after the first song played. Commands that need root are only shown and copied: the user
// runs them. The power profile and PipeWire's buffer change the whole desktop, so they run only on a click, are logged,
// and are offered for undo, also in a later window, until the user keeps them.
import * as vscode from 'vscode';
import { latencyLabel, latencyOf, LATENCY_SETTING } from '../shared/latency';
import { type LinuxAction, type LinuxAdvice, type LinuxFacts, linuxAdvice } from '../shared/linuxAdvice';
import { copyText } from '../shared/linuxSetup';
import { type AudioThread, HIGH_PRIORITY_SETTING } from './audioThread';
import { gatherLinuxFacts } from './linuxGather';
import { run, which } from './linuxSystem';
import { LinuxThreads } from './linuxThreads';

const DONT_ASK_KEY = 'strdltn.linuxPerformance.dontAsk';
/** The desktop-wide changes strdltn made on a click, with their undo, until the user undoes or keeps them. */
const APPLIED_KEY = 'strdltn.linuxPerformance.applied';

/** The performance check's dialog and its Copy, which the notification offers. */
export interface CheckDialog {
	show(): Promise<void>;
	copy(): Promise<void>;
}

type ToolAction = Extract<LinuxAction, { run: unknown }>;
interface Applied {
	id: ToolAction['id'];
	label: string;
	undo: [string, string[]];
}

export class LinuxPerformance implements vscode.Disposable {
	private readonly threads = new LinuxThreads();
	private last: { facts: LinuxFacts; advice: LinuxAdvice } | undefined;
	private asked = false;
	private readonly listeners: vscode.Disposable[];
	private readonly changed = new vscode.EventEmitter<void>();
	/** A new report: the Welcome tab shows its state again. */
	readonly onChanged = this.changed.event;

	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly output: vscode.OutputChannel,
		private readonly audioThread: AudioThread,
		private readonly check: CheckDialog,
	) {
		this.listeners = [audioThread.onLooked(() => void this.afterPlay().catch((error: unknown) => this.output.appendLine(`linux: the report failed (${String(error)})`)))];
	}

	/** At activation: the first report for the Welcome tab, and the reminder of a change still in effect. */
	start(): void {
		void this.gather()
			.then(() => this.remindApplied())
			.catch((error: unknown) => this.output.appendLine(`linux: the report failed (${String(error)})`));
	}

	/** For the Welcome tab: the state and one sentence, or undefined before the first report. */
	welcome(): { state: string; summary: string } | undefined {
		return this.last && { state: this.last.advice.state, summary: this.last.advice.summary };
	}

	/** The desktop-wide changes made on a click and not undone, for Diagnostics and the check's Copy. */
	appliedLines(): string[] {
		return this.applied().map((entry) => `changed by strdltn on a click, not undone yet: ${entry.label} (undo: ${[entry.undo[0], ...entry.undo[1]].join(' ')})`);
	}

	/** The facts of the machine now, with their advice. */
	async gather(): Promise<{ facts: LinuxFacts; advice: LinuxAdvice }> {
		const config = vscode.workspace.getConfiguration();
		const raised = this.audioThread.state();
		const facts = await gatherLinuxFacts(this.threads, {
			enabled: config.get<boolean>(HIGH_PRIORITY_SETTING, true),
			latency: latencyLabel(latencyOf(config.get(LATENCY_SETTING))),
			missed: this.audioThread.notFound(),
			...(raised.length ? { raised: { audio: raised.filter((t) => t.kind === 'audio').length, main: raised.filter((t) => t.kind === 'main').length } } : {}),
		});
		this.last = { facts, advice: linuxAdvice(facts) };
		this.changed.fire();
		return this.last;
	}

	/** The buttons of the check's dialog: the root commands to copy, each action not applied yet, and each undo. */
	buttons(advice: LinuxAdvice): string[] {
		return [...(advice.root.length ? ['Copy commands'] : []), ...this.pending(advice).map((a) => a.label), ...this.applied().map((a) => `Undo: ${a.label}`)];
	}

	/** What each action button does, for the dialog: they change the whole desktop. */
	buttonLines(advice: LinuxAdvice): string[] {
		return this.pending(advice).map((a) => `Button "${a.label}": ${a.what}`);
	}

	/** Runs the button the user chose in the check's dialog; nothing for a button that is not one of these. */
	async choose(advice: LinuxAdvice, chosen: string | undefined): Promise<void> {
		if (chosen === 'Copy commands') {
			await vscode.env.clipboard.writeText(copyText(advice.root));
			void vscode.window.showInformationMessage('strdltn: the commands are in the clipboard. Paste them into a terminal; each one asks for your password.');
		}
		const action = this.pending(advice).find((a) => a.label === chosen);
		if (action) await this.apply(action);
		const undo = this.applied().find((a) => `Undo: ${a.label}` === chosen);
		if (undo) await this.undo(undo);
	}

	dispose(): void {
		for (const listener of this.listeners) listener.dispose();
		this.changed.dispose();
	}

	private pending(advice: LinuxAdvice): LinuxAction[] {
		const applied = this.applied();
		return advice.actions.filter((a) => !applied.some((x) => x.id === a.id));
	}

	/** After the first song of this window played: one notification when something would help. */
	private async afterPlay(): Promise<void> {
		if (this.asked || this.context.globalState.get<boolean>(DONT_ASK_KEY)) return;
		this.asked = true;
		const { advice } = await this.gather();
		this.output.appendLine(`linux: ${advice.state}; ${advice.summary}`);
		if (!advice.notify) return;
		const chosen = await vscode.window.showInformationMessage(advice.summary, 'Show details', 'Copy', "Don't ask again");
		if (chosen === 'Show details') await this.check.show();
		if (chosen === 'Copy') await this.check.copy();
		if (chosen === "Don't ask again") await this.context.globalState.update(DONT_ASK_KEY, true);
	}

	private async apply(action: LinuxAction): Promise<void> {
		if (action.id === 'latency') {
			await vscode.workspace.getConfiguration().update(LATENCY_SETTING, action.value, vscode.ConfigurationTarget.Global);
			void vscode.window.showInformationMessage('strdltn: strdltn.engine.latency is playback. It applies to song tabs opened from now on.');
			return;
		}
		if (!(await this.runLogged(action.run))) return;
		await this.context.globalState.update(APPLIED_KEY, [...this.applied().filter((a) => a.id !== action.id), { id: action.id, label: action.label, undo: action.undo }]);
		const chosen = await vscode.window.showInformationMessage(`strdltn: done, ${action.label}. It stays until you undo it${action.id === 'quantum' ? ' or PipeWire restarts' : ''}.`, 'Undo');
		if (chosen === 'Undo') await this.undo({ id: action.id, label: action.label, undo: action.undo });
	}

	private async undo(entry: Applied): Promise<void> {
		if (await this.runLogged(entry.undo)) void vscode.window.showInformationMessage(`strdltn: undone, ${entry.label}.`);
		await this.forget(entry.id);
	}

	/** Runs a tool with execFile and logs the line and its outcome. */
	private async runLogged([tool, args]: [string, string[]]): Promise<boolean> {
		const line = [tool, ...args].join(' ');
		try {
			await run((await which(tool)) ?? tool, args);
			this.output.appendLine(`linux: ran ${line}`);
			return true;
		} catch (error) {
			this.output.appendLine(`linux: ${line} failed: ${(error as Error).message}`);
			void vscode.window.showErrorMessage(`strdltn: ${line} failed: ${(error as Error).message}`);
			return false;
		}
	}

	/** A change made in an earlier window and not undone: the user is told once a window, and keeps or undoes it. */
	private async remindApplied(): Promise<void> {
		await Promise.all(
			this.applied().map(async (entry) => {
				const chosen = await vscode.window.showInformationMessage(`strdltn changed this on a click earlier and it may still be in effect: ${entry.label}.`, 'Undo', 'Keep');
				if (chosen === 'Undo') await this.undo(entry);
				if (chosen === 'Keep') await this.forget(entry.id);
			}),
		);
	}

	private applied(): Applied[] {
		const value = this.context.globalState.get<unknown>(APPLIED_KEY);
		return Array.isArray(value) ? value.filter(isApplied) : [];
	}

	private async forget(id: Applied['id']): Promise<void> {
		await this.context.globalState.update(APPLIED_KEY, this.applied().filter((a) => a.id !== id));
	}
}

/** An entry of globalState, checked: the store is data from an older version too. */
function isApplied(value: unknown): value is Applied {
	if (typeof value !== 'object' || value === null) return false;
	const { id, label, undo } = value as Record<string, unknown>;
	return (id === 'power' || id === 'quantum') && typeof label === 'string' && Array.isArray(undo) && typeof undo[0] === 'string' && Array.isArray(undo[1]) && undo[1].every((a: unknown) => typeof a === 'string');
}
