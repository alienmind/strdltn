// The sign that the microphone is open, over whatever the page shows. A click on it closes the microphone.
import './micSign.css';
import { el } from '../ui/dom';

export class MicSign {
	private readonly root = el('button', 'mic-sign');

	constructor(close: () => void) {
		this.root.title = 'The microphone is open. Click to close it: the take is not kept';
		this.root.addEventListener('click', close);
	}

	show(input: string): void {
		this.root.textContent = `Microphone on${input ? `: ${input}` : ''}`;
		document.body.append(this.root);
	}

	hide(): void {
		this.root.remove();
	}
}
