// The import of a sample pack, over the Browser: it asks for a folder, files or a zip, shows how the sounds were sorted,
// lets the hand change that, and copies them. Nothing is written before Import. What it does is in importRun.ts.
import { type PackPlan, sortFiles } from '../shared/packImport.ts';
import type { PackAnswer, PackQuestion, ToPackImport } from '../shared/packMessages.ts';
import { PACK_CATEGORIES, type PackCategory } from '../shared/packRules.ts';
import { takeFileDrops } from '../ui/audioFiles.ts';
import { el } from '../ui/dom.ts';
import { droppedFiles, type Given, packOf, picksFolders, pickFiles, playsHere, type SourceFile } from '../ui/givenFiles.ts';
import { layerOpened } from '../ui/layer.ts';
import { type MenuEntry, showMenuUnder } from '../ui/menu.ts';
import { closePopover } from '../ui/popover.ts';
import type { App } from './app.ts';
import { button } from './button.ts';
import { icon } from './icons.ts';
import { ImportRun, type Sound } from './importRun.ts';

const TITLE = 'Import a sample pack';
/** The name is looked up in the samples folder when the typing stops. */
const TYPING_MS = 350;
const LEFT_OUT = 'Left out';

type Group = (typeof PACK_CATEGORIES)[number] | undefined;

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const sizeOf = (bytes: number): string => (bytes < 2 ** 20 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 2 ** 20).toFixed(1)} MB`);
const textButton = (label: string, run: () => unknown, className = ''): HTMLButtonElement => {
	const node = el('button', className, label);
	node.addEventListener('click', run);
	return node;
};

export class ImportSheet {
	private readonly root = el('section', 'pack-import');
	private readonly body = el('div', 'pack-body');
	private readonly name = el('input');
	private readonly foot = el('div', 'pack-foot');
	private readonly groups = new Set<string>();
	private readonly waiting = new Map<number, (answer: PackAnswer) => void>();
	private asked = 0;
	private run: ImportRun | undefined;
	private gone: (() => void) | undefined;
	private typing: ReturnType<typeof setTimeout> | undefined;
	private frame: number | undefined;
	/** A line for the start: why what was given is no pack. */
	private note = '';
	private reading = false;

	constructor(
		private readonly app: App,
		browser: HTMLElement,
	) {
		this.root.hidden = true;
		this.root.setAttribute('role', 'dialog');
		this.root.setAttribute('aria-label', TITLE);
		this.root.tabIndex = -1;
		const head = el('div', 'pack-head');
		head.append(el('h3', '', TITLE), button('close', 'Close (Esc)', () => this.close()));
		this.name.type = 'text';
		this.name.spellcheck = false;
		this.name.setAttribute('aria-label', 'Name of the pack');
		this.name.addEventListener('input', () => this.typed());
		this.root.append(head, this.body, this.foot);
		this.root.addEventListener('keydown', (event) => this.key(event));
		browser.append(this.root);
		takeFileDrops(
			browser,
			() => true,
			(over) => browser.classList.toggle('takes-files', !!over && !this.busy),
			(_, event) => {
				if (!this.busy) void this.take(() => droppedFiles(event));
			},
		);
	}

	private get busy(): boolean {
		return this.reading || this.run?.phase === 'copying';
	}

	/** Shows the start, or the import that is open already. */
	open(): void {
		if (this.root.hidden) {
			this.root.hidden = false;
			this.gone = layerOpened(() => this.close(), { title: () => TITLE, over: 'browser' });
		}
		this.draw();
		this.root.focus();
	}

	private close(): void {
		if (this.root.hidden) return;
		clearTimeout(this.typing);
		void this.run?.cancel();
		this.run = undefined;
		this.note = '';
		this.root.hidden = true;
		const { gone } = this;
		this.gone = undefined;
		gone?.();
	}

	private key(event: KeyboardEvent): void {
		// The keys of the list behind are not for the sheet.
		event.stopPropagation();
		if (event.key === 'Escape' && !closePopover()) this.close();
	}

	// ---- what the user gives

	/** `given` is called at once: a drop has its files only until its event has ended. */
	private async take(given: () => Promise<Given[]>): Promise<void> {
		const files = given();
		this.open();
		this.reading = true;
		this.note = '';
		this.draw();
		try {
			const list = await files;
			if (list.length) await this.sort(list);
		} catch (error) {
			this.note = `This could not be read: ${(error as Error).message}.`;
		}
		this.reading = false;
		this.draw();
	}

	private async sort(given: Given[]): Promise<void> {
		const { name, files } = await packOf(given);
		const sorting = sortFiles(files, playsHere);
		if (!sorting.sounds.length) {
			this.note = sorting.unplayable ? `There are ${count(sorting.unplayable, 'sound')} in it, in a format that cannot be played here. Turn them into WAV first.` : 'There is no sound in it.';
			return;
		}
		// Closed while the files were read.
		if (this.root.hidden) return;
		void this.run?.cancel();
		const run: ImportRun = new ImportRun(name, sorting, { ask: (question) => this.ask(question), room: () => this.room(), changed: () => this.run === run && this.drawSoon() });
		this.run = run;
		this.groups.clear();
		this.name.value = name;
		void run.look();
	}

	private typed(): void {
		clearTimeout(this.typing);
		// The plan is for the name before: no import until the new one was looked up.
		this.run?.hold();
		this.draw();
		this.typing = setTimeout(() => void this.run?.rename(this.name.value.trim()), TYPING_MS);
	}

	// ---- the host

	private ask(question: PackQuestion): Promise<PackAnswer> {
		const id = ++this.asked;
		return new Promise((resolve) => {
			this.waiting.set(id, resolve);
			this.app.post({ ...question, id });
		});
	}

	answered({ id, answer }: Extract<ToPackImport, { type: 'packAnswer' }>): void {
		this.waiting.get(id)?.(answer);
		this.waiting.delete(id);
	}

	/** Only the web page keeps the files itself, in what the browser gives it. */
	private async room(): Promise<number | undefined> {
		if (!this.app.model.downloads) return undefined;
		const { quota, usage } = (await navigator.storage?.estimate?.()) ?? {};
		return quota === undefined ? undefined : quota - (usage ?? 0);
	}

	// ---- drawing

	/** Once per frame: a thousand small files are a thousand changes. */
	private drawSoon(): void {
		this.frame ??= requestAnimationFrame(() => {
			this.frame = undefined;
			this.draw();
		});
	}

	private draw(): void {
		if (this.root.hidden) return;
		const { run } = this;
		this.root.dataset.phase = run?.phase ?? 'start';
		if (this.reading) this.show([el('p', '', 'Reading the files...')], []);
		else if (!run) this.drawStart();
		else if (run.phase === 'copying') this.drawCopying(run);
		else if (run.phase === 'done') this.drawDone(run);
		else this.drawSorted(run);
	}

	private show(body: HTMLElement[], foot: HTMLElement[]): void {
		const { scrollTop } = this.body;
		// The field stays in the page while it is typed in: taken out, even for a moment, it loses the focus and the word that
		// the keyboard of a phone is putting together.
		const at = body.indexOf(this.name);
		if (at < 0 || this.name.parentNode !== this.body) this.body.replaceChildren(...body);
		else {
			for (const node of [...this.body.childNodes]) if (node !== this.name) node.remove();
			this.name.before(...body.slice(0, at));
			this.name.after(...body.slice(at + 1));
		}
		this.foot.replaceChildren(...foot);
		this.foot.hidden = !foot.length;
		this.body.scrollTop = scrollTop;
	}

	private drawStart(): void {
		const pick = (what: 'folder' | 'files') => async () => {
			const files = await pickFiles(what);
			if (files.length) await this.take(async () => files);
		};
		const choose = el('div', 'pack-choose');
		if (picksFolders()) choose.append(textButton('Choose a folder...', pick('folder'), 'primary'));
		choose.append(textButton('Choose files or a .zip...', pick('files')));
		const intro = el('p', '', 'The sounds are sorted by their names into kicks, snares, hats, loops and so on, and copied into the samples folder of the project. You see the result first, and your own files stay as they are.');
		const note = el('p', 'pack-problem', this.note);
		note.setAttribute('role', 'alert');
		this.show([intro, choose, el('p', 'pack-hint', this.app.model.downloads ? 'Or drop them on the Browser.' : 'Or drop them on the Browser, with Shift held: VS Code keeps a drop without it.'), ...(this.note ? [note] : [])], []);
	}

	private drawSorted(run: ImportRun): void {
		const { plan, phase, problem, progress } = run;
		const label = el('label', '', 'Name of the pack');
		const wrong = el('p', 'pack-problem', problem ?? '');
		wrong.setAttribute('role', 'alert');
		const ready = phase === 'ready';
		const looking = progress.all ? `Comparing files: ${progress.done} of ${progress.all}` : 'Looking at what is there...';
		const sum = ready ? `${count(plan.writes.length, 'sound')}, ${sizeOf(plan.bytes)}, into ${run.folder}` : problem ? '' : looking;
		const go = textButton(`Import ${count(plan.writes.length, 'sound')}`, () => void run.start(), 'primary');
		go.disabled = !ready || !plan.writes.length;
		const other = textButton('Another pack...', () => this.restart());
		this.show([label, this.name, ...(problem ? [wrong] : []), el('p', 'pack-sum', sum), notesOf(run), this.list(run)], [other, go]);
	}

	private restart(): void {
		void this.run?.cancel();
		this.run = undefined;
		this.draw();
	}

	private list(run: ImportRun): HTMLElement {
		const list = el('div', 'pack-groups');
		const twice = new Set(run.plan.twice);
		for (const group of [...PACK_CATEGORIES, undefined]) {
			const sounds = run.sounds.filter(({ category }) => category === group?.id);
			if (sounds.length) list.append(...this.group(run, group, sounds, twice));
		}
		return list;
	}

	private group(run: ImportRun, group: Group, sounds: Sound[], twice: ReadonlySet<Sound>): HTMLElement[] {
		const id = group?.id ?? '';
		const open = this.groups.has(id);
		const head = el('div', 'pack-group');
		head.dataset.category = id;
		const fold = el('button', 'pack-fold');
		const arrow = el('span', `twisty${open ? ' open' : ''}`);
		arrow.innerHTML = icon('chevron');
		fold.append(arrow, el('span', 'label', group?.label ?? LEFT_OUT), el('span', 'word', group ? `${run.pack}_${group.id}` : ''), el('span', 'count', String(sounds.length)));
		fold.setAttribute('aria-expanded', String(open));
		fold.addEventListener('click', () => {
			if (!this.groups.delete(id)) this.groups.add(id);
			this.draw();
		});
		head.append(fold, this.moveButton(run, 'Move all', sounds, group?.id));
		return [head, ...(open ? sounds.map((sound) => this.sound(run, sound, twice.has(sound))) : [])];
	}

	private sound(run: ImportRun, sound: Sound, twice: boolean): HTMLElement {
		const { file, verdict, category } = sound;
		const row = el('div', `pack-sound${twice ? ' twice' : ''}`);
		const name = el('span', 'label', file.path.slice(file.path.lastIndexOf('/') + 1));
		const why = verdict ? `${verdict.by === 'name' ? 'By its name' : `By the folder "${verdict.from}"`}` : 'Neither its name nor its folder says what it is';
		row.title = `${file.path}\n${why}`;
		row.append(name, el('span', 'detail', twice ? 'there already' : verdict ? '' : 'not recognised'), this.moveButton(run, 'Move', [sound], category));
		return row;
	}

	private moveButton(run: ImportRun, label: string, sounds: Sound[], now: PackCategory | undefined): HTMLElement {
		const open = () => {
			const to = (name: string, category: PackCategory | undefined): MenuEntry => ({ label: name, checked: category === now, run: () => run.move(sounds, category) });
			showMenuUnder(node.getBoundingClientRect(), [...PACK_CATEGORIES.map(({ id, label: name }) => to(name, id)), 'separator', to('Leave out', undefined)], 'end', 'pack-menu');
		};
		const node = textButton(label, open, 'chip');
		node.setAttribute('aria-haspopup', 'menu');
		return node;
	}

	private drawCopying({ pack, progress: { done, all } }: ImportRun): void {
		const bar = el('progress');
		bar.max = all;
		bar.value = done;
		const said = el('p', '', `Copying into ${pack}: ${done} of ${all}`);
		this.show([said, bar], [textButton('Cancel', () => void this.run?.cancel())]);
	}

	private drawDone({ pack, plan }: ImportRun): void {
		const code = el('pre', '', examples(pack, plan).join('\n'));
		const hint = el('p', 'pack-hint', 'They are files of this project. On strudel.cc a song finds them when the samples folder is on GitHub: see "Sharing a song with its samples" in the manual.');
		const show = textButton('Show them', () => this.showPack(pack), 'primary');
		// The songs read the folder again, and then the Browser has them: `itemsCame` draws this once more.
		show.disabled = !this.found(pack);
		const listed = show.disabled ? [el('p', 'pack-hint', 'The Browser lists them in a moment, or as soon as a song is open.')] : [];
		this.show([el('p', '', `${count(plan.writes.length, 'sound is', 'sounds are')} in ${pack} now.`), code, ...listed, hint], [textButton('Close', () => this.close()), show]);
	}

	private found(pack: string) {
		return this.app.model.items.find(({ id, place }) => place === 'project' && id.startsWith(`sound:${pack}_`));
	}

	/** The pack in the list: its bank under Drums, or its sounds among the samples when it is no kit. */
	private showPack(pack: string): void {
		const item = this.found(pack);
		this.close();
		this.app.model.go(item?.bank ? { category: 'drums', group: item.group } : { category: 'samples', query: pack });
	}

	/** The sounds of the songs changed: a finished import says whether its own are listed. */
	itemsCame(): void {
		if (this.run?.phase === 'done') this.draw();
	}
}

/** What the user should know before the import: what is not clear, what is left out and why. */
function notesOf({ sounds, sorting, plan, phase }: ImportRun): HTMLElement {
	const notes = el('ul', 'pack-notes');
	const say = (n: number, text: (n: string) => string, one = 'sound') => n && notes.append(el('li', '', text(count(n, one))));
	say(sounds.filter(({ verdict, category }) => !verdict && category === 'misc').length, (n) => `${n} not recognised by the name: under Other, unless you move them`);
	say(sounds.filter(({ category }) => category === 'loop').length, (n) => `${n} in Loops: made for one tempo, not for a pad`);
	if (phase === 'ready') say(plan.twice.length, (n) => `${n} left out: the pack has the same one already`);
	say(sorting.unplayable, (n) => `${n} left out: the format cannot be played here`);
	say(sorting.wrongSize, (n) => `${n} left out: empty, or over 200 MB`, 'file');
	say(sorting.others, (n) => `${n} left out: no sounds`, 'other file');
	return notes;
}

/** How a song plays them: as a bank when there are drums, and the first sound by its name. */
function examples(pack: string, plan: PackPlan<SourceFile>): string[] {
	const has = new Set(plan.writes.map(({ sound }) => sound.category));
	const drums = (['bd', 'sd', 'cp', 'hh', 'oh'] as const).filter((drum) => has.has(drum));
	const [first] = plan.writes;
	return [...(drums.length > 1 ? [`s("${drums.slice(0, 3).join(' ')}").bank("${pack}")`] : []), ...(first ? [`s("${pack}_${first.sound.category}:0")`] : [])];
}
