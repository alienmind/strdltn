// The page of the Browser: one view with four panes, Controls, Library, Contents and Reference. Controls stays open at
// the top (collapsible) with Music Controls, Back/Forward history, the search field and the color/built-in filters;
// Library and Reference are trees that pick what is shown; Contents shows what they pick, a flat list with its chips
// and details, and is called Results while a search is typed. The panes fold like the sections of a VS Code side bar,
// by our rules: picking something shows Contents alone below Controls, at full height. One view, because VS Code gives
// an extension no way to fold one of its views (measured in 1.147). See "Browser" in doc/ARCHITECTURE.md.
import './browser.css';
import { type BrowserFilterState, type BrowserPage, type BrowserPanes, type FromBrowser, type HotSwapState, pageOf, scoped, type ToBrowser } from '../shared/browser.ts';
import { CATEGORIES, type CatalogItem, COLOR_COUNT, colorsOf, emptyUserIndex, inCategory, opens, parentOf, PLACES, type SavedSearch, soundCode, tagsOf, type UserIndex } from '../shared/catalog.ts';
import { DROP_MIME, dropLine } from '../shared/drop.ts';
import { BrowserHistory, type BrowserHistoryState, type BrowserSnapshot, describeSnapshot } from '../shared/history.ts';
import { chipGroups, filterItems, groupItems } from '../shared/search.ts';
import { TAG_GROUPS } from '../shared/tags.ts';
import { createControls } from './controls.ts';
import { icon } from './icons.ts';
import { playPreview, stopPreview } from './preview.ts';
import { mountWaveform, type TrimRange, trimSuffix } from './waveform.ts';
import { must } from '../shared/must.ts';
import { el, vscodeApi } from '../ui/dom.ts';
import { placeAt } from '../ui/popover.ts';
import '../ui/callout.ts';
import { describeSearch, iconOf, isSavedSearch, variationLabel } from '../shared/rowText.ts';

const vscode = vscodeApi<FromBrowser>();
const post = (message: FromBrowser) => vscode.postMessage(message);

/** A sound with more variations than this shows the first ones. The rest still play with `name:n`. */
const MAX_VARIATIONS = 64;
/** Chips shown per group before "+ more". */
const CHIPS_SHOWN = 8;

type Row =
	| { type: 'heading'; key: string; label: string; count: number; insert?: string; open: boolean }
	| { type: 'item'; item: CatalogItem; depth: number }
	| { type: 'variation'; item: CatalogItem; index: number; depth: number };

interface Saved {
	sections: Record<string, boolean>;
	headings: Record<string, boolean>;
	chipsOpen: string[];
	panes?: Partial<BrowserPanes>;
	/** Tree rows the user unfolded: a category id, or `<category>|<group>` is never needed. */
	tree?: string[];
	history?: BrowserHistoryState;
	/** Persisted left column width ratio (0.25..0.65) in two-column split mode. */
	splitRatio?: number;
}

/** The four panes of the view. */
type Pane = keyof BrowserPanes;

const saved = (vscode.getState() as Saved | undefined) ?? undefined;
let items: CatalogItem[] = [];
let user: UserIndex = emptyUserIndex();
let preview = true;
let filter: BrowserFilterState = { category: 'all', query: '', chips: [] };
const sections: Record<string, boolean> = saved?.sections ?? { collections: true, library: true, places: false };
/** Headings the user opened or closed, by category and key. Cleared when the search changes. */
let headings: Record<string, boolean> = saved?.headings ?? {};
const chipsOpen = new Set<string>(saved?.chipsOpen ?? []);
const openItems = new Set<string>();
let rows: Row[] = [];
let results: CatalogItem[] = [];
/** Keys of the selected rows, and the row the keyboard is on. */
const selection = new Set<string>();
let cursor = -1;
let anchor = -1;
/** Row currently previewing, for the animated mini-EQ indicator. */
let previewingKey: string | undefined;
let previewingTimer: ReturnType<typeof setTimeout> | undefined;
/** Per-row `.begin()`/`.end()` trim range adjusted in the Details waveform. */
const trims = new Map<string, TrimRange>();
let disposeWaveform: (() => void) | undefined;

function setPreviewing(key: string | undefined, ms = 2200): void {
	clearTimeout(previewingTimer);
	previewingKey = key;
	drawRows();
	if (key) {
		previewingTimer = setTimeout(() => {
			if (previewingKey === key) {
				previewingKey = undefined;
				drawRows();
			}
		}, ms);
	}
}

const panes: BrowserPanes = {
	controls: saved?.panes?.controls ?? true,
	library: saved?.panes?.library ?? true,
	contents: saved?.panes?.contents ?? true,
	reference: saved?.panes?.reference ?? false,
};
/** Categories unfolded in the trees, so their groups show under them. */
const tree = new Set<string>(saved?.tree ?? []);
const history = new BrowserHistory(saved?.history);
let initialized = false;
/** Coalesces rapid typing in the search field into one history entry. */
let lastSearchAt = 0;
const snapshot = (): BrowserSnapshot => ({
	filter: { ...filter, chips: [...filter.chips] },
	panes: { ...panes },
	tree: [...tree],
	sections: { ...sections },
});
const record = (options?: { replace?: boolean }) => {
	if (!initialized) return;
	if (!options?.replace) lastSearchAt = 0;
	history.push(snapshot(), options);
};
const DEFAULT_SPLIT_RATIO = 0.42;
/** Below this sidebar width (px), collapse two-column split back to stacked accordion. */
// Two columns only where both can show names: at 280 px a 300 px side bar (VS Code's
// default) split, and the Library cut every name to "So..." and "Dr...".
const SPLIT_MIN_WIDTH = 440;
let splitRatio = typeof saved?.splitRatio === 'number' ? Math.max(0.25, Math.min(0.65, saved.splitRatio)) : DEFAULT_SPLIT_RATIO;
let isSplit = false;

const keep = () =>
	vscode.setState({ sections, headings, chipsOpen: [...chipsOpen], panes, tree: [...tree], history: history.toState(), splitRatio } satisfies Saved);
const button = (name: string, title: string, onClick: (event: MouseEvent) => void, className = 'icon-button') => {
	const b = el('button', className);
	b.innerHTML = icon(name);
	b.title = title;
	b.addEventListener('click', (event) => {
		event.stopPropagation();
		onClick(event);
	});
	return b;
};
const rowKey = (row: Row) => (row.type === 'heading' ? `h:${row.key}` : row.type === 'item' ? row.item.id : `${row.item.id}#${row.index}`);
const colorVar = (color: number) => `var(--c${color})`;
const filtered = () => !!(filter.query.trim() || filter.chips.length || filter.color || filter.place || filter.builtin !== undefined);
/** The items a tree picks from: functions in the Reference, everything else in the Library. */
const itemsOf = (of: BrowserPage) => items.filter((item) => pageOf(item) === of);

// ---- the page ---------------------------------------------------------------------------

const app = document.getElementById('app')!;
// Nothing shows before `init`.
app.hidden = true;

/** A pane: a header like a VS Code section, and a body. */
function pane(parent: HTMLElement, id: Pane, title: string): { box: HTMLElement; head: HTMLElement; title: HTMLElement; count: HTMLElement; body: HTMLElement } {
	const box = parent.appendChild(el('div', `pane pane-${id}`));
	const head = box.appendChild(el('div', 'pane-head'));
	head.tabIndex = 0;
	head.innerHTML = icon('chevron');
	const name = head.appendChild(el('span', 'pane-title', title));
	const count = head.appendChild(el('span', 'pane-count'));
	head.addEventListener('click', () => togglePane(id));
	head.addEventListener('keydown', (event) => {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			togglePane(id);
		}
	});
	const body = box.appendChild(el('div', 'pane-body'));
	return { box, head, title: name, count, body };
}
const controlsPane = pane(app, 'controls', 'Controls');
const columns = app.appendChild(el('div', 'browser-columns'));
const leftCol = columns.appendChild(el('div', 'col-left'));
const splitter = columns.appendChild(el('div', 'col-splitter'));
splitter.title = 'Drag to resize columns. Double-click to reset';
const rightCol = columns.appendChild(el('div', 'col-right'));
const libraryPane = pane(leftCol, 'library', 'Library');
const referencePane = pane(leftCol, 'reference', 'Reference');
const contentsPane = pane(rightCol, 'contents', 'Contents');

function applySplitLayout(): void {
	isSplit = app.clientWidth >= SPLIT_MIN_WIDTH;
	columns.classList.toggle('split', isSplit);
	if (isSplit) {
		const leftOpen = panes.library || panes.reference;
		const rightOpen = panes.contents;
		leftCol.classList.toggle('collapsed', !leftOpen);
		rightCol.classList.toggle('collapsed', !rightOpen);
		splitter.hidden = !leftOpen || !rightOpen;
		if (leftOpen && rightOpen) {
			leftCol.style.width = `${Math.round(splitRatio * 1000) / 10}%`;
		} else {
			leftCol.style.width = '';
		}
	} else {
		leftCol.classList.remove('collapsed');
		rightCol.classList.remove('collapsed');
		splitter.hidden = true;
		leftCol.style.width = '';
	}
}

