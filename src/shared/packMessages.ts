// What the Browser's page and its host say to each other while a sample pack is imported. The page has the files and the
// host the samples folder: the page asks, one question at a time, and each question gets an answer with its `id`.
import { type Checks, isBytes, isIndex, isText, listOf } from './messageCheck.ts';
import type { PackFile } from './packImport.ts';

export type PackQuestion =
	/** What the pack has already. The files with one of these sizes come with their hash. */
	| { type: 'packLook'; pack: string; sizes: number[] }
	/** One file into the pack; `to` is its path from the samples folder. */
	| { type: 'packWrite'; pack: string; to: string; data: Uint8Array }
	/** All are written: the list of the folder is brought up to date, and the songs read it again. */
	| { type: 'packDone'; pack: string }
	/** The files of this import go away again. */
	| { type: 'packUndo' };
export type FromPackImport = PackQuestion & { id: number };

export interface PackAnswer {
	/** What went wrong, for the user to read. */
	error?: string;
	there?: PackFile[];
	/** The samples folder as the user reads it. */
	folder?: string;
}
export type ToPackImport =
	| { type: 'packAnswer'; id: number; answer: PackAnswer }
	/** The command `strdltn.importPack`: shows the import, which asks for the files. */
	| { type: 'packOpen' };

export const PACK_CHECKS: Checks = {
	packLook: { id: isIndex, pack: isText, sizes: listOf(isIndex) },
	packWrite: { id: isIndex, pack: isText, to: isText, data: isBytes },
	packDone: { id: isIndex, pack: isText },
	packUndo: { id: isIndex },
};
