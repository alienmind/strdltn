// What is wrong in the code, underlined at its place: the syntax a moment after the typing stops, and after an
// evaluation the functions and sounds that nothing answers to, with the name that was probably meant.
import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';
import * as strudelCore from '@strudel/core';
import * as strudelWebaudio from '@strudel/webaudio';
import { parseSong } from '../shared/ast';
import { type ExplainedError, explainError } from '../shared/errorWords';
import { didYouMean } from '../shared/nearest';
import { songNames } from '../shared/songNames';
import { type KnownWords, type SongProblem, unknownWords } from '../shared/songWords';
import './songProblems.css';

const TYPING_MS = 300;
/** The default packs alone hold far more. Below it they are still on their way, or there is no network. */
const PACKS_LOADED = 200;

const show = StateEffect.define<readonly SongProblem[]>();
const marks = (problems: readonly SongProblem[], length: number): DecorationSet =>
	Decoration.set(
		problems.flatMap(({ from, to, message }) => (from < to && to <= length ? [Decoration.mark({ class: 'song-problem', attributes: { title: message } }).range(from, to)] : [])),
		true,
	);
const shown = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update: (value, tr) => tr.effects.reduce((now, effect) => (effect.is(show) ? marks(effect.value, tr.state.doc.length) : now), value.map(tr.changes)),
	provide: (field) => EditorView.decorations.from(field),
});

/** The names a song can use, without the marks upstream keeps for itself. */
const named = (from: object): string[] => Object.keys(from).filter((name) => name.length > 1 && !name.startsWith('_'));

function known(): KnownWords {
	const pattern = strudelCore.Pattern.prototype as object;
	const sounds = strudelWebaudio.soundMap.get() as Record<string, unknown>;
	const loaded = Object.keys(sounds).length >= PACKS_LOADED;
	return {
		name: (name) => name in globalThis || name === 'undefined',
		method: (name) => name in pattern || name in String.prototype || name in Array.prototype || name in Function.prototype || name in Promise.prototype,
		sound: (name) => !loaded || name.toLowerCase() in sounds,
		names: named(strudelCore).filter((name) => name in globalThis),
		methods: named(pattern),
		sounds: Object.keys(sounds),
	};
}

/** The parser's words for an error of the code, with the name that was meant when one is missing. */
export function explained(code: string, error: Error & { pos?: unknown }): ExplainedError {
	const found = explainError(code, error);
	const { names, methods } = known();
	const name = /^([A-Za-z_$][\w$]*) is not defined$/.exec(found.message)?.[1];
	if (name) return { ...found, message: found.message + didYouMean(name, [...songNames(code).map((own) => own.name), ...names]) };
	const method = /\.([A-Za-z_$][\w$]*) is not a function$/.exec(found.message)?.[1];
	return method ? { ...found, message: found.message + didYouMean(method, methods) } : found;
}

function syntaxProblem(code: string): SongProblem[] {
	try {
		parseSong(code);
		return [];
	} catch (error) {
		const { message, place } = explainError(code, error as Error);
		return place ? [{ ...place, message }] : [];
	}
}

export class SongProblems {
	private timer: ReturnType<typeof setTimeout> | undefined;
	private evaluatedCode: string | undefined;

	constructor(private readonly editor: () => EditorView | undefined) {}

	extension(): Extension {
		return [
			shown,
			EditorView.updateListener.of(({ docChanged }) => {
				if (!docChanged) return;
				clearTimeout(this.timer);
				this.timer = setTimeout(() => this.look(), TYPING_MS);
			}),
		];
	}

	/** After an evaluation, also one that failed: a missing name is why most of them do. */
	evaluated(code: string): void {
		this.evaluatedCode = code;
		this.look();
	}

	/** A pack arrived: its sounds are known from now on. */
	soundsChanged(): void {
		if (this.evaluatedCode !== undefined) this.look();
	}

	private look(): void {
		clearTimeout(this.timer);
		const view = this.editor();
		if (!view) return;
		const code = view.state.doc.toString();
		// A name is unknown until the song has run: `register()` makes functions, `samples()` brings sounds.
		const problems = syntaxProblem(code);
		if (!problems.length && code === this.evaluatedCode) problems.push(...unknownWords(code, known()));
		if (problems.length || view.state.field(shown, false)?.size) view.dispatch({ effects: show.of(problems) });
	}
}
