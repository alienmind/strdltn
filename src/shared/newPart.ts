// Where an insert of the Browser goes. Inside a part it types at the cursor, where an argument can
// stand. Anywhere else, in the header, on a comment or behind a finished call, a sound typed at the cursor would spoil that line and not play: it gets a part of its own.
import { readChains } from './chains.ts';
import { chooseInsertEdits, type InsertArgument, type InsertEdit, insideString } from './context.ts';
import { uniqueLabel } from './drop.ts';

export interface InsertPlan {
	edits: InsertEdit[];
	/** The label of the part it made: `$cowbell`. */
	part?: string;
}

export interface Inserted {
	text: string;
	/** Typed instead when the cursor is in a string. */
	bare?: string;
	argument?: InsertArgument;
	bank?: string;
	/** The Arrangement or the Session is in front of the code: nobody sees where the cursor is. */
	covered?: boolean;
}

/** Code that sounds by itself and has no label yet. */
const SOUND = /^\s*(?:s|sound|note|n|freq)\s*\(/;
/** Lines that stand alone: a labelled part, a comment, a constant, the tempo or the samples. */
const STATEMENT = /^\s*(?:[\w$]+\s*:(?!:)|\/\/|(?:const|let)\s|(?:setcpm|setcps|samples|firmware|midimaps)\s*\()/;

/** What stands before a place where a sound can be typed: behind `s("bd")` it would only break the chain. */
const OPEN = /[([{,:=?+\-*/&|!<>]$/;

export function insertPlan(code: string, from: number, to: number, { text, bare, argument, bank, covered }: Inserted): InsertPlan {
	const here = (): InsertPlan => ({ edits: chooseInsertEdits(code, from, to, text, bare, argument, bank) });
	const sounds = SOUND.test(text);
	const alone = sounds || STATEMENT.test(text);
	if (!alone || (!covered && (from !== to || insideString(code, from)))) return here();
	const model = readChains(code);
	const inPart = !covered && !('error' in model) && OPEN.test(code.slice(0, from).trimEnd()) && model.chains.some((chain) => chain.from < from && from < chain.to);
	// Code half typed cannot say where its parts are: only a comment is surely none.
	if (sounds && !covered && (inPart || ('error' in model && !onComment(code, from)))) return here();
	const part = sounds ? uniqueLabel(bare?.split(':')[0] || 'part', code) : undefined;
	const line = `${part ? `${part}: ` : ''}${text.trim()}`;
	const [start, stop] = lineAround(code, from);
	if (!covered && !inPart && !code.slice(start, stop).trim()) return { edits: [{ from: start, to: stop, insert: line }], part };
	const last = code.trimEnd().length;
	const end: InsertEdit = { from: last, to: code.length, insert: `${last ? '\n\n' : ''}${line}\n` };
	// A song without labels plays its last expression, and only the labelled ones once there is a label.
	const unlabelled = part && !('error' in model) ? model.chains.find((chain) => chain.bare) : undefined;
	return { edits: [...(unlabelled ? [{ from: unlabelled.from, to: unlabelled.from, insert: '$: ' }] : []), end], part };
}

function lineAround(code: string, at: number): [start: number, end: number] {
	const end = code.indexOf('\n', at);
	return [code.lastIndexOf('\n', at - 1) + 1, end < 0 ? code.length : end];
}

function onComment(code: string, at: number): boolean {
	const [start, end] = lineAround(code, at);
	return /^\s*(?:\/\/|\/\*|\*|$)/.test(code.slice(start, end));
}
