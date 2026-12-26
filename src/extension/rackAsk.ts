// What the Rack waits for somebody to do before it writes: a knob or a pad moved on the MIDI controller (map mode), or a
// drum machine picked from a list.
import * as vscode from 'vscode';
import type { Edits } from '../shared/chains';
import { drumMachinesWith, bankEdits } from '../shared/generator';
import { padsEdits } from '../shared/padMap';
import type { DrumPart } from '../shared/rack/drums';
import { rackMapEdits } from '../shared/rackMap';
import { lf } from '../shared/sync';
import type { RackActions, RackWrite } from './rack';

/** How long map mode waits for a knob or a pad on the MIDI controller. */
const LEARN_MS = 10_000;

export interface RackAskHost {
	write(document: vscode.TextDocument, text: string, action: string, result: Edits): Promise<RackWrite>;
	/** The page gets its state again: a knob or pad that waited stops waiting. */
	send(): void;
}

export class RackAsk {
	constructor(
		private readonly actions: RackActions,
		private readonly host: RackAskHost,
	) {}

	/** Map mode: waits for a CC (10 s), then pins and maps the knob in one edit. */
	async map(document: vscode.TextDocument, chain: number, card: string, param: string): Promise<RackWrite | undefined> {
		const waiting = vscode.window.setStatusBarMessage('$(loading~spin) strdltn: move a knob on your MIDI controller (10 s)', 11000);
		const cc = await this.actions.midi.captureCC(LEARN_MS);
		if (cc === 'cancelled') {
			// Another learn took over or map mode ended: no message of ours, the page only gets its state again.
			waiting.dispose();
			return void this.host.send();
		}
		if (cc === 'noMidi' || cc === undefined) {
			vscode.window.setStatusBarMessage(`strdltn: ${cc === 'noMidi' ? 'no MIDI here: knobs need MIDI support, on desktop VS Code' : 'no knob moved: nothing mapped'}`, 5000);
			this.host.send();
			return undefined;
		}
		const text = lf(document.getText());
		return this.host.write(document, text, `map ${card}.${param} cc ${cc}`, rackMapEdits(text, chain, card, param, cc, this.actions.signatures()));
	}

	/** Map mode on a pad: waits for a note on of REC IN (10 s), then writes `// @pads <sound>=<note>` above the part. */
	async mapPad(document: vscode.TextDocument, chain: number, sound: string): Promise<RackWrite | undefined> {
		const waiting = vscode.window.setStatusBarMessage(`$(loading~spin) strdltn: play the pad for ${sound} on your MIDI controller (10 s)`, LEARN_MS + 1000);
		const note = await this.actions.midi.captureNote(LEARN_MS, this.actions.machine.recordInput.value);
		waiting.dispose();
		if (note === 'cancelled') return void this.host.send();
		if (note === 'noMidi' || note === undefined) {
			vscode.window.setStatusBarMessage(`strdltn: ${note === 'noMidi' ? 'no MIDI here: pads need MIDI support, on desktop VS Code' : 'no note played: nothing mapped'}`, 5000);
			return void this.host.send();
		}
		const text = lf(document.getText());
		return this.host.write(document, text, `pad ${sound} note ${note}`, padsEdits(text, chain, sound, note));
	}

	/** The drum machine of a drum part, picked from those that have all its sounds. */
	async pickBank(document: vscode.TextDocument, chain: number, drums: DrumPart | undefined): Promise<RackWrite | undefined> {
		const drumRack = drums?.drumRack;
		if (!drumRack) return undefined;
		const machines = drumMachinesWith(this.actions.catalog(), drumRack.sounds);
		if (!machines.length) {
			void vscode.window.showInformationMessage(`strdltn: no drum machine in the sound list has all of ${drumRack.sounds.join(', ')}.`);
			return undefined;
		}
		const picked = await vscode.window.showQuickPick(
			machines.map((label) => ({ label, ...(label === drumRack.bank ? { description: 'now' } : {}) })),
			{ placeHolder: `Drum machine for ${drumRack.sounds.join(', ')}` },
		);
		if (!picked || picked.label === drumRack.bank) return undefined;
		const text = lf(document.getText());
		return this.host.write(document, text, `bank ${picked.label}`, bankEdits(text, chain, picked.label));
	}
}
