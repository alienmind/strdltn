// First-Install Welcome Screen page (UX-5): colorful Eclipse/IDE-style onboarding tab
// with real screenshots, "Play the demo song" hero CTA, "Try it" actions, and persisted opt-out.
import './welcome.css';
import { type FromWelcome, type HelperState, type ToWelcome, type WelcomeAction, WELCOME_CARDS } from '../shared/welcome.ts';
import { el, vscodeApi } from '../ui/dom.ts';

const vscode = vscodeApi<FromWelcome>();
const post = (message: FromWelcome) => vscode.postMessage(message);

const app = document.getElementById('app')!;

/** The buttons under the pitch: the demo, the guided tour, the game, the gallery and the manual. */
function heroActions(ctaRow: HTMLElement, hasDemo: boolean): void {
	const playBtn = ctaRow.appendChild(el('button', 'btn-hero-primary'));
	playBtn.innerHTML =
		'<svg viewBox="0 0 16 16" width="15" height="15" fill="currentColor"><path d="M4.5 2.8v10.4L13 8z"/></svg><span>Play the demo song</span>';
	playBtn.title = hasDemo ? 'Open demo.strudel and start playing' : 'Open a starter .strudel beat and start playing';
	playBtn.addEventListener('click', () => post({ type: 'action', action: 'playDemo' }));
	const tourBtn = ctaRow.appendChild(el('button', 'btn-hero-secondary', 'Start the guided tour'));
	tourBtn.title = 'A walk through Strudel code and the views, one bubble at a time: each step waits until you have done it';
	tourBtn.addEventListener('click', () => post({ type: 'action', action: 'startTour' }));
	const tutorialBtn = ctaRow.appendChild(el('button', 'btn-hero-secondary', 'Play the tutorial'));
	tutorialBtn.title = 'A game in short stages, from a first kick to an arrangement: write the code, press Verify, hear it pass';
	tutorialBtn.addEventListener('click', () => post({ type: 'action', action: 'playTutorial' }));
	const galleryBtn = ctaRow.appendChild(el('button', 'btn-hero-secondary', 'Browse Synths Gallery'));
	galleryBtn.addEventListener('click', () => post({ type: 'action', action: 'tryDevices' }));
	const manualBtn = ctaRow.appendChild(el('button', 'btn-hero-ghost', 'User Manual (PDF)'));
	manualBtn.addEventListener('click', () => post({ type: 'action', action: 'openManual' }));
}

function render(state: ToWelcome): void {
	app.replaceChildren();
	const shell = app.appendChild(el('div', 'welcome-shell'));

	// ---- Hero Header ----
	const hero = shell.appendChild(el('section', 'hero'));
	const heroLeft = hero.appendChild(el('div', 'hero-copy'));

	const brand = heroLeft.appendChild(el('div', 'brand-row'));
	const logo = brand.appendChild(el('img', 'brand-logo'));
	logo.src = state.logoUrl;
	logo.alt = '[str]dltn mark';
	const brandText = brand.appendChild(el('div', 'brand-title-wrap'));
	const title = brandText.appendChild(el('h1', 'hero-title'));
	title.innerHTML = '<span class="bracket">[</span>str<span class="bracket">]</span>dltn Live<span class="bracket">[</span>code<span class="bracket">]</span>';
	if (state.version) {
		brandText.appendChild(el('span', 'version-pill', `v${state.version}`));
	}

	heroLeft.appendChild(
		el(
			'p',
			'hero-pitch',
			'Your IDE is your DAW. Live-code Strudel patterns with a two-column sample browser, track-colored faders, sidechain cables, FM-1 hardware synths, and studio audio rendering - while keeping plain .strudel code as the song.',
		),
	);

	heroActions(heroLeft.appendChild(el('div', 'hero-actions')), state.hasDemo);

	setup(shell.appendChild(el('section', 'setup-section')), state.helpers);

	// ---- Colorful Onboarding Cards Grid ----
	const gridSection = shell.appendChild(el('section', 'cards-section'));
	const grid = gridSection.appendChild(el('div', 'cards-grid'));

	for (const card of WELCOME_CARDS) {
		const article = grid.appendChild(el('article', 'feature-card'));
		article.style.setProperty('--card-accent', card.accent);

		const media = article.appendChild(el('div', 'card-media'));
		const img = media.appendChild(el('img'));
		img.src = state.images[card.id] ?? '';
		img.alt = card.title;
		img.loading = 'lazy';
		img.draggable = false;
		media.appendChild(el('span', 'card-badge', card.badge));
		media.addEventListener('click', () => post({ type: 'action', action: card.action }));

		const body = article.appendChild(el('div', 'card-body'));
		body.appendChild(el('h2', 'card-title', card.title));
		body.appendChild(el('p', 'card-desc', card.description));

		const footer = article.appendChild(el('div', 'card-footer'));
		const tryBtn = footer.appendChild(el('button', 'btn-try', card.actionLabel));
		tryBtn.addEventListener('click', () => post({ type: 'action', action: card.action }));
	}

	// ---- Clean DAW Profile tip banner ----
	const tip = shell.appendChild(el('section', 'profile-banner'));
	const tipCopy = tip.appendChild(el('div', 'profile-copy'));
	tipCopy.appendChild(el('strong', '', 'Want a distraction-free DAW workspace?'));
	tipCopy.appendChild(
		el(
			'span',
			'',
			'Import the clean "strdltn" VS Code profile to unpin Ports, Comments, and Debug Console and put Faders, Devices and Visuals front and center. The button opens the Profiles editor with the address of the file in the clipboard: the arrow next to New Profile, Import Profile..., Ctrl+V, Enter, then Create at the bottom. Nothing is saved before Create.',
		),
	);
	const profileBtn = tip.appendChild(el('button', 'btn-hero-secondary', 'Import clean DAW Profile'));
	profileBtn.addEventListener('click', () => post({ type: 'action', action: 'importProfile' }));

	footer(shell.appendChild(el('footer', 'welcome-footer')), state.dismissed);
}

