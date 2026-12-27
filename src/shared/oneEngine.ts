// One song plays in one engine at a time (in webview mode, where each Strudel editor tab and the stage of VS Code's text
// editor run an engine of their own). The pure decisions of src/extension/oneEngine.ts: who stops when an engine starts,
// whom Stop reaches, and which stage has lost its song's last tab.

/** An engine as these decisions see it: the song it holds (its uri) and whether its scheduler runs. */
export interface EngineSeat<Id> {
	id: Id;
	song: string;
	started: boolean;
	/** When its tab was last the active one, ms. */
	lastActiveAt?: number;
}

/** The engines to stop because `starter` plays its song now: every other engine that plays the same song. */
export function rivalsOf<Id>(engines: readonly EngineSeat<Id>[], starter: Id): Id[] {
	const song = engines.find((e) => e.id === starter)?.song;
	if (song === undefined) return [];
	return engines.filter((e) => e.id !== starter && e.song === song && e.started).map((e) => e.id);
}

/**
 * The engines Stop (the key, the title button) reaches: every engine that plays the song in front. With nothing of it
 * playing, every engine of the song that plays where the user was last, so the key always ends a sound you hear. With
 * nothing playing at all, the engines of the song in front, which stops a song that is still starting.
 */
export function stopTargets<Id>(engines: readonly EngineSeat<Id>[], front: string | undefined): Id[] {
	const of = (song: string | undefined) => engines.filter((e) => e.song === song);
	const playing = of(front).filter((e) => e.started);
	if (playing.length) return playing.map((e) => e.id);
	const elsewhere = engines.filter((e) => e.started).sort((a, b) => (b.lastActiveAt ?? 0) - (a.lastActiveAt ?? 0))[0];
	if (elsewhere) return of(elsewhere.song).filter((e) => e.started).map((e) => e.id);
	return of(front).map((e) => e.id);
}

/** The stages whose song is in no tab any more: the stage plays VS Code's text editor of a song, which was closed. */
export function stagesWithoutTab<Id>(stages: readonly { id: Id; song: string }[], songsInTabs: ReadonlySet<string>): Id[] {
	return stages.filter((s) => !songsInTabs.has(s.song)).map((s) => s.id);
}
