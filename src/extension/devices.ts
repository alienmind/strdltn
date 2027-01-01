import { actions, desk, type Disposable, disposable, type Log, notices, type Page, type PageTab, project, type Song, songs, views } from '#host';
import { readChains } from '../shared/chains';
import { type DeviceInfo, type FromDevices, isSharedMessage, type ToDevices, type ViewDevice } from '../shared/devices';
import { type IdleFirmware, idleFirmware } from '../shared/idleFirmware';
import { deviceChain, vpSliderEdits } from '../shared/vp';
import type { RackHost } from './rack';
import type { Session } from './session';
import { Mount, setPage, type Surface } from './surface';
import type { SharedRack } from './sharedRack';
import { isSurfaceTouch, type SurfaceDevices } from './surfaceDevices';

/** A page of the Devices bundle: the view in the bottom panel, or a tab with one device taken out (`only`). */
interface DevicePage {
	page: Page;
	only?: string;
	panel?: PageTab;
	listener?: Disposable;
}

/**
 * The Devices view in the bottom panel, or floating in an editor tab: one panel per firmware copy that plays, with its
 * display, its knobs and its buttons. The copies run in the engines (one per open song); this class keeps the list per
 * engine and routes frames to the page that shows a copy and requests back to the engine that runs it. See "Devices"
 * and "Dock and float" in doc/ARCHITECTURE.md.
 *
 * A copy draws for one page at a time: the one that asked last (`owner`). Frames go only there, so one frame stays in
 * flight per copy, whether the panel is in the view or taken out into a tab.
 */
export class DevicesView implements Surface {
	private readonly pages = new Set<DevicePage>();
	private readonly lists = new Map<Session, DeviceInfo[]>();
	/** Every engine that has reported, also with no copy: its firmware parts without a copy are shown as boxes. */
	private readonly songs = new Set<Session>();
	private readonly ids = new Map<Session, string>();
	/** `<engine>/<key>` -> the page that draws it. */
	private readonly owner = new Map<string, DevicePage>();
	private next = 1;
	/** Frames passed on, and what the view's page last reported. For the integration test. */
	private frames = 0;
	private lastState?: Extract<FromDevices, { type: 'state' }>;
	/** The parameter values of the last frame of each copy, by `<engine>/<key>`. For the integration test. */
	private readonly values = new Map<string, number[]>();
	/** What "Insert slider" wrote last: the constant's name and the part's text after. For the integration test. */
	lastSlider?: { name: string; line: string } | { error: string };
	/** The Rack of the selected part, drawn in the view's page (not in a device's tab). */
	private rack?: RackHost;
	/** What a hand touches here is what the encoders and pads of a control surface act on. */
	private surfaces?: SurfaceDevices;
	/** The functions the song declares, beside the Racks. */
	private shared?: SharedRack;
	/**
	 * Where the view's page is shown: docked in the bottom panel, or floating in an editor tab the user can drag into
	 * any split. The page is not kept while hidden, as docked: a hidden page draws nothing.
	 */
	readonly place = new Mount(this, { viewId: 'strdltn.devices', tabType: 'strdltn.devicesTab', title: 'strdltn::Devices', contextKey: 'strdltn.devicesFloating', keep: false, beside: true });

	setRack(rack: RackHost, surfaces: SurfaceDevices, shared: SharedRack): void {
		this.rack = rack;
		this.shared = shared;
		this.surfaces = surfaces;
	}

	/** A message for the view's page, not for the tabs that show one device. */
	postView(message: ToDevices): void {
		for (const page of this.pages) if (!page.only) void page.page.post(message);
	}

	constructor(
		ends: Disposable[],
		private readonly output: Log,
		/** Evaluates a song again where it plays: an inserted slider is heard at once. */
		private readonly evaluate?: (document: Song) => void,
	) {
		// The owning chain (its name and color in the header) is matched when the list is sent. A chain
		// renamed or recolored while its firmware plays sends no new list, so the header kept the old
		// name: the list goes again a moment after the song's text changes.
		ends.push(
			actions.register('strdltn.devices.float', () => this.place.float(false)),
			actions.register('strdltn.devices.dock', () => this.place.dock()),
			songs.onChange((event) => {
				if (!event.edits.length || ![...this.songs].some((session) => session.document === event.song)) return;
				clearTimeout(this.textTimer);
				this.textTimer = setTimeout(() => this.send(), 300);
			}),
		);
	}

	private textTimer?: ReturnType<typeof setTimeout>;

	/** True while the view's page can be seen: its tab in front in the panel, or its floating tab. */
	get visible(): boolean {
		return this.place.visible;
	}

