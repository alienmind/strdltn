// The one way the extension downloads a third-party binary: a modal warning that names what comes from where,
// and nothing happens without the user's click on Download. The binaries the extension ships are in dist/native/
// (src/shared/nativeBinaries.ts); fm1-live is somebody else's release, so it is this download.
import { createHash } from 'node:crypto';
import * as vscode from 'vscode';
import { consentDetail, type DownloadOffer } from '../shared/download';

export { consentDetail, type DownloadOffer };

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
		const [algorithm = '', expected] = offer.integrity.split(/-(.*)/s);
		const got = createHash(algorithm).update(bytes).digest('base64');
		if (got !== expected) throw new Error(`the checksum does not match (${algorithm})`);
	}
	return bytes;
}
