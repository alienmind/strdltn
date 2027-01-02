// The virtual Push in a tab: a control surface with no hardware. The host plays it as it plays a real one; this page has the hand, the
// lights and the display. See "The virtual Push" in doc/ARCHITECTURE.md.
import './surface.css';
import type { ScreenView } from '../shared/controlSurface/screen/view.ts';
import type { FromVirtualSurface, Skin, SurfaceLights, ToVirtualSurface } from '../shared/virtualSurface.ts';
import { vscodeApi } from '../ui/dom.ts';
import { plainSkin } from './plainSkin.ts';
import { pushSkin } from './pushSkin.ts';
import type { MountedSkin, MountSkin } from './skin.ts';
import { Waves } from './waves.ts';

/** From the page that has this view: a place for the waves of the parts, or none while they are not in sight. */
interface WavesPlace {
	type: 'waves';
	into?: HTMLElement;
}

const MOUNT: Record<Skin, MountSkin> = { push: pushSkin, plain: plainSkin };

class SurfacePage {
	private shown?: MountedSkin;
	private lights?: SurfaceLights;
	private view?: ScreenView;
	private readonly waves = new Waves((column) => this.post({ type: 'pick', column }));

	constructor(
		private readonly root: HTMLElement,
		private readonly post: (message: FromVirtualSurface) => void,
	) {}

	hear(message: ToVirtualSurface | WavesPlace): void {
		switch (message.type) {
			case 'skin':
				return this.mount(message.skin);
			case 'lights':
				this.lights = message.lights;
				return this.shown?.lights(message.lights);
			case 'screen':
				this.view = message.view;
				return this.shown?.screen(message.view);
			case 'parts':
				return this.waves.parts(message.parts);
			case 'peaks':
				return this.waves.peaks(message.peaks);
			case 'waves':
				message.into?.replaceChildren(this.waves.root);
				return this.post({ type: 'waves', on: !!message.into });
		}
	}

	private mount(skin: Skin): void {
		this.root.replaceChildren();
		this.shown = MOUNT[skin](this.root, (messages) => this.post({ type: 'hand', messages }));
		if (this.lights) this.shown.lights(this.lights);
		if (this.view) this.shown.screen(this.view);
	}
}

const vscode = vscodeApi<FromVirtualSurface>();
const root = document.getElementById('app');
if (root) {
	const page = new SurfacePage(root, (message) => vscode.postMessage(message));
	window.addEventListener('message', ({ data }: MessageEvent<ToVirtualSurface | WavesPlace>) => page.hear(data));
	vscode.postMessage({ type: 'ready' });
}