interface SetupRow {
	title: string;
	text: string;
	state: HelperState;
	action: WelcomeAction;
	/** Why it is not offered on this machine. */
	unavailable: string;
}

/** On Linux, in place of the audio helper: what the performance helper found, and its details. */
function linuxRow(section: HTMLElement, linux: NonNullable<ToWelcome['helpers']['linux']>): void {
	const line = section.appendChild(el('div', 'setup-row'));
	const copy = line.appendChild(el('div', 'setup-copy'));
	copy.appendChild(el('strong', '', `Linux performance: ${linux.state}`));
	copy.appendChild(el('span', '', linux.summary));
	const button = line.appendChild(el('button', 'btn-hero-secondary', 'Details...'));
	button.title = 'What strdltn found on this computer and what would help, with commands to copy';
	button.addEventListener('click', () => post({ type: 'action', action: 'linuxPerformance' }));
}

/** The downloads the extension does not ship: what each is for and a button, or that it is there. */
function setup(section: HTMLElement, helpers: ToWelcome['helpers']): void {
	section.appendChild(el('h2', 'setup-title', helpers.linux ? 'Optional setup' : 'Optional downloads'));
	if (helpers.linux) linuxRow(section, helpers.linux);
	const audio: SetupRow = {
		title: 'Audio helper',
		text: 'Gives a playing song the audio priority a browser tab has, so the sound does not break up on a busy computer. About 1.3 MB.',
		state: helpers.audio,
		action: 'installAudioHelper',
		unavailable: 'Only for desktop VS Code on Windows.',
	};
	const midi: SetupRow = {
		title: 'MIDI support',
		text: 'Hardware MIDI out and in, knob mapping and recording from a keyboard. About 1 MB.',
		state: helpers.midi,
		action: 'installMidi',
		unavailable: 'Hardware MIDI needs desktop VS Code.',
	};
	for (const row of helpers.linux ? [midi] : [audio, midi]) {
		const line = section.appendChild(el('div', 'setup-row'));
		const copy = line.appendChild(el('div', 'setup-copy'));
		copy.appendChild(el('strong', '', row.title));
		copy.appendChild(el('span', '', row.state === 'unavailable' ? row.unavailable : row.text));
		if (row.state === 'installed') line.appendChild(el('span', 'setup-done', 'Installed'));
		else if (row.state === 'missing') {
			const button = line.appendChild(el('button', 'btn-hero-secondary', 'Download...'));
			button.title = 'Shows where it comes from and asks before anything is downloaded';
			button.addEventListener('click', () => post({ type: 'action', action: row.action }));
		}
	}
}

/** The footer: the box that stops the tab opening by itself, and how to open it again. */
function footer(foot: HTMLElement, dismissed: boolean): void {
	const label = foot.appendChild(el('label', 'dismiss-toggle'));
	const checkbox = label.appendChild(el('input'));
	checkbox.type = 'checkbox';
	checkbox.checked = dismissed;
	checkbox.addEventListener('change', () => post({ type: 'setDismissed', dismissed: checkbox.checked }));
	label.appendChild(el('span', '', 'Do not show me this again'));

	foot.appendChild(el('span', 'reopen-hint', 'Re-open anytime via Command Palette: strdltn: Open Welcome Screen'));
}

window.addEventListener('message', (event: MessageEvent<ToWelcome>) => {
	if (event.data.type === 'init') render(event.data);
});

post({ type: 'ready' });
