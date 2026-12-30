// The picture under the name of a tall row: a firmware's screen, a plugin's window.
import type { CatalogItem } from '../shared/catalog.ts';
import { el } from '../ui/dom.ts';

/** The rows with a picture: firmwares and plugins. */
export const hasPicture = (item: CatalogItem): boolean => item.kind === 'firmware' || item.kind === 'plugin';

/** The badge at the top left (its class picks the color), and what stands there without a picture. */
function badgeOf(item: CatalogItem): { kind: string; label: string; empty: string } {
	if (item.kind === 'plugin') return { kind: 'webclap', label: 'WebCLAP', empty: 'No picture' };
	const kind = item.runtime ?? 'vibe';
	if (item.externalUrl) return { kind, label: 'EXT', empty: item.repo ?? 'External' };
	if (kind === 'hardware') return { kind, label: 'MIDI', empty: 'FM-1 MIDI' };
	return kind === 'fwsc' ? { kind, label: 'FWSC', empty: 'FM-1 .fwsc' } : { kind, label: 'WASM', empty: 'No preview yet' };
}

/** Centered in the row. `sayAvailable`: not when the tree's Available is picked, which says it already. */
export function rowPicture(node: HTMLElement, item: CatalogItem, sayAvailable: boolean): void {
	const badge = badgeOf(item);
	node.classList.add('tall');
	const picture = node.appendChild(el('div', 'picture'));
	if (item.image) {
		const image = picture.appendChild(el('img'));
		image.src = item.image;
		image.alt = `The screen of ${item.label}`;
		image.draggable = false;
	} else picture.appendChild(el('span', '', badge.empty));
	picture.appendChild(el('span', `badge runtime runtime-${badge.kind}`, badge.label));
	if (item.available && sayAvailable) picture.appendChild(el('span', 'badge', 'Available'));
}
