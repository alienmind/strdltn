// The one way the extension downloads a third-party binary: a modal warning that names what comes from where,
// and nothing happens without the user's click on Download. The extension ships no third-party binaries.
import { createHash } from 'node:crypto';
import * as vscode from 'vscode';

export interface DownloadOffer {
	/** What it is, for the warning's title: "MIDI support (@julusian/midi 3.9.0)". */
	what: string;
	/** Who made it and under which license: "Julian Waller and contributors, MIT license". */
	origin: string;
	url: string;
	/** The folder it will be kept in, shown to the user. */
	storeDir: string;
	/** The `sha512-<base64>` the download must match, when known before the download. */
	integrity?: string;
}

/** The text of the warning, so the docs and a test can quote it exactly. */
export function consentDetail(offer: DownloadOffer): string {
	return [
		`strdltn will download external content that is not part of the extension:`,
		``,
		`${offer.what}`,
		`by ${offer.origin}`,
		``,
		`From: ${offer.url}`,
		`Kept in: ${offer.storeDir}`,
		``,
		`It is a native program that runs on this computer. Accept only if you trust that URL.`,
	].join('\n');
}

/**
 * Asks, then downloads. Undefined when the user cancels or the download fails (the user is told why).
 * The bytes are checked against `integrity` when it is given, and are never empty.
 */
export async function askAndDownload(offer: DownloadOffer, output: vscode.OutputChannel): Promise<Uint8Array | undefined> {
	const choice = await vscode.window.showWarningMessage(`Download ${offer.what}?`, { modal: true, detail: consentDetail(offer) }, 'Download');
	if (choice !== 'Download') {
		output.appendLine(`[download] cancelled: ${offer.url}`);
		return undefined;
	}
	output.appendLine(`[download] accepted: ${offer.url} -> ${offer.storeDir}`);
	try {
		return await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Downloading ${offer.what}...` }, () => fetchChecked(offer));
	} catch (error) {
		output.appendLine(`[download] failed: ${offer.url}: ${(error as Error).message}`);
		void vscode.window.showErrorMessage(`strdltn: could not download ${offer.what}: ${(error as Error).message}`);
		return undefined;
	}
}

async function fetchChecked(offer: DownloadOffer): Promise<Uint8Array> {
	const response = await fetch(offer.url, { headers: { 'User-Agent': 'strdltn (VS Code extension)' } });
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	const bytes = new Uint8Array(await response.arrayBuffer());
	if (!bytes.length) throw new Error('the download is empty');
	if (offer.integrity) {
		const [algorithm, expected] = offer.integrity.split(/-(.*)/s);
		const got = createHash(algorithm).update(bytes).digest('base64');
		if (got !== expected) throw new Error(`the checksum does not match (${algorithm})`);
	}
	return bytes;
}