	/** Gives the view a page, docked or floating (see `Mount`). The page asks for everything again on `ready`. */
	attach(shown: Page): Disposable {
		const page = this.open(shown);
		return disposable(() => this.close(page));
	}

	/** An engine reported its copies. */
	setDevices(session: Session, devices: DeviceInfo[]): void {
		this.songs.add(session);
		if (devices.length) this.lists.set(session, devices);
		else this.lists.delete(session);
		this.send();
	}

	/** An engine closed: its copies are gone. */
	forget(session: Session): void {
		this.ids.delete(session);
		const known = this.songs.delete(session);
		if (this.lists.delete(session) || known) this.send();
	}

	/** A display frame, passed to the page that draws the copy. The engine sends the next only after that page painted. */
	frame(session: Session, key: string, px: Uint8Array, values: number[]): void {
		const engine = this.engineId(session);
		const page = this.owner.get(`${engine}/${key}`);
		this.values.set(`${engine}/${key}`, values);
		if (!page) return;
		this.frames++;
		void page.page.post({ type: 'frame', engine, key, px, values } satisfies ToDevices);
	}

	/**
	 * A parameter of the first copy of firmware `id`, by index, id or name: its value in the last frame (frames come only
	 * while a panel of the view draws the copy). For the integration test.
	 */
	param(id: string, param: string | number): { key: string; engine: string; index: number; value?: number; midiIn?: number } | undefined {
		const device = this.all().find((d) => d.id === id.toLowerCase());
		if (!device) return undefined;
		const index = typeof param === 'number' ? param : (device.params.find((p) => p.id === param || p.name.toLowerCase() === String(param).toLowerCase())?.index ?? -1);
		return { key: device.key, engine: device.engine, index, value: this.values.get(`${device.engine}/${device.key}`)?.[index], midiIn: device.midiIn };
	}

	/**
	 * "Insert slider" on a knob: `const <NAME> = slider(...)` above the part that plays the copy and `.vp("<id>", <NAME>)`
	 * on it, one WorkspaceEdit (one undo step), then the song is evaluated again where it plays. The code changes only
	 * here and in "Copy .vp(...)": a turned knob changes the sound only.
	 */
	async insertSlider(engine: string, key: string, index: number, value: number): Promise<{ name: string; line: string } | { error: string }> {
		const session = this.session(engine);
		const device = this.lists.get(session!)?.find((d) => d.key === key);
		const param = device?.params.find((p) => p.index === index);
		if (!session || !device || !param) return (this.lastSlider = { error: 'no such device or parameter' });
		const document = session.document;
		const text = document.text;
		const parsed = readChains(text);
		if ('error' in parsed) return (this.lastSlider = { error: `the song does not parse: ${parsed.error}` });
		const chain = deviceChain(text, parsed.chains, device);
		const result = chain >= 0 ? vpSliderEdits(text, chain, param, value) : undefined;
		if (!result) return (this.lastSlider = { error: `no part plays ${device.id} on orbit ${device.orbit}` });
		if (!(await document.edit(result.edits))) return (this.lastSlider = { error: 'VS Code did not take the edit' });
		this.evaluate?.(document);
		const after = document.text.split('\n');
		const line = after.find((l) => l.includes(`.vp("${param.id}", ${result.name})`)) ?? '';
		return (this.lastSlider = { name: result.name, line });
	}

	/** What the view shows, for the integration test. */
	current(): { devices: ViewDevice[]; frames: number; tabs: number; state?: Extract<FromDevices, { type: 'state' }> } {
		return { devices: this.all(), frames: this.frames, tabs: [...this.pages].filter((p) => p.only).length, state: this.lastState };
	}

	private open(shown: Page, only?: string, panel?: PageTab): DevicePage {
		const page: DevicePage = { page: shown, only, panel };
		this.pages.add(page);
		// The Sampler card fetches its part's sample file to draw it, as the Library does: the project's files, packs from the network.
		setPage(shown, { name: 'devices', reads: project.folders.map((folder) => folder.place), policy: { 'connect-src': "'self' https: data: blob:" } });
		page.listener = shown.hear((message: FromDevices) => this.handle(page, message));
		return page;
	}

	private close(page: DevicePage): void {
		page.listener?.dispose();
		if (!this.pages.delete(page)) return;
		if (![...this.pages].some((p) => !p.only)) this.rack?.pageGone();
		for (const [id, owner] of this.owner) {
			if (owner !== page) continue;
			this.owner.delete(id);
			// Nobody shows it any more: the copy stops drawing.
			const [engine, key] = split(id);
			this.session(engine)?.device({ action: 'draw', key, on: false });
		}
		this.sendPages();
	}

