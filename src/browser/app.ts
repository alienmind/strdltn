// What the parts of the Browser's page know of each other. page.ts makes them and is the App.
import type { FromBrowser } from '../shared/browser.ts';
import type { CatalogItem } from '../shared/catalog.ts';
import type { PlaceRow } from '../shared/places.ts';
import type { List } from './list.ts';
import type { Listening } from './listening.ts';
import type { Model } from './model.ts';

export type ItemRow = { type: 'item'; item: CatalogItem } | { type: 'variation'; item: CatalogItem; index: number };
export type Row = { type: 'place'; place: PlaceRow } | ItemRow;

export const rowKey = (row: Row): string => (row.type === 'place' ? `p:${row.place.key}` : row.type === 'item' ? row.item.id : `${row.item.id}#${row.index}`);
export const variationOf = (row: ItemRow): number | undefined => (row.type === 'variation' ? row.index : undefined);

export interface App {
	readonly model: Model;
	readonly list: List;
	readonly sound: Listening;
	post(message: FromBrowser): void;
	/** Draws what the model says again; the list stays where it is. */
	draw(): void;
	focusSearch(): void;
	/** Opens the import of a sample pack, which asks for the files. */
	importPack(): void;
	/** The menu of a row, at the pointer or under its button. */
	menu(row: Row, at: { clientX: number; clientY: number }): void;
}
