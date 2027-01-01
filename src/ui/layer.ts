// Something opened over a view: a menu, a dialog, the window of a clip. On a phone Back closes it, and the page that holds the
// views knows how (src/web/back.ts). In VS Code nobody listens.

export const LAYER = 'strdltn-layer';

export interface Layer {
	/** Closes it. False when it was not in sight any more. */
	close(): boolean | void;
	/** Set by the page that listens: it went, however it did. */
	gone?: () => void;
}

/** The function it gives back is called when the layer goes, also when Back closed it. */
export function layerOpened(close: Layer['close']): () => void {
	const layer: Layer = { close };
	document.dispatchEvent(new CustomEvent(LAYER, { detail: layer }));
	return () => layer.gone?.();
}