splitter.addEventListener('pointerdown', (event) => {
	if (event.button !== 0 || !isSplit) return;
	event.preventDefault();
	splitter.setPointerCapture(event.pointerId);
	splitter.classList.add('dragging');
	const startX = event.clientX;
	const startW = leftCol.getBoundingClientRect().width;
	const totalW = columns.getBoundingClientRect().width || 1;
	const move = (e: PointerEvent) => {
		const nextW = Math.max(110, Math.min(totalW - 140, startW + (e.clientX - startX)));
		splitRatio = Math.max(0.25, Math.min(0.65, nextW / totalW));
		leftCol.style.width = `${Math.round(splitRatio * 1000) / 10}%`;
		drawRows();
	};
	const end = () => {
		splitter.classList.remove('dragging');
		splitter.removeEventListener('pointermove', move);
		splitter.removeEventListener('pointerup', end);
		splitter.removeEventListener('pointercancel', end);
		keep();
	};
	splitter.addEventListener('pointermove', move);
	splitter.addEventListener('pointerup', end);
	splitter.addEventListener('pointercancel', end);
});
splitter.addEventListener('dblclick', () => {
	splitRatio = DEFAULT_SPLIT_RATIO;
	keep();
	applySplitLayout();
	drawRows();
});
new ResizeObserver(() => {
	const wasSplit = isSplit;
	applySplitLayout();
	if (wasSplit !== isSplit) drawPanes();
	drawRows();
}).observe(app);
// Controls pane: Music Controls (centered BPM), then search + preview + Back/Forward on the right, then colors and Built-in.
const controlsBox = controlsPane.body.appendChild(el('div'));
const showControls = createControls(controlsBox, post);
const searchbar = controlsPane.body.appendChild(el('div', 'searchbar'));
const searchBox = searchbar.appendChild(el('div', 'search'));
searchBox.innerHTML = icon('search');
const search = searchBox.appendChild(el('input'));
search.placeholder = 'Search (Ctrl+F)';
search.value = filter.query;
search.spellcheck = false;
const clearSearch = searchBox.appendChild(button('close', 'Clear the search (Esc)', () => setQuery('')));
const previewButton = searchbar.appendChild(button('speaker', '', () => post({ type: 'setPreview', on: !preview })));
const navButtons = searchbar.appendChild(el('div', 'nav-buttons'));
const backButton = navButtons.appendChild(button('back', 'Back (Alt+Left)', () => goBack(), 'nav-button'));
const forwardButton = navButtons.appendChild(button('forward', 'Forward (Alt+Right)', () => goForward(), 'nav-button'));
let nativeRunning = new Set<string>();
let flashEnabled = false;
/** A sound hot-swap is locked (UX-4): Contents shows its list, the keys step through it. Set by the host. */
let swap: HotSwapState | undefined;
/** The row whose name is being typed over (F2, Rename..., a new track), and the field over it. */
let renaming: string | undefined;
let renameBox: HTMLInputElement | undefined;
// The hot-swap button: locks the Browser to the sound under the cursor of the song (Ctrl+Alt+H in the editor).
const swapButton = searchbar.insertBefore(button('swap', 'Hot-swap the sound under the cursor (Ctrl+Alt+H): Up and Down swap it in the playing song, Enter keeps, Esc reverts', () => post({ type: 'hotSwap' })), navButtons);
// The colors and the Built-in button, right under the search: they filter like it does.
const colorbar = controlsPane.body.appendChild(el('div', 'colorbar'));
// The tags picked in the Filter popup, as pills under the colors: only these stay on screen
// (every tag group over Results was too much).
const activeTags = controlsPane.body.appendChild(el('div', 'active-tags'));
// The Filter popup: every tag group of what the other filters leave. Opened from the colorbar.
const filterPop = controlsPane.body.appendChild(el('div', 'filter-pop'));
filterPop.hidden = true;
const filterHead = filterPop.appendChild(el('div', 'filter-head'));
filterHead.appendChild(el('span', 'filter-title', 'Filter'));
const filterClear = filterHead.appendChild(el('button', 'chip more', 'Clear'));
filterClear.title = 'Take off every tag';
filterClear.addEventListener('click', () => setFilter({ chips: [] }));
filterHead.appendChild(button('close', 'Close (Esc)', () => setFilterOpen(false)));
let filterOpen = false;

function setFilterOpen(open: boolean): void {
	filterOpen = open;
	filterPop.hidden = !open;
	colorbar.querySelector('.filter-button')?.classList.toggle('open', open);
}
const nav = libraryPane.body.appendChild(el('div', 'nav'));
const chips = filterPop.appendChild(el('div', 'chips'));
const resultbar = contentsPane.body.appendChild(el('div', 'resultbar'));
const resultsBox = contentsPane.body.appendChild(el('div', 'results'));
resultsBox.tabIndex = 0;
const spacer = resultsBox.appendChild(el('div', 'spacer'));
const details = contentsPane.body.appendChild(el('div', 'details'));
const referenceNav = referencePane.body.appendChild(el('div', 'nav'));
// The user manual of the latest release, under the Reference: it is reference too.
const manual = referencePane.body.appendChild(el('button', 'manual-link', 'User manual (PDF)'));
manual.title = 'Opens the user manual of the latest release in your browser';
manual.addEventListener('click', () => post({ type: 'openManual' }));

/**
 * The fold rules. Controls stays open unless folded by its own
 * header. Opening Reference folds Library and Contents so Reference gets the height.
 */
function togglePane(id: Pane): void {
	panes[id] = !panes[id];
	if (!isSplit && id === 'reference' && panes.reference) panes.library = panes.contents = false;
	record();
	update();
}

/** Something was picked in a tree: in narrow stacked mode Contents takes full height; in split mode both columns stay visible. */
function showContents(): void {
	if (!isSplit) panes.library = panes.reference = false;
	panes.contents = true;
}

function drawPanes(): void {
	for (const [id, part] of [['controls', controlsPane], ['library', libraryPane], ['contents', contentsPane], ['reference', referencePane]] as const) {
		part.box.classList.toggle('open', panes[id]);
		part.head.setAttribute('aria-expanded', String(panes[id]));
	}
	applySplitLayout();
	controlsPane.box.classList.remove('grow');
	if (isSplit) {
		// Left column: Library and Reference share height cleanly; right column: Contents fills the column.
		libraryPane.box.classList.toggle('grow', panes.library);
		referencePane.box.classList.toggle('grow', panes.reference && !panes.library);
		contentsPane.box.classList.toggle('grow', panes.contents);
	} else {
		const grow: Pane | undefined = panes.contents ? 'contents' : panes.reference ? 'reference' : panes.library ? 'library' : undefined;
		libraryPane.box.classList.toggle('grow', grow === 'library');
		contentsPane.box.classList.toggle('grow', grow === 'contents');
		referencePane.box.classList.toggle('grow', grow === 'reference');
	}
	// Results only while a search is typed; else it shows the contents of what is picked.
	contentsPane.title.textContent = filter.query.trim() ? 'Results' : 'Contents';
	contentsPane.count.textContent = String(results.length);
}

function drawHistory(): void {
	const prev = history.peekBack();
	const next = history.peekForward();
	backButton.disabled = !prev;
	forwardButton.disabled = !next;
	backButton.title = prev ? `Back to ${describeSnapshot(prev)} (Alt+Left)` : 'Back (Alt+Left)';
	forwardButton.title = next ? `Forward to ${describeSnapshot(next)} (Alt+Right)` : 'Forward (Alt+Right)';
}

function applySnapshot(next: BrowserSnapshot): void {
	clearTimeout(searchTimer);
	lastSearchAt = 0;
	filter = { ...next.filter, chips: [...next.filter.chips] };
	panes.controls = next.panes.controls;
	panes.library = next.panes.library;
	panes.contents = next.panes.contents;
	panes.reference = next.panes.reference;
	tree.clear();
	for (const id of next.tree) tree.add(id);
	for (const key of Object.keys(sections)) delete sections[key];
	Object.assign(sections, next.sections);
	headings = {};
	searchbarSync();
	post({ type: 'filter', filter });
	update();
}

function goBack(): void {
	const prev = history.back();
	if (prev) applySnapshot(prev);
}

function goForward(): void {
	const next = history.forward();
	if (next) applySnapshot(next);
}
let menu: HTMLElement | undefined;
let dialog: HTMLElement | undefined;
let popover: HTMLElement | undefined;
let popoverPinned = false;
let popoverHideTimer: ReturnType<typeof setTimeout> | undefined;

function closePopover(): void {
	clearTimeout(popoverHideTimer);
	popover?.remove();
	popover = undefined;
	popoverPinned = false;
}

/**
 * Opens an explanatory popover describing the FM-1 synth technologies (WASM, FWSC, MIDI),
 * native JIT / hardware flashing options, and firmware repositories.
 */
function openPluginPopover(anchorEl: HTMLElement, pin: boolean): void {
	clearTimeout(popoverHideTimer);
	if (popover && popoverPinned && !pin) return;
	closePopover();
	popoverPinned = pin;
	const box = document.body.appendChild(el('div', 'plugin-popover'));
	popover = box;
	box.innerHTML =
		`<div class="pop-head"><span>FM-1 Synth Technologies &amp; Repositories</span>${pin ? '<button class="pop-close" title="Close (Esc)">&times;</button>' : ''}</div>` +
		`<div class="pop-card">` +
			`<div class="pop-title"><span class="badge runtime runtime-vibe">WASM</span><strong>VIBE FM (.wasm)</strong></div>` +
			`<p>Open-source synths compiled to WebAssembly (<code>s("vibefm1:&lt;id&gt;")</code>). ~1% CPU, sample-accurate inside Strudel's mix, live screens &amp; Devices panel (desktop + Codespaces).</p>` +
		`</div>` +
		`<div class="pop-card">` +
			`<div class="pop-title"><span class="badge runtime runtime-fwsc">FWSC</span><strong>Real FM-1 Firmware (.fwsc)</strong></div>` +
			`<p>Unmodified M-VAVE FM-1 hardware packages (Hub catalog, <strong>SHRUB</strong> via <code>shrub.audio</code>, or local drop-in). Play in-editor (<code>s("fm1:&lt;id&gt;")</code>), click <strong>Run Native</strong> for 240 MHz JIT (zero dropouts for SHRUB), or click <strong>Flash to FM-1...</strong> to flash hardware over USB-MIDI.</p>` +
		`</div>` +
		`<div class="pop-card">` +
			`<div class="pop-title"><span class="badge runtime runtime-hardware">MIDI</span><strong>Hardware MIDI Profiles</strong></div>` +
			`<p>Ready-made CC maps (e.g. SHRUB CC 74 / 16-19, FM-1 Stock) targeting a physical M-VAVE FM-1 over desktop MIDI. Filter everything using the <strong>Runtime</strong> and <strong>Repo</strong> chips.</p>` +
		`</div>` +
		`<div class="pop-foot"><button class="chip more pop-repos" title="View built-in repos (The Firmware Hub, shrub.audio) or add a custom repository URL">Manage repositories...</button></div>`;
	box.querySelector('.pop-close')?.addEventListener('click', (e) => {
		e.stopPropagation();
		closePopover();
	});
	box.querySelector('.pop-repos')?.addEventListener('click', (e) => {
		e.stopPropagation();
		closePopover();
		post({ type: 'manageRepos' });
	});
	box.addEventListener('mouseenter', () => clearTimeout(popoverHideTimer));
	box.addEventListener('mouseleave', () => {
		if (!popoverPinned) popoverHideTimer = setTimeout(() => closePopover(), 160);
	});
	const rect = anchorEl.getBoundingClientRect();
	const top = Math.min(window.innerHeight - box.offsetHeight - 8, Math.max(8, rect.bottom + 4));
	box.style.top = `${Math.max(8, top)}px`;
	box.style.left = '8px';
	box.style.right = '8px';
}

