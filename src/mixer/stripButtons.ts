// M, S, L and A of a strip of the Faders view, side by side above its scope: M and S write the chain's label, L
// writes `.midiin` on REC IN's port (src/ui/liveArm.ts), A arms the part's recording. The host says which chains have
// `.midiin` and which one is armed (`parts`); every click is an edit or an arm the host carries out.
import type { MixerChain } from '../shared/chains.ts';
import type { ToMixer } from '../shared/mixer.ts';
import { el } from '../ui/dom.ts';
import { type ArmPhase, liveArmButtons } from '../ui/liveArm.ts';
import { post } from './dom.ts';

export class StripButtons {
	private live = new Set<number>();
	private armed?: { chain: number; phase: ArmPhase };

	set(message: Extract<ToMixer, { type: 'parts' }>): void {
		this.live = new Set(message.live);
		this.armed = message.armed;
	}

	/** The row of chain `index`, amber M and vivid blue S as in the code's margin; a chain without a label has no M or S. */
	row(chain: MixerChain, index: number): HTMLElement {
		const ms = el('div', 'ms');
		const button = (text: string, on: boolean, title: string, which: 'mute' | 'solo') => {
			const cls = which === 'mute' ? 'm' : 's';
			const b = ms.appendChild(el('button', `badge ${cls}${on ? ' on' : ''}`, text));
			b.title = title;
			b.addEventListener('click', () => post({ type: 'toggle', chain: index, button: which }));
			if (chain.bare) {
				b.disabled = true;
				b.title = 'No label to mute or solo: put $: in front of the line to make it a chain';
			}
		};
		button('M', chain.muted, chain.muted ? `Muted: the label ${chain.label} starts or ends with _. Click to unmute` : 'Mute: writes _ in front of the label', 'mute');
		button('S', chain.solo, chain.solo ? `Solo: the label ${chain.label} starts with S. Click to end the solo` : 'Solo: writes S in front of the label', 'solo');
		const armed = this.armed?.chain === index ? this.armed.phase : undefined;
		ms.append(...liveArmButtons('badge', this.live.has(index), armed, (which) => post({ type: which, chain: index })));
		return ms;
	}
}