	/** A tab with one device. Its own page, so the device keeps running in the engine; only the picture moves. */
	private takeOut(engine: string, key: string): void {
		const id = `${engine}/${key}`;
		const existing = [...this.pages].find((p) => p.only === id);
		if (existing?.panel) return existing.panel.reveal();
		const device = this.all().find((d) => d.engine === engine && d.key === key);
		const panel = views.tab({ kind: 'strdltn.deviceTab', title: `${device?.id.toUpperCase() ?? key} @${device?.orbit ?? ''}`, beside: true });
		const page = this.open(panel.page, id, panel);
		panel.onClose(() => this.close(page));
		this.sendPages();
	}

	private handle(page: DevicePage, message: FromDevices): void {
		// Every other message of the Rack goes to its host, which reads and edits the song.
		if (isSurfaceTouch(message)) return this.surfaces?.touch(message);
		if (message.type.startsWith('rack')) {
			void this.rack?.handle(message);
			return;
		}
		if (isSharedMessage(message)) return void this.shared?.handle(message);
		switch (message.type) {
			case 'ready':
				this.sendPage(page);
				void page.page.post(this.devicesMessage(this.all()));
				if (page.only) return;
				this.rack?.pageReady();
				this.surfaces?.sendPads();
				return;
			case 'request': {
				const { type: _type, engine, ...request } = message;
				const id = `${engine}/${request.key}`;
				if (request.action === 'draw') {
					if (request.on) this.owner.set(id, page);
					// Another page draws it now: this one letting go must not stop it.
					else if (this.owner.get(id) !== page) return;
					else this.owner.delete(id);
				} else if (request.action === 'painted' && this.owner.get(id) !== page) return;
				this.session(engine)?.device(request);
				return;
			}
			case 'takeOut':
				return this.takeOut(message.engine, message.key);
			case 'copyText':
				void desk.copy(message.text);
				void notices.hint(`strdltn: copied ${message.text}`, 2500);
				return;
			case 'insertSlider':
				void this.insertSlider(message.engine, message.key, message.index, message.value).then((result) => {
					if ('error' in result) void notices.tell(`strdltn: Insert slider: ${result.error}.`);
				});
				return;
			case 'state':
				if (!page.only) {
					this.lastState = message;
					void this.rack?.handle(message);
				}
				return;
			case 'log':
				this.output.line(`devices: ${message.message}`);
				return;
		}
	}

	private session(engine: string): Session | undefined {
		return [...this.ids].find(([, id]) => id === engine)?.[0];
	}

	private engineId(session: Session): string {
		let id = this.ids.get(session);
		if (!id) this.ids.set(session, (id = `e${this.next++}`));
		return id;
	}

	private all(): ViewDevice[] {
		return [...this.lists].flatMap(([session, list]) => {
			const engine = this.engineId(session);
			const song = session.document.name;
			const text = session.document.text;
			const parsed = readChains(text);
			const chains = 'error' in parsed ? [] : parsed.chains;
			return list.map((device) => {
				// Match owning chain by explicit firmware reference (`vibefm1:<id>` / `fm1:<id>`) + orbit, or orbit fallback.
				const chain = deviceChain(text, chains, device);
				const owner = chains[chain];
				return { ...device, engine, song, ...(owner ? { chain } : {}), ...(owner?.color ? { color: owner.color, chainName: owner.name } : {}) };
			});
		});
	}

	private send(): void {
		// No page: nothing to tell, and a page that comes asks for everything on `ready`.
		if (!this.pages.size) return;
		const devices = this.all();
		const message = this.devicesMessage(devices);
		for (const page of this.pages) void page.page.post(message);
		// A tab whose device is gone closes itself.
		for (const page of this.pages) if (page.only && !devices.some((d) => `${d.engine}/${d.key}` === page.only)) page.panel?.close();
	}

	/** The copies, and the firmware parts of every song that have none (a box each, in the view's page). */
	private devicesMessage(devices: ViewDevice[]): ToDevices {
		return { type: 'devices', devices, idle: [...this.songs].flatMap((session) => this.idleOf(session, devices)) };
	}

	private idleOf(session: Session, devices: ViewDevice[]): IdleFirmware[] {
		const engine = this.engineId(session);
		const running = devices.flatMap((d) => (d.engine === engine && d.chain !== undefined ? [d.chain] : []));
		return idleFirmware(session.document.text, session.document.name, running);
	}

	private sendPages(): void {
		for (const page of this.pages) this.sendPage(page);
	}

	private sendPage(page: DevicePage): void {
		const out = [...this.pages].flatMap((p) => (p.only ? [p.only] : []));
		void page.page.post({ type: 'page', only: page.only, out } satisfies ToDevices);
	}
}

function split(id: string): [string, string] {
	const at = id.indexOf('/');
	return [id.slice(0, at), id.slice(at + 1)];
}