let searchTimer: ReturnType<typeof setTimeout> | undefined;
search.addEventListener('input', () => {
	clearTimeout(searchTimer);
	searchTimer = setTimeout(() => setQuery(search.value), 80);
});
search.addEventListener('keydown', (event) => {
	if (event.key === 'Escape') setQuery('');
});
document.addEventListener('keydown', (event) => {
	if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
		event.preventDefault();
		focusSearch();
	}
	if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
		if (event.key === 'ArrowLeft') {
			event.preventDefault();
			goBack();
		} else if (event.key === 'ArrowRight') {
			event.preventDefault();
			goForward();
		}
	}
	if (event.key === 'Escape') {
		if (swap && !renaming) {
			event.preventDefault();
			post({ type: 'hotSwapEnd', keep: false });
		}
		closePopups();
	}
});
document.addEventListener('mouseup', (event) => {
	if (event.button === 3) {
		event.preventDefault();
		goBack();
	} else if (event.button === 4) {
		event.preventDefault();
		goForward();
	}
});
document.addEventListener('mousedown', (event) => {
	if (menu && !menu.contains(event.target as Node)) closeMenu();
});
resultsBox.addEventListener('scroll', () => drawRows());
new ResizeObserver(() => drawRows()).observe(resultsBox);
resultsBox.addEventListener('keydown', onResultsKey);

/** The search field is in Controls: Controls opens for it if it was folded. */
function focusSearch(): void {
	if (!panes.controls) {
		panes.controls = true;
		record();
		update();
	}
	search.focus();
	search.select();
}

function setQuery(query: string): void {
	search.value = query;
	if (query === filter.query) return;
	const wasEmpty = !filter.query.trim();
	const isEmpty = !query.trim();
	// What a search finds shows in Contents, under Controls where it is typed.
	if (!isEmpty) panes.contents = true;
	const now = Date.now();
	const replace = !wasEmpty && !isEmpty && lastSearchAt > 0 && now - lastSearchAt < 1200;
	lastSearchAt = isEmpty ? 0 : now;
	setFilter({ query }, { replace });
}

/** A change made in this view. The host keeps it across reloads. */
function setFilter(change: Partial<BrowserFilterState>, options?: { replace?: boolean }): void {
	// Another pick while locked: the sound stays what it is now, as Enter would keep it.
	if (swap) post({ type: 'hotSwapEnd', keep: true });
	filter = { ...filter, ...change };
	headings = {};
	record(options);
	post({ type: 'filter', filter });
	update();
}

// ---- drawing ----------------------------------------------------------------------------

function update(): void {
	keep();
	clearSearch.style.visibility = filter.query ? 'visible' : 'hidden';
	previewButton.innerHTML = icon(preview ? 'speaker' : 'mute');
	previewButton.classList.toggle('on', preview);
	previewButton.title = preview ? 'Preview on click is ON. Press to turn it off' : 'Preview on click is OFF. Press to turn it on';
	drawHistory();
	drawNav();
	drawActiveTags();
	const shown = drawChips();
	results = swap ? swap.ids.flatMap((id) => items.find((item) => item.id === id) ?? []) : filterItems(scoped(items, filter), filter, user);
	swapButton.classList.toggle('on', !!swap);
	drawPanes();
	buildRows();
	drawResultbar();
	drawRows();
	drawDetails();
	post({ type: 'state', filter, results: results.length, rows: rows.length, chips: shown, panes: { ...panes }, filterOpen, activeTags: activeTags.childElementCount });
}

function section(id: string, title: string, body: (into: HTMLElement) => void): HTMLElement {
	const box = el('div', `section${sections[id] ? ' open' : ''}`);
	const head = box.appendChild(el('div', 'section-head'));
	const chev = head.appendChild(el('span', 'chev'));
	chev.innerHTML = icon('chevron');
	head.appendChild(el('span', '', title));
	head.addEventListener('click', () => {
		sections[id] = !sections[id];
		record();
		update();
	});
	body(box.appendChild(el('div', 'section-body')));
	return box;
}

/** The seven colors and the Built-in button, in one row under the search field of the Library. */
function drawColorbar(): void {
	colorbar.replaceChildren();
	const dots = colorbar.appendChild(el('div', 'colors-row'));
	for (let color = 1; color <= COLOR_COUNT; color++) {
		const dot = dots.appendChild(el('span', `dot${filter.color === color ? ' active' : ''}`));
		dot.style.background = colorVar(color);
		const count = items.filter((item) => colorsOf(item, user).includes(color)).length;
		dot.title = `${user.colorNames[color - 1]}: ${count} items. Keys 1 to 7 color the selected rows. Right click to rename.`;
		dot.addEventListener('click', () => setFilter({ color: filter.color === color ? undefined : color }));
		dot.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			openMenu(event, [{ label: `Rename "${user.colorNames[color - 1]}"...`, run: () => renameColor(color) }]);
		});
	}
	// Where an item comes from, as one more condition: built in, or not (the project and
	// the packs it loads). It took the place of Places.
	const builtin = colorbar.appendChild(el('button', `chip builtin${filter.builtin === undefined ? '' : ' on'}`, filter.builtin === false ? 'Not built-in' : 'Built-in'));
	builtin.title =
		filter.builtin === undefined
			? 'Everything. Click: only what comes with Strudel'
			: filter.builtin
				? 'Only what comes with Strudel. Click: only what does not (your project, the packs it loads)'
				: 'Only your project and the packs it loads. Click: everything';
	builtin.addEventListener('click', () => setFilter({ builtin: filter.builtin === undefined ? true : filter.builtin ? false : undefined, place: undefined }));
	const picked = filter.chips.length;
	const filterButton = colorbar.appendChild(el('button', `chip filter-button${picked ? ' on' : ''}${filterOpen ? ' open' : ''}`));
	filterButton.innerHTML = icon('tag');
	filterButton.appendChild(el('span', '', picked ? `Filter (${picked})` : 'Filter'));
	filterButton.title = 'Filter by tags: kind, maker, runtime, repository, creator...';
	filterButton.addEventListener('click', () => setFilterOpen(!filterOpen));
}

/** The picked tags as pills under the colors; a click takes one off. */
function drawActiveTags(): void {
	activeTags.replaceChildren();
	activeTags.hidden = !filter.chips.length;
	for (const tag of filter.chips) {
		const slash = tag.indexOf('/');
		const pill = activeTags.appendChild(el('button', 'chip on active-tag'));
		pill.appendChild(el('span', 'tag-group', `${tag.slice(0, slash)}:`));
		pill.appendChild(el('span', '', ` ${tag.slice(slash + 1)} \u00d7`));
		pill.title = `${tag}. Click to take it off`;
		pill.addEventListener('click', () => toggleChip(tag, true));
	}
}

function drawNav(): void {
	drawColorbar();
	nav.replaceChildren(
		// Saved searches, when there are any. The colors are under the search field.
		...(!user.searches.length
			? []
			: [
					section('collections', 'Collections', (body) => {
						for (const saved of user.searches) {
							const row = body.appendChild(navRow('save', saved.name, undefined, isSavedSearch(saved, filter)));
							row.title = describeSearch(saved, user.colorNames);
							row.addEventListener('click', () => applySearch(saved));
							row.addEventListener('contextmenu', (event) => {
								event.preventDefault();
								openMenu(event, [{ label: `Delete "${saved.name}"`, run: () => post({ type: 'deleteSearch', name: saved.name }) }]);
							});
						}
					}),
				]),
		categories((body) => drawTree(body, 'library')),
	);
	referenceNav.replaceChildren(categories((body) => drawTree(body, 'reference')));
}

/**
 * A tree of the Library or the Reference: All, the categories, the children of a parent category (Plugins > FM-1
 * Synths), and under each category its groups (Installed and Available, Synths and Soundfonts, the banks, the
 * folders). A click picks one for Contents, and Contents alone shows; a click on what is picked goes one level up. A
 * category unfolds when it is picked; its arrow folds it.
 */
function drawTree(body: HTMLElement, of: BrowserPage): void {
	const own = itemsOf(of);
	const allOn = filter.category === 'all' && filter.scope === of;
	const all = body.appendChild(navRow('all', 'All', own.length, allOn, 0));
	all.addEventListener('click', () => pick(allOn ? { category: 'all', scope: undefined } : { category: 'all', scope: of }));
	for (const category of CATEGORIES) {
		if (category.id === 'all') continue;
		const mine = own.filter((item) => inCategory(item.category, category.id));
		// Plugins and FM-1 Synths show in the Library while empty: repositories load on first open.
		if (!mine.length && !(of === 'library' && (category.id === 'plugins' || category.id === 'fm1'))) continue;
		const parent = parentOf(category.id);
		if (parent && !tree.has(parent)) continue;
		const children = CATEGORIES.filter((c) => parentOf(c.id) === category.id);
		const groups = children.length ? [] : groupsOf(mine);
		const foldable = children.length > 0 || groups.length > 1;
		const unfolded = foldable && tree.has(category.id);
		const on = filter.category === category.id && !filter.group;
		const row = body.appendChild(navRow(category.icon, category.label, mine.length, on, parent ? 1 : 0, foldable ? unfolded : undefined));
		categoryButtons(row, category.id);
		row.addEventListener('click', (event) => {
			if ((event.target as HTMLElement).closest('.info-btn')) return;
			if ((event.target as HTMLElement).closest('.twisty')) {
				if (unfolded) tree.delete(category.id);
				else tree.add(category.id);
				record();
				return update();
			}
			if (foldable) tree.add(category.id);
			pick(on ? { category: 'all', scope: undefined } : { category: category.id, scope: undefined });
		});
		if (unfolded) groupRows(body, category.id, groups, parent ? 2 : 1);
	}
}

