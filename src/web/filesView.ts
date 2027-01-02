// The Files view: the user's own files, in the browser's storage, and under them the demos and examples that come with strdltn,
// which open as a copy. Each can be opened, renamed, deleted and downloaded, and files of the computer can be dropped in.
import { type ExampleSong, SONGS_PAGE } from '../shared/builtIn';
import type { FileAction, FileInfo } from '../host/web/protocol';
import { showMenu, showMenuUnder, type MenuEntry } from '../ui/menu';
import { el } from '../ui/dom';
import { fileIcon } from './fileKinds';
import type { Host } from './host';
import { iconHtml } from './icons';
import { pickFiles, readUploads } from './prompts';
import { redraw } from './redraw';

const KEY = 'strdltn.folders';
/** The examples are folded: kept only then, as a first visit shows them. */
const EXAMPLES_KEY = 'strdltn.examplesFolded';
const parentOf = (path: string) => path.split('/').slice(0, -1).join('/');
const nameOf = (path: string) => path.split('/').pop() ?? path;

/** What a list of files says of a folder that is a clone of a repository. */
export interface FolderSign {
	text: string;
	title: string;
	/** Something waits for the user. */
	waits: boolean;
	open(): void;
}

const megabytes = (bytes = 0) => `${Math.round(bytes / 1e6)} MB`;

/** What the browser promised about the page's storage, for the user to read. */
async function storageLine(): Promise<string> {
	const { storage } = navigator;
	if (!storage?.persisted) return '';
	const [kept, { usage }] = await Promise.all([storage.persisted(), storage.estimate()]);
	const used = `${megabytes(usage)} used, with the sounds kept for a time without a network.`;
	return kept ? `The browser will not clear them by itself. ${used}` : `The browser may clear them when the disk is full: install strdltn as an app, and download a copy now and then. ${used}`;
}

let asked = false;
/** Asks the browser not to clear the page's storage when the disk is full. Once there is something to lose, as some browsers ask the user. */
function keepStorage(): void {
	if (asked) return;
	asked = true;
	void navigator.storage?.persist?.();
}

