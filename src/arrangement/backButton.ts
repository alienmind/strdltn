// Back to Arrangement, as in Live: lit while a launched scene stays or a part plays a clip launched by hand. A press lets
// the song play on from where it is.
import { el } from '../ui/dom.ts';
import './backButton.css';

export class BackButton {
	readonly root = el('button', 'back-to-song');
	private readonly scene: HTMLElement;

	constructor(press: () => void) {
		this.root.append(el('span', 'sign', '\u21a9'), el('span', 'text', 'Back to Arrangement'));
		this.scene = this.root.appendChild(el('span', 'scene-name'));
		this.root.hidden = true;
		this.root.addEventListener('click', press);
	}

	/** `scene`: the name of the scene that plays again and again. */
	show(on: boolean, scene: string | undefined): void {
		this.root.hidden = !on;
		this.scene.textContent = scene ?? '';
		this.root.title = scene ? `${scene} plays again and again. Click: the song plays on from here` : 'Some parts play clips launched by hand. Click: every part follows the song again';
		this.root.setAttribute('aria-label', this.root.title);
	}
}