/** The buttons of a category's row in the tree: the Gallery, a new track under Songs, the repositories and the help of firmwares. */
function categoryButtons(row: HTMLElement, id: string): void {
	if (id === 'sounds' || id === 'plugins' || id === 'fm1') {
		const galleryBtn = button(
			'gallery',
			'Open Full-Screen Synths Gallery tab',
			() => post({ type: 'openGallery', tab: id === 'sounds' ? 'synths' : 'fm1' }),
			'info-btn gallery-btn',
		);
		row.insertBefore(galleryBtn, row.lastChild);
	}
	if (id === 'songs') {
		const add = el('button', 'info-btn repos-btn', '+');
		add.title = 'New track (strdltn: New Track): a song with a starter beat, in the folder picked under Songs';
		add.addEventListener('click', (event) => {
			event.stopPropagation();
			post({ type: 'newTrack', group: filter.category === 'songs' ? filter.group : undefined });
		});
		row.insertBefore(add, row.lastChild);
	}
	if (id === 'plugins' || id === 'fm1') {
		if (id === 'plugins') {
			const reposBtn = el('button', 'info-btn repos-btn', '+');
			reposBtn.title = 'Manage firmware repositories (The Firmware Hub, shrub.audio, or add custom URLs)';
			reposBtn.addEventListener('click', (event) => {
				event.stopPropagation();
				post({ type: 'manageRepos' });
			});
			row.insertBefore(reposBtn, row.lastChild);
		}
		const info = el('button', 'info-btn', '?');
		info.title = 'FM-1 synth technologies (WASM, FWSC, MIDI) and repositories';
		info.addEventListener('mouseenter', () => openPluginPopover(row, false));
		info.addEventListener('mouseleave', () => {
			if (!popoverPinned) popoverHideTimer = setTimeout(() => closePopover(), 180);
		});
		info.addEventListener('click', (event) => {
			event.stopPropagation();
			if (popover && popoverPinned) closePopover();
			else openPluginPopover(row, true);
		});
		row.insertBefore(info, row.lastChild);
	}
}

/** The rows of an unfolded category's groups, `depth` in. */
function groupRows(body: HTMLElement, category: BrowserFilterState['category'], groups: ReturnType<typeof groupsOf>, depth: number): void {
	for (const group of groups) {
		const groupOn = filter.category === category && filter.group === group.key;
		const groupRow = body.appendChild(navRow('', group.label, group.items.length, groupOn, depth));
		groupRow.addEventListener('click', () => pick(groupOn ? { category, scope: undefined } : { category, group: group.key, scope: undefined }));
		// A bank's button types `.bank("...")`, as its heading in the results did.
		if (group.insert) {
			groupRow.insertBefore(button('insert', `Insert ${group.insert} at the cursor`, () => post({ type: 'insertText', text: group.insert! })), groupRow.lastChild);
		}
	}
}

/** The groups of a category, in their order: Installed before Available, else by name. */
function groupsOf(list: CatalogItem[]): { key: string; label: string; insert?: string; items: CatalogItem[] }[] {
	return groupItems(list, false);
}

/** A row of a tree was picked: the filter changes, Contents alone shows it. */
function pick(change: Partial<BrowserFilterState>): void {
	showContents();
	setFilter({ group: undefined, chips: [], ...change });
}

function categories(body: (into: HTMLElement) => void): HTMLElement {
	const box = el('div', 'categories');
	body(box);
	return box;
}

/** A row of a tree. `depth` indents it; `unfolded` gives it an arrow, true when its children show. */
function navRow(iconName: string, label: string, count: number | undefined, active: boolean, depth = 0, unfolded?: boolean): HTMLElement {
	const row = el('div', `nav-row${active ? ' active' : ''}`);
	row.style.paddingLeft = `${4 + depth * 14}px`;
	const twisty = row.appendChild(el('span', `twisty${unfolded ? ' open' : ''}`));
	if (unfolded !== undefined) twisty.innerHTML = icon('chevron');
	if (iconName) row.insertAdjacentHTML('beforeend', icon(iconName));
	row.appendChild(el('span', 'name', label));
	if (count !== undefined) row.appendChild(el('span', 'count', String(count)));
	return row;
}

/** The chips of the items the other filters leave, so a chip never leads to nothing. Returns how many are shown. */
function drawChips(): number {
	chips.replaceChildren();
	const pool = filterItems(scoped(items, filter), { ...filter, chips: [] }, user);
	let shown = 0;
	for (const { group, chips: list } of chipGroups(pool, user, TAG_GROUPS)) {
		const line = chips.appendChild(el('div', 'chip-group'));
		line.appendChild(el('span', 'group-name', group));
		const open = chipsOpen.has(group);
		const visible = open ? list : list.filter((chip, index) => index < CHIPS_SHOWN || filter.chips.includes(chip.tag));
		for (const { tag, count } of visible) {
			const on = filter.chips.includes(tag);
			const chip = line.appendChild(el('span', `chip${on ? ' on' : ''}`, tag.slice(group.length + 1)));
			chip.title = `${tag}: ${count}. Ctrl+click for several of a group.`;
			chip.addEventListener('click', (event) => toggleChip(tag, event.ctrlKey || event.metaKey));
			shown++;
		}
		if (list.length > visible.length || open) {
			const more = line.appendChild(el('span', 'chip more', open ? 'less' : `+${list.length - visible.length}`));
			more.addEventListener('click', () => {
				if (open) chipsOpen.delete(group);
				else chipsOpen.add(group);
				update();
			});
		}
	}
	return shown;
}

/** A click picks one chip of its group; Ctrl+click adds it to the ones of its group, as in Live. */
function toggleChip(tag: string, add: boolean): void {
	const group = tag.slice(0, tag.indexOf('/') + 1);
	let next = filter.chips.includes(tag) ? filter.chips.filter((chip) => chip !== tag) : add ? [...filter.chips, tag] : [...filter.chips.filter((chip) => !chip.startsWith(group)), tag];
	next = [...new Set(next)];
	setFilter({ chips: next });
}

function drawResultbar(): void {
	resultbar.replaceChildren();
	if (swap) {
		const badge = resultbar.appendChild(el('span', 'swap-badge', `Hot-swap: ${swap.label} (Enter keeps, Esc reverts)`));
		badge.title = swap.kind === 'bank' ? 'Up and Down put the next bank with the same sound in the song' : 'Up and Down put the next sound of the same kind in the song';
		resultbar.appendChild(el('span', 'summary', `${results.length} ${swap.kind === 'bank' ? 'banks' : 'sounds'}`));
		resultbar.appendChild(button('insert', 'Keep this sound (Enter)', () => post({ type: 'hotSwapEnd', keep: true })));
		resultbar.appendChild(button('close', 'Put the original back (Esc)', () => post({ type: 'hotSwapEnd', keep: false })));
		return;
	}
	const scopes: Record<BrowserPage, string> = { library: 'Library', reference: 'Reference', results: '' };
	const category = filter.category !== 'all' ? CATEGORIES.find((c) => c.id === filter.category)?.label : filter.scope ? scopes[filter.scope] : '';
	const noun = filter.query.trim() ? (results.length === 1 ? 'result' : 'results') : results.length === 1 ? 'item' : 'items';
	const summaryParts = [`${results.length} ${noun}`];
	if (filter.color) summaryParts.push(user.colorNames[filter.color - 1] ?? '');
	if (filter.place) summaryParts.push(PLACES.find((p) => p.id === filter.place)?.label ?? '');
	if (filter.builtin !== undefined) summaryParts.push(filter.builtin ? 'built in' : 'not built in');
	resultbar.appendChild(el('span', 'summary', summaryParts.filter(Boolean).join(' - ')));
	if (category || filter.group) drawCrumb(category);
	if (filter.category === 'songs') {
		const add = resultbar.appendChild(el('button', 'elsewhere new-track'));
		add.innerHTML = `${icon('add')}<span>New track</span>`;
		add.title = `A new track${filter.group && filter.group !== '.' ? ` in ${filter.group}` : ''}, with a starter beat (strdltn: New Track)`;
		add.addEventListener('click', () => post({ type: 'newTrack', group: filter.group }));
	}
	if (filter.category === 'sounds' || filter.category === 'fm1' || filter.category === 'plugins') {
		const galleryBtn = resultbar.appendChild(el('button', 'elsewhere gallery-open'));
		galleryBtn.innerHTML = `${icon('gallery')}<span>Gallery</span>`;
		galleryBtn.title = 'Open Synths & FM-1 Gallery in a full-size editor tab';
		galleryBtn.addEventListener('click', () => post({ type: 'openGallery', tab: filter.category === 'sounds' ? 'synths' : 'fm1' }));
	}
	const installable = results.filter((item) => item.kind === 'firmware' && item.available && !item.externalUrl);
	if (installable.length > 0 && (filter.category === 'fm1' || filter.category === 'plugins' || filter.query.trim())) {
		const batch = resultbar.appendChild(el('button', 'elsewhere batch-install'));
		batch.innerHTML = `${icon('install')}<span>Download all (${installable.length})</span>`;
		batch.title = `Download and install all ${installable.length} available FM-1 firmwares shown here into firmware/`;
		batch.addEventListener('click', () => post({ type: 'installAll', ids: installable.map((item) => item.id) }));
	}
	if (filtered()) {
		resultbar.appendChild(button('save', 'Save this search under Collections', () => saveSearch()));
		resultbar.appendChild(
			button('close', 'Clear the search and the filters', () => {
				setFilter({ query: '', chips: [], color: undefined, place: undefined, builtin: undefined });
				searchbarSync();
			}),
		);
	}
}

/** The removable category and group pill of the result bar (`Drums > RolandTR909 x`). */
function drawCrumb(category: string | undefined): void {
	const crumb = resultbar.appendChild(el('span', 'crumb'));
	if (category) {
		const catBtn = crumb.appendChild(el('button', 'crumb-part', category));
		catBtn.title = filter.group ? `Show all of ${category}` : `Clear ${category} filter`;
		catBtn.addEventListener('click', () => {
			if (filter.group) setFilter({ group: undefined });
			else setFilter({ category: 'all', scope: undefined, group: undefined });
		});
	}
	if (filter.group) {
		if (category) crumb.appendChild(el('span', 'crumb-sep', '>'));
		crumb.appendChild(el('span', 'crumb-group', filter.group));
	}
	const clearCrumb = crumb.appendChild(el('button', 'crumb-clear', '×'));
	clearCrumb.title = 'Clear category/group filter';
	clearCrumb.addEventListener('click', () => setFilter({ category: 'all', scope: undefined, group: undefined }));
}

/**
 * Contents: a flat list, in the order of the groups the trees show, with no headings: the groups are in the trees.
 */
