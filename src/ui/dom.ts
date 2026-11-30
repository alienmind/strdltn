// What every page of the extension needs to build its DOM and talk to the host. Code in src/ui/ runs in a webview
// page and is shared by pages; logic without the DOM goes in src/shared/ instead.

/** The object `acquireVsCodeApi` returns, with the page's message type. */
export interface VsCodeApi<Message> {
	postMessage(message: Message): void;
	getState(): unknown;
	setState(state: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi<unknown>;

let api: VsCodeApi<unknown> | undefined;

/**
 * The page's VS Code API. VS Code throws on a second call of `acquireVsCodeApi` in one page, so every module of a page
 * that needs it gets this one object.
 */
export function vscodeApi<Message>(): VsCodeApi<Message> {
	api ??= acquireVsCodeApi();
	return api as VsCodeApi<Message>;
}

/** An HTML element with an optional class and text. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

const SVG = 'http://www.w3.org/2000/svg';

/** An SVG element with its attributes. */
export function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
	const node = document.createElementNS(SVG, tag);
	for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
	return node;
}
