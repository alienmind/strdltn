// Something opened over a view: a menu, a page of the web editor, the window of a clip. Back closes it, and the web page that
// holds the views knows how (src/web/back.ts) and says in its place line which one is open. In VS Code nobody listens.

export const LAYER = 'strdltn-layer';
/** The name of an open layer changed. */
export const LAYER_NAMED = 'strdltn-layer-named';

export interface LayerPlace {
	/** What the place line calls it. Without a name it is not a place: a menu. */
	title?: () => string;
	/** The part of the page it lies over, when that is not the one in sight. */
	over?: 'song' | 'browser';
}

export interface Layer extends LayerPlace {
	/** Closes it. False when it was not in sight any more. */
	close(): boolean | void;
	/** Set by the page that listens: it went, however it did. */
	gone?: () => void;
}

/** The function it gives back is called when the layer goes, also when Back closed it. */
export function layerOpened(close: Layer['close'], place: LayerPlace = {}): () => void {
	const layer: Layer = { close, ...place };
	document.dispatchEvent(new CustomEvent(LAYER, { detail: layer }));
	return () => layer.gone?.();
}

export const layerNamed = (): boolean => document.dispatchEvent(new Event(LAYER_NAMED));