function buildRows(): void {
	// The hot-swap's list keeps the host's order: Up and Down step through it as the host does.
	const groups = swap ? [{ items: results }] : groupItems(results, filter.category === 'all');
	rows = [];
	for (const group of groups) {
		for (const item of group.items) {
			rows.push({ type: 'item', item, depth: 0 });
			if (item.count && openItems.has(item.id)) {
				for (let index = 0; index < Math.min(item.count, MAX_VARIATIONS); index++) rows.push({ type: 'variation', item, index, depth: 2 });
			}
		}
	}
	if (cursor >= rows.length) cursor = rows.length - 1;
}

function rowHeight(): number {
	return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--row')) || 22;
}

/** A firmware's row is taller: its picture sits under its name. */
const isTall = (row: Row) => row.type === 'item' && row.item.kind === 'firmware';
function tallHeight(): number {
	return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--row-tall')) || 98;
}

/** Where each row starts, and the height of all of them, worked out again when the rows are drawn. */
let tops: number[] = [];
let total = 0;
function layout(): void {
	const height = rowHeight();
	const tall = tallHeight();
	tops = [];
	total = 0;
	for (const row of rows) {
		tops.push(total);
		total += isTall(row) ? tall : height;
	}
}
const heightAt = (index: number) => (tops[index + 1] ?? total) - (tops[index] ?? 0);
/** The row at a height of the list. */
function rowAt(y: number): number {
	let low = 0;
	let high = tops.length - 1;
	while (low < high) {
		const mid = (low + high + 1) >> 1;
		if ((tops[mid] ?? 0) <= y) low = mid;
		else high = mid - 1;
	}
	return Math.max(0, low);
}

/** Only the rows in sight exist in the page. 2000 rows would make every keystroke slow. */
function drawRows(): void {
	layout();
	spacer.style.height = `${total}px`;
	const first = Math.max(0, rowAt(resultsBox.scrollTop) - 5);
	const last = Math.min(rows.length, rowAt(resultsBox.scrollTop + resultsBox.clientHeight) + 6);
	spacer.replaceChildren();
	if (!rows.length) {
		spacer.appendChild(el('div', 'empty', emptyText()));
		return;
	}
	rows.slice(first, last).forEach((row, offset) => spacer.appendChild(drawRow(row, first + offset)));
	placeRename();
}

/** What an empty Results says. An empty FM-1 Synths says how a firmware gets there. */
function emptyText(): string {
	if (!items.length) return 'Loading...';
	if ((filter.category === 'fm1' || filter.category === 'plugins') && !items.some((item) => item.kind === 'firmware'))
		return 'Loading the list of The Firmware Hub... Without a network, put a VIBE FM (.wasm) or real FM-1 (.fwsc) firmware in a firmware folder of the project.';
	return 'Nothing matches. Clear the search or the filters.';
}

function drawRow(row: Row, index: number): HTMLElement {
	const key = rowKey(row);
	const isPreviewing = previewingKey === key;
	const node = el('div', `row${selection.has(key) ? ' selected' : ''}${index === cursor ? ' cursor' : ''}${isPreviewing ? ' previewing' : ''}`);
	node.style.top = `${tops[index]}px`;
	node.style.height = `${heightAt(index)}px`;
	const depth = row.type === 'heading' ? 0 : row.depth;
	node.style.paddingLeft = `${4 + depth * 14}px`;
	const twisty = node.appendChild(el('span', 'twisty'));
	if (row.type === 'heading') headingRow(node, twisty, row);
	else itemRow(node, twisty, row, index, isPreviewing);
	rowEvents(node, row, index, key);
	return node;
}

function headingRow(node: HTMLElement, twisty: HTMLElement, row: Extract<Row, { type: 'heading' }>): void {
	node.classList.add('heading');
	if (row.open) node.classList.add('open');
	twisty.innerHTML = icon('chevron');
	node.appendChild(el('span', 'label', row.label));
	node.appendChild(el('span', 'detail', String(row.count)));
	const actions = node.appendChild(el('span', 'actions'));
	if (row.insert) actions.appendChild(button('insert', `Insert ${row.insert} at the cursor`, () => post({ type: 'insertText', text: row.insert! })));
}

function itemRow(node: HTMLElement, twisty: HTMLElement, row: Exclude<Row, { type: 'heading' }>, index: number, isPreviewing: boolean): void {
	const { item } = row;
	if (row.type === 'item' && item.count) {
		if (openItems.has(item.id)) node.classList.add('open');
		twisty.innerHTML = icon('chevron');
		twisty.addEventListener('click', (event) => {
			event.stopPropagation();
			toggleItem(item);
		});
	}
	const kindIcon = el('span');
	kindIcon.innerHTML = icon(iconOf(item));
	node.appendChild(kindIcon);
	const label = row.type === 'variation' ? variationLabel(item, row.index) : item.label;
	node.appendChild(el('span', 'label', label));
	if (isPreviewing) {
		const eq = node.appendChild(el('span', 'mini-eq'));
		eq.title = 'Previewing';
		eq.innerHTML = '<i></i><i></i><i></i>';
	}
	// The bank or folder, unless a group is picked in the tree and says it already.
	const detail = item.detail ?? (!filter.group && item.group !== '.' ? item.group : '');
	node.appendChild(el('span', 'detail', row.type === 'item' ? [item.count ? String(item.count) : '', detail].filter(Boolean).join('  ') : ''));
	const squares = node.appendChild(el('span', 'squares'));
	for (const color of colorsOf(item, user)) squares.appendChild(el('span', 'sq')).style.background = colorVar(color);
	const actions = node.appendChild(el('span', 'actions'));
	if (isTall(row)) firmwarePicture(node, item);
	rowActions(actions, item, rowKey(row), index, row.type === 'variation' ? row.index : undefined);
}

/** The firmware's display, centered in the row and pre-loaded from Hub/vendor thumbnails or the worker. */
function firmwarePicture(node: HTMLElement, item: CatalogItem): void {
	node.classList.add('tall');
	const picture = node.appendChild(el('div', 'picture'));
	if (item.image) {
		const image = picture.appendChild(el('img'));
		image.src = item.image;
		image.alt = `The screen of ${item.label}`;
		image.draggable = false;
	} else {
		picture.appendChild(
			el('span', '', item.externalUrl ? (item.repo ?? 'External') : item.runtime === 'hardware' ? 'FM-1 MIDI' : item.runtime === 'fwsc' ? 'FM-1 .fwsc' : 'No preview yet'),
		);
	}
	const runtimeLabel = item.externalUrl ? 'EXT' : item.runtime === 'hardware' ? 'MIDI' : item.runtime === 'fwsc' ? 'FWSC' : 'WASM';
	picture.appendChild(el('span', `badge runtime runtime-${item.runtime ?? 'vibe'}`, runtimeLabel));
	// Said by the badge unless the tree's Available is picked, which says it already.
	if (item.available && filter.group !== 'Available') picture.appendChild(el('span', 'badge', 'Available'));
}

/** The buttons of a row: play, install or open or insert, the kind's own, copy, and colors and tags. */
function rowActions(actions: HTMLElement, item: CatalogItem, key: string, index: number, index_: number | undefined): void {
	if (item.sound && !item.externalUrl)
		actions.appendChild(
			button('play', 'Play once', () => {
				setPreviewing(key);
				post({ type: 'play', id: item.id, index: index_ });
			}),
		);
	if (item.available)
		actions.appendChild(
			button(
				item.externalUrl ? 'open' : 'install',
				item.externalUrl ? `Get from ${item.repo ?? item.externalUrl} (double click)` : 'Install into the project (double click)',
				() => post({ type: 'install', id: item.id }),
			),
		);
	else if (opens(item)) actions.appendChild(button('open', item.kind === 'render' || item.kind === 'tutorial' ? 'Play' : 'Open', () => post({ type: 'open', id: item.id })));
	else actions.appendChild(button('insert', 'Insert at the cursor (Enter)', () => post({ type: 'insert', id: item.id, index: index_ })));
	// A song's code, without its header, at the cursor, as a snippet's (DAW-PLAN "Insert a song").
	if (item.kind === 'song') actions.appendChild(button('insert', 'Insert at the cursor: the song\'s code, without its header', () => post({ type: 'insertSong', id: item.id })));
	// A function's example from the reference, as it is (DAW-PLAN "Insert an example").
	if (item.kind === 'function' && item.code) actions.appendChild(button('snippet', 'Insert an example', () => post({ type: 'insertText', text: item.code! })));
	if (item.kind === 'firmware') firmwareActions(actions, item);
	if (item.kind === 'snippet') actions.appendChild(button('open', 'Open the file', () => post({ type: 'open', id: item.id })));
	else if (!opens(item)) actions.appendChild(button('copy', 'Copy the name', () => post({ type: 'copy', id: item.id, index: index_ })));
	// Colors and tags have their own button: a right click or the keys 1 to 7 were the
	// only ways in, and there was no visible way to put a sound in a collection.
	actions.appendChild(
		button('tag', 'Colors and tags', (event) => {
			if (!selection.has(key)) select(index, false, false);
			openMenu(event, ['colors', 'separator', { label: 'Edit tags...', run: () => editTags() }]);
		}),
	);
}

/** A firmware's screen (VIBE .wasm only), its native run in fm1-live, and its synth editor. */
function firmwareActions(actions: HTMLElement, item: CatalogItem): void {
	// The firmware's display, run in a popup without sound (VIBE .wasm firmwares only).
	if (item.runtime !== 'hardware' && item.runtime !== 'fwsc') actions.appendChild(button('screen', 'Show the screen', () => post({ type: 'screen', id: item.id })));
	if (item.id === 'firmware:shrub' || item.id === 'firmware:shrub-midi' || (item.runtime === 'fwsc' && !item.externalUrl)) {
		const running = nativeRunning.has(item.id.slice('firmware:'.length));
		actions.appendChild(
			button(
				'screen',
				running ? 'Stop native fm1-live emulator' : 'Run natively in fm1-live (240 MHz JIT, zero dropouts)',
				() => post({ type: 'runNative', id: item.id }),
				running ? 'icon-button on' : 'icon-button',
			),
		);
	}
	if (item.editorUrl) actions.appendChild(button('open', 'Open synth editor', () => post({ type: 'openEditor', id: item.id })));
}