export class FilesView {
	readonly root = el('div', 'files');
	readonly buttons = el('div', 'actions');
	private readonly rows = el('div', 'file-rows');
	private readonly examples = el('div', 'file-examples');
	private examplesAsked = false;
	private readonly note = el('p', 'files-note');
	private readonly storage = el('p', 'files-note');
	private files: FileInfo[] = [];
	private readonly open = new Set<string>(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]);
	private active: string | undefined;
	/** Of a folder, by its path. */
	sign: (folder: string) => FolderSign | undefined = () => undefined;

	/** `opened`: a file was asked for, also one that is in front already. */
	constructor(
		private readonly host: Host,
		private readonly opened: () => void,
	) {
		const list = el('div', 'file-list');
		list.append(this.rows, this.examples);
		this.root.append(list, this.note, this.storage);
		host.on('files', ({ files }) => {
			this.files = files;
			this.draw();
		});
		host.on('tabs', ({ tabs, active }) => {
			this.active = tabs.find((tab) => tab.id === active)?.path;
			// An example that was changed is in no file yet, and would be lost as well.
			if (tabs.some(({ unsaved }) => unsaved)) keepStorage();
			this.draw();
			void this.askExamples();
		});
		this.button('new-file', 'New file', () => this.act({ action: 'newFile', folder: '' }));
		this.button('new-folder', 'New folder', () => this.act({ action: 'newFolder', folder: '' }));
		this.button('upload', 'Add files from your computer (a .zip is unpacked)', () => void this.upload(''));
		this.button('install', 'Download all your files as one .zip', () => this.act({ action: 'downloadAll' }));
		this.root.addEventListener('dragover', (event) => {
			if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
		});
		this.root.addEventListener('drop', (event) => void this.dropped(event));
		this.root.addEventListener('contextmenu', (event) => this.menu(event));
	}

	private act(request: FileAction): void {
		this.host.post({ type: 'file', request });
		if (request.action === 'open') this.opened();
	}

	button(icon: string, title: string, run: () => void): HTMLButtonElement {
		const button = this.buttons.appendChild(el('button', 'action'));
		button.innerHTML = iconHtml(icon);
		button.title = title;
		button.addEventListener('click', run);
		return button;
	}

	private async upload(folder: string): Promise<void> {
		const files = await pickFiles([], true);
		if (files?.length) this.act({ action: 'upload', folder, files });
	}

	private async dropped(event: DragEvent): Promise<void> {
		const files = event.dataTransfer?.files;
		if (!files?.length) return;
		event.preventDefault();
		const path = this.at(event.target as Element)?.path ?? '';
		const folder = this.files.find((file) => file.path === path)?.folder ? path : parentOf(path);
		this.act({ action: 'upload', folder, files: await readUploads(files) });
	}

	private at(target: Element): FileInfo | undefined {
		const path = target.closest<HTMLElement>('.file-row')?.dataset.path;
		return this.files.find((file) => file.path === path);
	}

	private menu(event: MouseEvent): void {
		event.preventDefault();
		const file = this.at(event.target as Element);
		showMenu(event.clientX, event.clientY, this.entries(file));
	}

	private entries(file: FileInfo | undefined): MenuEntry[] {
		const folder = file ? (file.folder ? file.path : parentOf(file.path)) : '';
		const inside: MenuEntry[] = [
			{ label: 'New file...', run: () => this.act({ action: 'newFile', folder }) },
			{ label: 'New folder...', run: () => this.act({ action: 'newFolder', folder }) },
			{ label: 'Add files from your computer...', run: () => void this.upload(folder) },
		];
		if (!file) return inside;
		const { path } = file;
		return [
			...(file.folder ? inside : [{ label: 'Open', run: () => this.act({ action: 'open', path }) }]),
			'separator',
			{ label: file.folder ? 'Download as .zip' : 'Download', run: () => this.act({ action: 'download', path }) },
			'separator',
			{ label: 'Rename...', run: () => this.act({ action: 'rename', path }) },
			{ label: 'Delete...', run: () => this.act({ action: 'delete', path }) },
		];
	}

	draw(): void {
		const byFolder = new Map<string, FileInfo[]>();
		for (const file of this.files) byFolder.set(parentOf(file.path), [...(byFolder.get(parentOf(file.path)) ?? []), file]);
		const rows: HTMLElement[] = [];
		const walk = (folder: string, depth: number) => {
			const inside = (byFolder.get(folder) ?? []).filter((file) => !(depth === 0 && file.path === '.strdltn'));
			inside.sort((a, b) => Number(b.folder) - Number(a.folder) || a.path.localeCompare(b.path, undefined, { numeric: true }));
			for (const file of inside) {
				rows.push(this.row(file, depth));
				if (file.folder && this.open.has(file.path)) walk(file.path, depth + 1);
			}
		};
		walk('', 0);
		redraw(this.rows, rows);
		const own = this.files.filter((file) => !file.folder && !file.path.startsWith('.strdltn/')).length;
		if (own) keepStorage();
		this.note.textContent = `Your files stay in this browser, on this device. ${own ? 'Download all makes a copy of them.' : 'There are none yet: open an example and save it with Ctrl+S.'}`;
		void storageLine().then((line) => this.storage.replaceChildren(line));
	}

	/** Once the host runs, which its first list of tabs says. */
	private async askExamples(): Promise<void> {
		if (this.examplesAsked) return;
		this.examplesAsked = true;
		this.drawExamples((await this.host.ask('strdltn.examples')) as ExampleSong[]);
	}

	private drawExamples(songs: readonly ExampleSong[]): void {
		if (!songs.length) return;
		const folded = localStorage.getItem(EXAMPLES_KEY) !== null;
		const line = (html: string, text: string, title: string, run: () => void, className = '') => {
			const row = el('div', `example-row ${className}`);
			const name = row.appendChild(el('button', 'file-name'));
			name.innerHTML = html;
			name.append(el('span', undefined, text));
			name.title = title;
			name.addEventListener('click', run);
			return row;
		};
		const fold = () => {
			if (folded) localStorage.removeItem(EXAMPLES_KEY);
			else localStorage.setItem(EXAMPLES_KEY, 'yes');
			this.drawExamples(songs);
		};
		const open = ({ name }: ExampleSong) => {
			this.host.run('strdltn.openExample', name);
			this.opened();
		};
		const head = line(`<span class="fold${folded ? '' : ' open'}">${iconHtml('chevron')}</span>`, 'Demos and examples', 'Songs that come with strdltn. One opens as a copy: save it with Ctrl+S to keep what you change', fold, 'examples-head');
		head.append(Object.assign(el('a', 'examples-source', 'GitHub'), { href: SONGS_PAGE, target: '_blank', rel: 'noopener noreferrer', title: 'Their files, with the samples they use' }));
		this.examples.replaceChildren(
			head,
			...(folded ? [] : songs.map((song) => line(fileIcon(`${song.name}.strudel`), song.title, song.details || song.title, () => open(song)))),
		);
	}

	private row(file: FileInfo, depth: number): HTMLElement {
		const { path, folder } = file;
		const open = this.open.has(path);
		const row = el('div', `file-row${path === this.active ? ' active' : ''}`);
		row.dataset.path = path;
		row.style.setProperty('--depth', String(depth));
		const name = el('button', 'file-name');
		name.innerHTML = folder ? `<span class="fold${open ? ' open' : ''}">${iconHtml('chevron')}</span>` : fileIcon(path);
		name.append(el('span', undefined, nameOf(path)));
		name.title = path;
		name.addEventListener('click', () => (folder ? this.toggle(path) : this.act({ action: 'open', path })));
		const more = el('button', 'action');
		more.innerHTML = iconHtml('more');
		more.title = 'More';
		more.addEventListener('click', () => showMenuUnder(more.getBoundingClientRect(), this.entries(this.at(more)), 'end'));
		const sign = folder ? this.sign(path) : undefined;
		row.append(name, ...(sign ? [this.signButton(sign)] : []), more);
		return row;
	}

	private signButton({ text, title, waits, open }: FolderSign): HTMLElement {
		const button = el('button', `file-clone${waits ? ' waits' : ''}`, text);
		button.title = title;
		button.addEventListener('click', open);
		return button;
	}

	private toggle(path: string): void {
		if (!this.open.delete(path)) this.open.add(path);
		localStorage.setItem(KEY, JSON.stringify([...this.open]));
		this.draw();
	}
}
