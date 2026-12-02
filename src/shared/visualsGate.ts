// When the visuals of a song draw in its engine page: the painters and the highlight on our frame loop
// (src/webview/drawClock.ts), Hydra behind its frame gate (src/webview/frameGate.ts).

export interface VisualsState {
	/** The song plays. */
	playing: boolean;
	/** The code and its canvas can be seen: not covered by the Arrangement or the Session. */
	codeShown: boolean;
}

export interface VisualsGate {
	/** The frame loop of the painters and the highlight runs. */
	painters: boolean;
	/** Hydra's render loop runs. */
	hydra: boolean;
}

/**
 * Nothing draws under the Arrangement or the Session, and Hydra rests while the song is stopped: it would render the
 * same picture on every frame. The painters end on Stop by themselves (their loops are stopped), so a stopped song
 * with the code shown still lets the loop run for a picture that is asked for, such as a first frame.
 */
export function visualsGate(state: VisualsState): VisualsGate {
	return { painters: state.codeShown, hydra: state.codeShown && state.playing };
}