/** A row's click, double click, drag into a song or a view, and context menu. */
function rowEvents(node: HTMLElement, row: Row, index: number, key: string): void {
	node.addEventListener('click', (event) => onRowClick(index, event));
	node.addEventListener('dblclick', () => openRow(rows[index]));
	if (row.type !== 'heading') {
		const { item } = row;
		const index_ = row.type === 'variation' ? row.index : undefined;
		node.draggable = true;
		node.addEventListener('dragstart', (event) => {
			if (!event.dataTransfer) return;
			event.dataTransfer.effectAllowed = 'copy';
			event.dataTransfer.setData(DROP_MIME, JSON.stringify({ id: item.id, index: index_ }));
			event.dataTransfer.setData('text/plain', dropLine(item, '', index_).line);
			post({ type: 'dragItem', id: item.id, index: index_ });
		});
		node.addEventListener('dragend', dragEnded);
	}
	node.addEventListener('contextmenu', (event) => {
		event.preventDefault();
		if (!selection.has(key)) select(index, false, false);
		openMenu(event, menuFor(rows[index] ?? row));
	});
}

/**
 * `bd:3` under the bank `akaixr10`, not `akaixr10_bd:3`: the heading already names the
 * bank, as the row of the sound does. Play, insert and copy still use the full name.
 */
/** Tells the host a drag ended, and whether it was let go outside this page (the drop relay). */
function dragEnded(event: DragEvent): void {
	// Where it was let go, not the drop effect: a release on a target that cannot take drops and
	// a release on the Browser itself both end with `none`.
	const outside = event.clientX < 0 || event.clientY < 0 || event.clientX > innerWidth || event.clientY > innerHeight;
	post({ type: 'dragEnd', outside });
}

function drawDetails(): void {
	disposeWaveform?.();
	disposeWaveform = undefined;
	details.replaceChildren();
	const row = rows[cursor];
	if (!row || row.type === 'heading') return;
	const { item } = row;
	const variationIndex = row.type === 'variation' ? row.index : undefined;
	const title = details.appendChild(el('h3'));
	title.innerHTML = icon(iconOf(item));
	title.appendChild(el('span', '', row.type === 'variation' ? variationLabel(item, row.index) : item.label));
	const kind = CATEGORIES.find((c) => c.id === item.category)?.label ?? item.kind;
	details.appendChild(el('div', 'sub', [kind, item.group, item.count ? `${item.count} variations` : '', item.path ?? ''].filter(Boolean).join('  -  ')));
	// 40px zoomable waveform with live playhead and `.begin()`/`.end()` trim handles for samples and drums.
	if (item.kind === 'sound' && item.urls?.length) disposeWaveform = detailsWaveform(item, item.urls, rowKey(row), variationIndex);
	detailsCollect(item);
	detailsTags(item);
	detailsBody(item);
}

function detailsWaveform(item: CatalogItem, urls: string[], key: string, variationIndex: number | undefined): () => void {
	const idx = variationIndex ?? 0;
	const url = must(urls[((idx % urls.length) + urls.length) % urls.length], 'the sample url');
	const code = (t: TrimRange) => `${soundCode(item, variationIndex)?.code ?? `s("${item.label}")`}${trimSuffix(t)}`;
	return mountWaveform(details, {
		url,
		trim: trims.get(key) ?? { begin: 0, end: 1 },
		onTrimChange: (next) => trims.set(key, next),
		onPlay: (t) => {
			setPreviewing(key);
			void playPreview({ kind: 'sample', url, begin: t.begin, end: t.end }, (text) => post({ type: 'log', message: text }));
		},
		onInsertTrimmed: (t) => post({ type: 'insertText', text: code(t) }),
		onDragTrimmed: (event, t) => {
			if (!event.dataTransfer) return;
			event.dataTransfer.effectAllowed = 'copy';
			event.dataTransfer.setData(DROP_MIME, JSON.stringify({ id: item.id, index: variationIndex }));
			event.dataTransfer.setData('text/plain', code(t));
			post({ type: 'dragItem', id: item.id, index: variationIndex, trim: trimSuffix(t) || undefined });
		},
		onDragEnd: dragEnded,
	});
}

/**
 * The collections of this item, as the dots of Collections: a click puts it in one or takes it out. With several rows
 * selected, it applies to all of them. Then Install, the firmware's buttons and Tags.
 */
function detailsCollect(item: CatalogItem): void {
	const targets = selectedItems().some((selected) => selected.id === item.id) ? selectedItems() : [item];
	const collect = details.appendChild(el('div', 'collect'));
	for (let color = 1; color <= COLOR_COUNT; color++) {
		const on = targets.every((target) => colorsOf(target, user).includes(color));
		const dot = collect.appendChild(el('span', `dot${on ? ' active' : ''}`));
		dot.style.background = colorVar(color);
		dot.title = `${on ? 'Take out of' : 'Put in'} "${user.colorNames[color - 1]}" (key ${color})`;
		dot.addEventListener('click', () => post({ type: 'color', ids: targets.map((target) => target.id), color, on: !on }));
	}
	if (item.available) {
		const install = collect.appendChild(el('button', 'chip more', item.externalUrl ? `Get on ${item.repo ?? 'web'}...` : 'Install'));
		install.title = item.externalUrl ? `Open ${item.externalUrl} to download` : 'Install it into the firmware folder of the project';
		install.addEventListener('click', () => post({ type: 'install', id: item.id }));
	}
	if (item.kind === 'firmware') detailsFirmware(collect, item);
	const tagButton = collect.appendChild(el('button', 'chip more', 'Tags...'));
	tagButton.title = 'Add or remove your own tags';
	tagButton.addEventListener('click', () => {
		if (!targets.some((target) => selectedItems().includes(target))) select(cursor, false, false);
		editTags();
	});
}

/** A firmware's Screen, Run Native, Flash to FM-1 and Editor chips. */
function detailsFirmware(collect: HTMLElement, item: CatalogItem): void {
	const chip = (label: string, title: string, message: FromBrowser, className = 'chip more') => {
		const node = collect.appendChild(el('button', className, label));
		node.title = title;
		node.addEventListener('click', () => post(message));
	};
	if (item.runtime !== 'hardware' && item.runtime !== 'fwsc') chip('Screen...', "Show the firmware's display, run without sound", { type: 'screen', id: item.id });
	if (item.id === 'firmware:shrub' || item.id === 'firmware:shrub-midi' || (item.runtime === 'fwsc' && !item.externalUrl)) {
		const running = nativeRunning.has(item.id.slice('firmware:'.length));
		const title = running ? 'Stop the running native fm1-live emulator' : 'Run natively in fm1-live (240 MHz JIT on Windows, macOS, Linux)';
		chip(running ? 'Stop Native' : 'Run Native', title, { type: 'runNative', id: item.id }, `chip ${running ? 'on' : 'more'}`);
	}
	if (flashEnabled && (item.runtime === 'fwsc' || item.runtime === 'hardware'))
		chip('Flash to FM-1...', 'Experimental (use at your own risk): flash this .fwsc firmware to a connected M-VAVE FM-1 over USB-MIDI SysEx', { type: 'flashHardware', id: item.id });
	if (item.editorUrl) chip('Editor...', `Open ${item.editorUrl}`, { type: 'openEditor', id: item.id });
}

/** The item's collections and tags as chips; a tag filters by it. */
function detailsTags(item: CatalogItem): void {
	const tags = tagsOf(item, user);
	const colors = colorsOf(item, user);
	if (!tags.length && !colors.length) return;
	const box = details.appendChild(el('div', 'tags'));
	for (const color of colors) {
		const chip = box.appendChild(el('span', 'chip on', user.colorNames[color - 1]));
		chip.style.background = colorVar(color);
	}
	for (const tag of tags) {
		const chip = box.appendChild(el('span', `chip${filter.chips.includes(tag) ? ' on' : ''}`, tag));
		chip.title = 'Filter by this tag';
		chip.addEventListener('click', () => toggleChip(tag, true));
	}
}

/** The item's picture, description, fields and code (the first 30 lines). */
function detailsBody(item: CatalogItem): void {
	if (item.image) {
		const picture = details.appendChild(el('img', 'picture'));
		picture.src = item.image;
		picture.alt = `The screen of ${item.label}`;
	}
	if (item.description) details.appendChild(el('p', '', item.description));
	const fields = (item.fields ?? []).filter((field) => !['details', 'tags', 'category'].includes(field.name));
	if (fields.length) {
		const table = details.appendChild(el('table'));
		for (const field of fields) {
			const tr = table.appendChild(el('tr'));
			tr.appendChild(el('td', '', field.name));
			tr.appendChild(el('td', '', field.value));
		}
	}
	if (item.code) {
		const lines = item.code.split('\n');
		details.appendChild(el('pre', '', lines.length > 30 ? `${lines.slice(0, 30).join('\n')}\n// ... ${lines.length - 30} more lines` : item.code));
	}
}

// ---- selection and keys -----------------------------------------------------------------

function select(index: number, add: boolean, range: boolean): void {
	if (range && anchor >= 0) {
		if (!add) selection.clear();
		for (const row of rows.slice(Math.min(anchor, index), Math.max(anchor, index) + 1)) if (row.type !== 'heading') selection.add(rowKey(row));
	} else if (add) {
		const key = rowKey(must(rows[index], 'the selected row'));
		if (selection.has(key)) selection.delete(key);
		else selection.add(key);
		anchor = index;
	} else {
		selection.clear();
		const row = must(rows[index], 'the selected row');
		if (row.type !== 'heading') selection.add(rowKey(row));
		anchor = index;
	}
	cursor = index;
	drawRows();
	drawDetails();
}

function moveCursor(index: number, extend: boolean): void {
	if (!rows.length) return;
	index = Math.max(0, Math.min(rows.length - 1, index));
	select(index, false, extend);
	const height = heightAt(index);
	const top = tops[index] ?? 0;
	if (top < resultsBox.scrollTop) resultsBox.scrollTop = top;
	else if (top + height > resultsBox.scrollTop + resultsBox.clientHeight) resultsBox.scrollTop = top + height - resultsBox.clientHeight;
	drawRows();
}

function onRowClick(index: number, event: MouseEvent): void {
	resultsBox.focus();
	const row = rows[index];
	if (!row) return;
	if (swap && row.type !== 'heading') {
		select(index, false, false);
		return post({ type: 'hotSwapPick', id: row.item.id });
	}
	if (row.type === 'heading' && !event.ctrlKey && !event.shiftKey) {
		cursor = index;
		return toggleHeading(row);
	}
	select(index, event.ctrlKey || event.metaKey, event.shiftKey);
	// A click plays a sound when preview is on. It never types: that is Enter, a double
	// click (not on a snippet, which opens) or the insert button.
	if (preview && !event.ctrlKey && !event.shiftKey && row.type !== 'heading' && row.item.sound) playRow(row);
}

