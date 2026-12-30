// The help on the kinds of FM-1 synths and their repositories, a popover over the Browser.
import { el } from '../ui/dom.ts';
import { closePopover, openPopover } from '../ui/popover.ts';

const TEXT =
	`<div class="pop-head"><span>FM-1 Synth Technologies &amp; Repositories</span><button class="pop-close" title="Close (Esc)">&times;</button></div>` +
	`<div class="pop-card">` +
		`<div class="pop-title"><span class="badge runtime runtime-vibe">WASM</span><strong>VIBE FM (.wasm)</strong></div>` +
		`<p>Open-source synths compiled to WebAssembly (<code>s("vibefm1:&lt;id&gt;")</code>). ~1% CPU, sample-accurate inside Strudel's mix, live screens &amp; Devices panel (desktop + Codespaces).</p>` +
	`</div>` +
	`<div class="pop-card">` +
		`<div class="pop-title"><span class="badge runtime runtime-fwsc">FWSC</span><strong>Real FM-1 Firmware (.fwsc)</strong></div>` +
		`<p>Unmodified M-VAVE FM-1 hardware packages (Hub catalog, <strong>SHRUB</strong> via <code>shrub.audio</code>, or local drop-in). Play in-editor (<code>s("fm1:&lt;id&gt;")</code>), pick <strong>Run natively</strong> in its menu for 240 MHz JIT (zero dropouts for SHRUB), or <strong>Flash to FM-1 hardware</strong> to flash hardware over USB-MIDI.</p>` +
	`</div>` +
	`<div class="pop-card">` +
		`<div class="pop-title"><span class="badge runtime runtime-hardware">MIDI</span><strong>Hardware MIDI Profiles</strong></div>` +
		`<p>Ready-made CC maps (e.g. SHRUB CC 74 / 16-19, FM-1 Stock) targeting a physical M-VAVE FM-1 over desktop MIDI. Filter everything using the <strong>Runtime</strong> and <strong>Repo</strong> tags of the Filter.</p>` +
	`</div>` +
	`<div class="pop-foot"><button class="chip more pop-repos" title="View built-in repos (The Firmware Hub, shrub.audio) or add a custom repository URL">Manage repositories...</button></div>`;

export function openFm1Help(repositories: () => void): void {
	const box = el('div', 'plugin-popover');
	box.innerHTML = TEXT;
	box.querySelector('.pop-close')?.addEventListener('click', closePopover);
	box.querySelector('.pop-repos')?.addEventListener('click', () => {
		closePopover();
		repositories();
	});
	openPopover(box);
}
