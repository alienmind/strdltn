import { type Disposable, home, type Log, type Page, type PageTab, project, type Place, views } from '#host';
import type { CatalogItem, UserIndex } from '../shared/catalog';
import type { FromGallery, GalleryTab, ToGallery } from '../shared/gallery';
import { galleryItems } from '../shared/gallery';
import type { PreviewPlan } from '../shared/preview';
import { previewLevelNow } from './previewLevel';
import { PREVIEWS, setPage } from './surface';

export interface GalleryHost {
	/** Returns catalog items with pictures at the addresses of the given page. */
	itemsFor(page: Page): CatalogItem[];
	user(): UserIndex;
	nativeRunning(): string[];
	flashEnabled(): boolean;
	wantFirmware(): void;
	/** Plays a preview; the plan when the Gallery's own page plays it. */
	playFor(id: string, page: Page): Promise<PreviewPlan | undefined>;
	insert(id: string): Promise<void>;
	copy(id: string): Promise<void>;
	install(id: string): Promise<void>;
	installAll(ids: string[]): Promise<void>;
	showScreen(id: string): void;
	openEditor(id: string): void;
	runNative(id: string): Promise<void>;
	manageRepos(): Promise<void>;
	flashHardware(id: string): Promise<void>;
}

/**
 * Optional, closable full-screen Synths Gallery tab in the main editor area.
 * Reuses the Browser's catalog items, audio preview engine, and firmware actions without
 * interrupting playback or the sidebar Browser when closed.
 */
export class SynthsGallery implements Disposable {
	private panel?: PageTab;
	private initialTab: GalleryTab = 'all';

	constructor(
		private readonly output: Log,
		private readonly host: GalleryHost,
	) {}

	private get imageRoot(): Place {
		return home.kept.at('firmware');
	}

	/** Opens or reveals the Synths Gallery editor tab, optionally focusing a tab slice. */
	open(tab: GalleryTab = 'all'): void {
		this.initialTab = tab;
		this.host.wantFirmware();
		if (this.panel) {
			this.panel.reveal({ here: true });
			this.post({ type: 'tab', tab });
			return;
		}
		const panel = views.tab({ kind: 'strdltn.synthsGallery', title: 'strdltn::Synths Gallery', keep: true });
		setPage(panel.page, { name: 'gallery', reads: [...project.folders.map((folder) => folder.place), this.imageRoot], policy: PREVIEWS });
		panel.page.hear((message: FromGallery) => void this.handle(message));
		panel.onClose(() => {
			if (this.panel === panel) this.panel = undefined;
		});
		this.panel = panel;
	}

	/** Pushes updated items whenever the Browser catalog changes (e.g. install, thumbnail ready, sounds loaded). */
	refreshItems(): void {
		if (!this.panel) return;
		this.post({ type: 'items', items: galleryItems(this.host.itemsFor(this.panel.page)) });
	}

	setUser(user: UserIndex): void {
		this.post({ type: 'user', user });
	}

	setNativeRunning(ids: string[]): void {
		this.post({ type: 'nativeRunning', ids });
	}

	setFlashEnabled(on: boolean): void {
		this.post({ type: 'flashEnabled', on });
	}

	stopPreview(): void {
		this.post({ type: 'stopPreview' });
	}

	dispose(): void {
		this.panel?.close();
		this.panel = undefined;
	}

	private post(message: ToGallery): void {
		void this.panel?.page.post(message);
	}

	private async handle(message: FromGallery): Promise<void> {
		switch (message.type) {
			case 'ready': {
				if (!this.panel) return;
				this.host.wantFirmware();
				this.post({
					type: 'init',
					items: galleryItems(this.host.itemsFor(this.panel.page)),
					user: this.host.user(),
					tab: this.initialTab,
					nativeRunning: this.host.nativeRunning(),
					flashEnabled: this.host.flashEnabled(),
				});
				return;
			}
			case 'play': {
				if (!this.panel) return;
				const plan = await this.host.playFor(message.id, this.panel.page);
				if (plan) this.post({ type: 'playPreview', plan, level: previewLevelNow() });
				return;
			}
			case 'insert':
				return this.host.insert(message.id);
			case 'copy':
				return this.host.copy(message.id);
			case 'install':
				return this.host.install(message.id);
			case 'installAll':
				return this.host.installAll(message.ids);
			case 'screen':
				return this.host.showScreen(message.id);
			case 'openEditor':
				return this.host.openEditor(message.id);
			case 'runNative':
				return this.host.runNative(message.id);
			case 'manageRepos':
				return this.host.manageRepos();
			case 'flashHardware':
				return this.host.flashHardware(message.id);
			case 'log':
				this.output.line(`gallery: ${message.message}`);
				return;
		}
	}
}