function playRow(row: Row): void {
	if (row.type === 'heading' || !row.item.sound) return;
	const key = rowKey(row);
	setPreviewing(key);
	const trim = trims.get(key);
	if (trim && (trim.begin > 0.005 || trim.end < 0.995) && row.item.urls?.length) {
		const idx = row.type === 'variation' ? row.index : 0;
		const url = must(row.item.urls[((idx % row.item.urls.length) + row.item.urls.length) % row.item.urls.length], 'the sample url');
		void playPreview({ kind: 'sample', url, begin: trim.begin, end: trim.end }, (text) => post({ type: 'log', message: text }));
		return;
	}
	post({ type: 'play', id: row.item.id, index: row.type === 'variation' ? row.index : undefined });
}

/**
 * A double click: a song or a snippet opens its file, anything else is what Enter does.
 * Enter still types a snippet, so the keyboard keeps a way to insert one.
 */
function openRow(row: Row | undefined): void {
	// A double click in the hot-swap's list keeps that sound (the first click picked it), as Enter does.
	if (swap) return post({ type: 'hotSwapEnd', keep: true });
	if (row?.type !== 'heading' && row?.item.kind === 'snippet') return post({ type: 'open', id: row.item.id });
	activate(row);
}

/** Enter: a song opens, anything else is typed at the cursor of the editor. */
function activate(row: Row | undefined): void {
	if (!row) return;
	if (row.type === 'heading') return row.insert ? post({ type: 'insertText', text: row.insert }) : toggleHeading(row);
	if (opens(row.item)) return post({ type: 'open', id: row.item.id });
	post({ type: 'insert', id: row.item.id, index: row.type === 'variation' ? row.index : undefined });
}

function toggleHeading(row: Extract<Row, { type: 'heading' }>): void {
	headings[row.key] = !row.open;
	keep();
	buildRows();
	drawRows();
}

function toggleItem(item: CatalogItem): void {
	if (openItems.has(item.id)) openItems.delete(item.id);
	else openItems.add(item.id);
	buildRows();
	drawRows();
}

function selectedItems(): CatalogItem[] {
	const ids = new Set<string>();
	const list: CatalogItem[] = [];
	for (const row of rows) {
		if (row.type === 'heading' || !selection.has(rowKey(row)) || ids.has(row.item.id)) continue;
		ids.add(row.item.id);
		list.push(row.item);
	}
	return list;
}

function onResultsKey(event: KeyboardEvent): void {
	const row = rows[cursor];
	if (swap && swapKey(event)) return;
	if (event.key === 'F2' && row && row.type === 'item' && renamable(row.item)) {
		event.preventDefault();
		return startRename(row.item.id);
	}
	switch (event.key) {
		case 'ArrowDown':
			event.preventDefault();
			return moveCursor(cursor + 1, event.shiftKey);
		case 'ArrowUp':
			event.preventDefault();
			if (cursor <= 0) return focusSearch();
			return moveCursor(cursor - 1, event.shiftKey);
		case 'Home':
			event.preventDefault();
			return moveCursor(0, false);
		case 'End':
			event.preventDefault();
			return moveCursor(rows.length - 1, false);
		case 'PageDown':
		case 'PageUp': {
			event.preventDefault();
			const page = Math.max(1, Math.floor(resultsBox.clientHeight / rowHeight()) - 1);
			return moveCursor(cursor + (event.key === 'PageDown' ? page : -page), event.shiftKey);
		}
		case 'ArrowRight':
			event.preventDefault();
			if (row?.type === 'heading' && !row.open) return toggleHeading(row);
			if (row?.type === 'item' && row.item.count && !openItems.has(row.item.id)) return toggleItem(row.item);
			return moveCursor(cursor + 1, false);
		case 'ArrowLeft': {
			event.preventDefault();
			if (row?.type === 'heading' && row.open) return toggleHeading(row);
			if (row?.type === 'item' && openItems.has(row.item.id)) return toggleItem(row.item);
			for (let i = cursor - 1; i >= 0; i--) if (rows[i]?.type === 'heading' || (row?.type === 'variation' && rows[i]?.type === 'item')) return moveCursor(i, false);
			return;
		}
		case 'Enter':
			event.preventDefault();
			return activate(row);
		case ' ':
			event.preventDefault();
			return row ? playRow(row) : undefined;
	}
	if (/^[0-7]$/.test(event.key) && !event.ctrlKey && !event.altKey && !event.metaKey) {
		event.preventDefault();
		colorKey(Number(event.key));
	}
}

/** Up and Down step the hot-swap, Enter keeps what it put in. True when the key was one of them. */
function swapKey(event: KeyboardEvent): boolean {
	if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
		event.preventDefault();
		post({ type: 'hotSwapStep', delta: event.key === 'ArrowDown' ? 1 : -1 });
		return true;
	}
	if (event.key !== 'Enter') return false;
	event.preventDefault();
	post({ type: 'hotSwapEnd', keep: true });
	return true;
}

/** Keys 1 to 7 put a color on the selected rows, 0 takes them off. */
function colorKey(color: number): void {
	const targets = selectedItems();
	if (!targets.length) return;
	// A color that every selected row has is taken off; otherwise it is put on all of them.
	const on = color === 0 ? false : !targets.every((item) => colorsOf(item, user).includes(color));
	post({ type: 'color', ids: targets.map((item) => item.id), color, on });
}

// ---- menus and dialogs ------------------------------------------------------------------

type MenuEntry = { label: string; run: () => void } | 'separator' | 'colors';

function menuFor(row: Row): MenuEntry[] {
	if (row.type === 'heading') {
		return [
			...(row.insert ? [{ label: `Insert ${row.insert}`, run: () => post({ type: 'insertText', text: row.insert! }) }] : []),
			{ label: row.open ? 'Close' : 'Open', run: () => toggleHeading(row) },
		];
	}
	const { item } = row;
	const index = row.type === 'variation' ? row.index : undefined;
	const entries: MenuEntry[] = ['colors', 'separator'];
	if (item.sound) entries.push({ label: 'Play once', run: () => playRow(row) });
	if (opens(item)) entries.push({ label: item.kind === 'render' || item.kind === 'tutorial' ? 'Play' : 'Open', run: () => post({ type: 'open', id: item.id }) });
	else if (item.available) entries.push({ label: 'Install', run: () => post({ type: 'install', id: item.id }) });
	else entries.push({ label: 'Insert at the cursor', run: () => post({ type: 'insert', id: item.id, index }) });
	if (item.kind === 'song') entries.push({ label: 'Insert at the cursor', run: () => post({ type: 'insertSong', id: item.id }) });
	if (item.kind === 'function' && item.code) entries.push({ label: 'Insert an example', run: () => post({ type: 'insertText', text: item.code! }) });
	if (item.kind === 'snippet') entries.push({ label: 'Open the file', run: () => post({ type: 'open', id: item.id }) });
	if (item.kind === 'firmware' && item.runtime !== 'hardware' && item.runtime !== 'fwsc') entries.push({ label: 'Show the screen', run: () => post({ type: 'screen', id: item.id }) });
	if (item.kind === 'firmware' && (item.id === 'firmware:shrub' || item.id === 'firmware:shrub-midi' || item.runtime === 'fwsc')) {
		const running = nativeRunning.has(item.id.slice('firmware:'.length));
		entries.push({ label: running ? 'Stop native fm1-live' : 'Run natively (fm1-live)', run: () => post({ type: 'runNative', id: item.id }) });
	}
	if (flashEnabled && item.kind === 'firmware' && (item.runtime === 'fwsc' || item.runtime === 'hardware')) {
		entries.push({ label: 'Flash to FM-1 hardware (experimental)...', run: () => post({ type: 'flashHardware', id: item.id }) });
	}
	if (item.kind === 'firmware' && item.editorUrl) entries.push({ label: 'Open synth editor', run: () => post({ type: 'openEditor', id: item.id }) });
	if (renamable(item)) {
		// The Explorer's menu for a song or a snippet file, with both Reveal entries.
		entries.push(
			'separator',
			{ label: 'Rename... (F2)', run: () => startRename(item.id) },
			{ label: 'Reveal in Explorer', run: () => post({ type: 'reveal', id: item.id, os: false }) },
			{ label: 'Reveal in File Explorer', run: () => post({ type: 'reveal', id: item.id, os: true }) },
			{ label: 'Copy path', run: () => post({ type: 'copyPath', id: item.id }) },
			{ label: 'Delete...', run: () => post({ type: 'delete', id: item.id }) },
			'separator',
		);
	}
	entries.push({ label: opens(item) ? 'Copy the relative path' : item.kind === 'snippet' ? 'Copy the code' : 'Copy the name', run: () => post({ type: 'copy', id: item.id, index }) });
	entries.push('separator', { label: 'Edit tags...', run: () => editTags() });
	return entries;
}

/** Songs and snippets are files: they rename, delete and reveal as in the Explorer (#5). */
function renamable(item: CatalogItem): boolean {
	return item.kind === 'song' || item.kind === 'snippet';
}

/**
 * The inline rename: a field over the row's name, with the name without `.strudel` selected. Enter renames, Escape or
 * a click away gives up. Over the row and not inside it: the rows are drawn again on every scroll, and the field would go
 * with them.
 */
function startRename(id: string): void {
	const index = rows.findIndex((row) => row.type === 'item' && row.item.id === id);
	renaming = id;
	if (index < 0) return; // Placed when the row comes (a new track's items are on their way).
	moveCursor(index, false);
	const item = (rows[index] as Extract<Row, { type: 'item' }>).item;
	renameBox?.remove();
	const input = (renameBox = resultsBox.appendChild(el('input', 'rename-box')));
	input.type = 'text';
	input.spellcheck = false;
	input.value = item.kind === 'snippet' ? item.id.slice('snippet:'.length).split('/').pop()! : item.label;
	let done = false;
	const finish = (keep: boolean) => {
		if (done) return;
		done = true;
		const name = input.value.trim();
		input.remove();
		if (renameBox === input) renameBox = undefined;
		renaming = undefined;
		resultsBox.focus();
		if (keep && name && name !== item.label) post({ type: 'rename', id, name });
	};
	input.addEventListener('keydown', (event) => {
		event.stopPropagation();
		if (event.key === 'Enter') finish(true);
		else if (event.key === 'Escape') finish(false);
	});
	input.addEventListener('blur', () => finish(true));
	placeRename();
	input.focus();
	input.select();
}

