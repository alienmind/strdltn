// What the inline widgets of the Strudel editor (`._scope()`, `._pianoroll()`...) show while "Visuals in editor"
// (`strdltn.visuals.inEditor`) is off. Nothing draws on them then, and an empty box under a part looks like a scope that
// does not work: each one says that the visuals are off, and a click on it turns them on.
import { writeNote } from './silentScopes';

const NOTE = 'visuals are off - click to show them';
const WIDGETS = '.cm-content canvas';
/** On the page's body while the visuals are off: page.css hides the full-page canvases, which keep their last picture. */
const OFF = 'visuals-off';

export class VisualsNote {
	private wanted = true;

	/** `editor`: the editor's element, once there is one. `turnOn`: a widget was clicked while the visuals are off. */
	constructor(
		private readonly editor: () => HTMLElement | undefined,
		private readonly turnOn: () => void,
	) {
		document.addEventListener('click', (event) => {
			const target = event.target as Element | null;
			if (!this.wanted && target?.matches(WIDGETS) && this.editor()?.contains(target)) this.turnOn();
		});
	}

	setWanted(wanted: boolean): void {
		this.wanted = wanted;
		document.body.classList.toggle(OFF, !wanted);
		this.show();
	}

	/** After an evaluation too: it sizes every widget's canvas again, which clears it, and puts new ones in the editor. */
	show(): void {
		requestAnimationFrame(() => {
			for (const canvas of this.editor()?.querySelectorAll<HTMLCanvasElement>(WIDGETS) ?? []) {
				canvas.title = this.wanted ? '' : 'Turns on "Visuals in editor" (setting strdltn.visuals.inEditor)';
				const ctx = this.wanted ? null : canvas.getContext('2d');
				if (ctx) writeNote(ctx, NOTE);
			}
		});
	}
}
