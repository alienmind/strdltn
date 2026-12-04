// The text of the warning before a third-party binary is downloaded (src/extension/download.ts asks with it).
// Kept apart from the vscode code so a unit test can quote it exactly.

export interface DownloadOffer {
	/** What it is, for the warning's title: "the native FM-1 emulator (fm1-live 0.5.1)". */
	what: string;
	/** Who made it and under which license: "Joakim Eriksson (fm1-emu), MIT license". */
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