/** Keeps the rename field over its row as the list scrolls; starts one that waited for its row. */
function placeRename(): void {
	if (!renaming) return;
	const index = rows.findIndex((row) => row.type === 'item' && row.item.id === renaming);
	if (!renameBox) {
		if (index >= 0) startRename(renaming);
		return;
	}
	if (index < 0) return;
	// The list is the positioned box that scrolls: a top in its content scrolls with the rows.
	renameBox.style.top = `${tops[index] ?? 0}px`;
}

function openMenu(event: MouseEvent, entries: MenuEntry[]): void {
	closeMenu();
	menu = document.body.appendChild(el('div', 'menu'));
	for (const entry of entries) {
		if (entry === 'separator') menu.appendChild(el('div', 'menu-sep'));
		else if (entry === 'colors') {
			const line = menu.appendChild(el('div', 'menu-colors'));
			const targets = selectedItems();
			for (let color = 1; color <= COLOR_COUNT; color++) {
				const all = targets.length > 0 && targets.every((item) => colorsOf(item, user).includes(color));
				const dot = line.appendChild(el('span', `dot${all ? ' active' : ''}`));
				dot.style.background = colorVar(color);
				dot.title = `${user.colorNames[color - 1]} (${color})`;
				dot.addEventListener('click', () => {
					post({ type: 'color', ids: targets.map((item) => item.id), color, on: !all });
					closeMenu();
				});
			}
			const clear = menu.appendChild(el('div', 'menu-item', 'Remove colors (0)'));
			clear.addEventListener('click', () => {
				post({ type: 'color', ids: targets.map((item) => item.id), color: 0, on: false });
				closeMenu();
			});
		} else {
			const item = menu.appendChild(el('div', 'menu-item', entry.label));
			item.addEventListener('click', () => {
				closeMenu();
				entry.run();
			});
		}
	}
	placeAt(menu, event.clientX, event.clientY);
}

function closeMenu(): void {
	menu?.remove();
	menu = undefined;
}

function closePopups(): void {
	setFilterOpen(false);
	closeMenu();
	closePopover();
	dialog?.remove();
	dialog = undefined;
}

// A click outside the Filter popup and its button closes it.
document.addEventListener('mousedown', (event) => {
	if (!filterOpen) return;
	const target = event.target as HTMLElement | null;
	if (target?.closest('.filter-pop') || target?.closest('.filter-button')) return;
	setFilterOpen(false);
});

document.addEventListener('mousedown', (event) => {
	if (!popover || !popoverPinned) return;
	const target = event.target as HTMLElement | null;
	if (target?.closest('.plugin-popover') || target?.closest('.info-btn')) return;
	closePopover();
});

function openDialog(title: string, body: (into: HTMLElement) => void, ok: string, onOk: () => void): void {
	closePopups();
	dialog = document.body.appendChild(el('div', 'dialog'));
	dialog.appendChild(el('h4', '', title));
	body(dialog);
	const buttons = dialog.appendChild(el('div', 'buttons'));
	buttons.appendChild(el('button', '', 'Cancel')).addEventListener('click', closePopups);
	const primary = buttons.appendChild(el('button', 'primary', ok));
	primary.addEventListener('click', () => {
		onOk();
		closePopups();
	});
	dialog.addEventListener('keydown', (event) => {
		if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'INPUT' && (event.target as HTMLInputElement).type === 'text') primary.click();
	});
	dialog.querySelector<HTMLInputElement>('input[type=text]')?.focus();
}

function textField(into: HTMLElement, value: string, placeholder: string): HTMLInputElement {
	const input = into.appendChild(el('input'));
	input.type = 'text';
	input.value = value;
	input.placeholder = placeholder;
	return input;
}

function renameColor(color: number): void {
	let input: HTMLInputElement;
	const name = user.colorNames[color - 1] ?? '';
	openDialog(`Rename the color "${name}"`, (into) => (input = textField(into, name, 'Name')), 'Rename', () =>
		post({ type: 'renameColor', color, name: input.value }),
	);
}

function applySearch(saved: SavedSearch): void {
	setFilter({ category: saved.category, scope: undefined, query: saved.query, chips: [...saved.chips], color: saved.color, place: saved.place, builtin: saved.builtin });
	searchbarSync();
}

function searchbarSync(): void {
	search.value = filter.query;
}

function saveSearch(): void {
	let input: HTMLInputElement;
	const proposal = filter.query.trim() || filter.chips.map((chip) => chip.slice(chip.indexOf('/') + 1)).join(' ') || (filter.color ? (user.colorNames[filter.color - 1] ?? '') : 'My search');
	openDialog('Save this search under Collections', (into) => (input = textField(into, proposal, 'Name')), 'Save', () => {
		const name = input.value.trim();
		if (name) post({ type: 'saveSearch', search: { name, query: filter.query, category: filter.category, place: filter.place, builtin: filter.builtin, color: filter.color, chips: [...filter.chips] } });
	});
}

/**
 * Free tags of the selected rows: checkboxes for every free tag in use, and a field for a
 * new one. A box that only some rows have starts half checked, and stays that way unless
 * it is clicked.
 */
function editTags(): void {
	const targets = selectedItems();
	if (!targets.length) return;
	const known = new Set<string>();
	for (const item of items) for (const tag of tagsOf(item, user)) if (tag.startsWith('Tag/')) known.add(tag);
	const boxes: { tag: string; input: HTMLInputElement; mixed: boolean }[] = [];
	let fresh: HTMLInputElement;
	openDialog(
		targets.length === 1 ? `Tags of "${targets[0]?.label}"` : `Tags of ${targets.length} items`,
		(into) => {
			for (const tag of [...known].sort((a, b) => a.localeCompare(b))) {
				const have = targets.filter((item) => tagsOf(item, user).includes(tag)).length;
				const label = into.appendChild(el('label'));
				const input = label.appendChild(el('input'));
				input.type = 'checkbox';
				input.checked = have === targets.length;
				input.indeterminate = have > 0 && have < targets.length;
				const entry = { tag, input, mixed: input.indeterminate };
				input.addEventListener('change', () => (entry.mixed = false));
				boxes.push(entry);
				label.appendChild(el('span', '', tag.slice(4)));
			}
			fresh = textField(into, '', 'New tags, separated by commas');
		},
		'Apply',
		() => {
			const add = boxes.filter((b) => !b.mixed && b.input.checked).map((b) => b.tag);
			const remove = boxes.filter((b) => !b.mixed && !b.input.checked).map((b) => b.tag);
			for (const word of fresh.value.split(',').map((w) => w.trim()).filter(Boolean)) add.push(`Tag/${word}`);
			post({ type: 'tags', ids: targets.map((item) => item.id), add, remove });
		},
	);
}

// ---- messages ---------------------------------------------------------------------------

function initFromHost(message: Extract<ToBrowser, { type: 'init' }>): void {
	filter = message.filter;
	items = message.items;
	user = message.user;
	preview = message.preview;
	flashEnabled = !!message.flashEnabled;
	app.hidden = false;
	searchbarSync();
	initialized = true;
	history.seed(snapshot());
	update();
}

/** Panes, the filter's box and a row selected (with its menu open) as the host asks, for the pictures of the docs. */
function stageFromHost(message: Extract<ToBrowser, { type: 'stage' }>): void {
	Object.assign(panes, message.panes ?? {});
	if (message.filterOpen !== undefined) setFilterOpen(message.filterOpen);
	update();
	const index = message.select ? rows.findIndex((row) => row.type !== 'heading' && row.item.id === message.select) : -1;
	if (index >= 0) moveCursor(index, false);
	// The right-click menu of that row, where a right click would open it: for the pictures.
	if (index >= 0 && message.menu) {
		const box = resultsBox.getBoundingClientRect();
		const y = box.top + (tops[index] ?? 0) - resultsBox.scrollTop + rowHeight() / 2;
		openMenu(new MouseEvent('contextmenu', { clientX: box.left + 60, clientY: y }), menuFor(must(rows[index], 'the selected row')));
	}
}

/** Hot-swap starts or ends: Contents shows the sound being swapped, with the keyboard in the results. */
function hotSwapFromHost(message: Extract<ToBrowser, { type: 'hotSwap' }>): void {
	swap = message.swap;
	if (swap) {
		closePopups();
		panes.contents = true;
		showContents();
	}
	update();
	if (!swap) return;
	const current = swap.current;
	const index = rows.findIndex((row) => row.type !== 'heading' && row.item.id === current);
	if (index >= 0) moveCursor(index, false);
	else {
		selection.clear();
		drawRows();
	}
	resultsBox.focus();
}

function filterFromHost(message: Extract<ToBrowser, { type: 'filter' }>): void {
	filter = message.filter;
	searchbarSync();
	headings = {};
	// A filter set by a command or the test: Contents shows it, and the tree unfolds to it, as a click would.
	if (message.show) {
		showContents();
		const parent = parentOf(filter.category);
		if (parent) tree.add(parent);
		if (filter.group || CATEGORIES.some((c) => parentOf(c.id) === filter.category)) tree.add(filter.category);
	}
	record();
	update();
}

window.addEventListener('message', (event: MessageEvent<ToBrowser>) => {
	const message = event.data;
	switch (message.type) {
		case 'init':
			return initFromHost(message);
		case 'items':
			items = message.items;
			return update();
		case 'user':
			user = message.user;
			return update();
		case 'preview':
			preview = message.on;
			return update();
		case 'focusSearch':
			return focusSearch();
		case 'controls':
			return showControls(message.state);
		case 'playPreview':
			if (message.plan.duration) setPreviewing(previewingKey, Math.ceil((message.plan.duration + 0.5) * 1000));
			return void playPreview(message.plan, (text) => post({ type: 'log', message: text }));
		case 'stopPreview':
			setPreviewing(undefined);
			return stopPreview();
		case 'nativeRunning':
			nativeRunning = new Set(message.ids);
			return update();
		case 'flashEnabled':
			flashEnabled = message.on;
			return update();
		case 'stage':
			return stageFromHost(message);
		case 'hotSwap':
			return hotSwapFromHost(message);
		case 'rename':
			return startRename(message.id);
		case 'filter':
			return filterFromHost(message);
	}
});
update();
post({ type: 'ready' });
