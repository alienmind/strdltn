// The open menu of a surface under the hand: which of its controls move the mark, go in, choose, or close it. Everything else
// still does what it always does, so the pads play on while the menu is open.
import type { AddChoice, AddEntry } from './addTree.ts';
import { IN_SIGHT, SurfaceMenu } from './menu.ts';
import type { Light } from './sessionPads.ts';
import type { MenuButton, SurfaceAction } from './model.ts';

/** The buttons over the display while a menu is open. */
export const CLOSE = 0;
export const PREVIEW = 1;
export const LOAD = 7;
/** An encoder goes one entry on for this part of its whole turn. */
const ENTRY_TURN = 1 / 21;

export interface MenuDeps {
	/** The first list, or why there is none. */
	tree(which: MenuButton): { title: string; entries: AddEntry[] } | { refused: string };
	apply(choice: AddChoice, which: MenuButton): void;
	/** Plays an item of the Browser. */
	preview(item: string): void;
	say(text: string): void;
}

/** The button the menu came from, or `name`: Shift with what it is about. */
export type OpenMenu = MenuButton | 'name';

const ACCENT = '#ff7a1a';
const WHITE = '#ffffff';

export class MenuHand {
	private menu?: SurfaceMenu<AddChoice>;
	private which: OpenMenu = 'add';
	/** Takes the choice of a menu that came from no button. */
	private chose?: ((choice: AddChoice) => void) | undefined;
	private turned = 0;
	/** Off when it starts, as on a Push: a hand that looks for a sound while the song plays should not be heard by all. */
	private previews = false;
	private readonly deps: MenuDeps;

	constructor(deps: MenuDeps) {
		this.deps = deps;
	}

	/** What the screen shows. */
	get open(): { menu: SurfaceMenu<AddChoice>; which: OpenMenu; previews: boolean } | undefined {
		return this.menu && { menu: this.menu, which: this.which, previews: this.previews };
	}

	close(): void {
		this.menu = undefined;
	}

	/** True: the action was the menu's. */
	act(action: SurfaceAction): boolean {
		if (action.type === 'menu') return this.toggle(action.which);
		const { menu } = this;
		if (!menu) return false;
		switch (action.type) {
			case 'encoder':
				return this.turn(menu, action.turn);
			case 'touch':
				return true;
			case 'jog':
				return this.move(menu, action.by);
			case 'page':
				return this.move(menu, action.by * IN_SIGHT);
			case 'move':
				if (action.rows) return this.move(menu, action.rows * (action.whole ? IN_SIGHT : 1));
				return action.columns > 0 ? this.enter(menu) : this.back(menu);
			case 'enter':
				return this.press(menu);
			case 'back':
				return this.back(menu);
			case 'lower':
				return this.chosen(menu, menu.pick(action.index));
			case 'device':
				return this.upper(menu, action.index);
			case 'view':
				this.close();
				return false;
			default:
				return false;
		}
	}

	private toggle(which: MenuButton): true {
		const again = this.menu && this.which === which;
		this.close();
		if (again) return true;
		const tree = this.deps.tree(which);
		if ('refused' in tree) this.deps.say(tree.refused);
		else this.begin(which, tree);
		return true;
	}

	/** A list that comes from no button of its own. */
	show(tree: { title: string; entries: AddEntry[] }, chose: (choice: AddChoice) => void): void {
		this.begin('name', tree);
		this.chose = chose;
	}

	private begin(which: OpenMenu, { title, entries }: { title: string; entries: AddEntry[] }): void {
		this.menu = new SurfaceMenu(title, entries);
		this.which = which;
		this.turned = 0;
	}

	private turn(menu: SurfaceMenu<AddChoice>, turn: number): true {
		// A turn the other way starts from nothing: the mark answers at once.
		this.turned = Math.sign(turn) === Math.sign(this.turned) ? this.turned + turn : turn;
		// A hair more, for the sum of parts that do not add up to a whole one in binary.
		const by = Math.trunc(this.turned / ENTRY_TURN + Math.sign(turn) * 1e-6);
		this.turned -= by * ENTRY_TURN;
		return by ? this.move(menu, by) : true;
	}

	private move(menu: SurfaceMenu<AddChoice>, by: number): true {
		if (menu.turn(by)) this.hear(menu);
		return true;
	}

	/** The right arrow goes into a list and no further: only a press chooses. */
	private enter(menu: SurfaceMenu<AddChoice>): true {
		return menu.marked?.entries ? this.press(menu) : true;
	}

	private press(menu: SurfaceMenu<AddChoice>): true {
		return this.chosen(menu, menu.press());
	}

	private back(menu: SurfaceMenu<AddChoice>): true {
		if (!menu.back()) this.close();
		return true;
	}

	private upper(menu: SurfaceMenu<AddChoice>, index: number): true {
		if (index === CLOSE) this.close();
		else if (index === PREVIEW && this.which !== 'name') {
			this.previews = !this.previews;
			this.hear(menu);
		} else if (index === LOAD) return this.press(menu);
		return true;
	}

	private chosen(menu: SurfaceMenu<AddChoice>, choice: AddChoice | undefined): true {
		if (!choice) {
			this.hear(menu);
			return true;
		}
		// Swap stays, to hear the next one in its place.
		if (this.which !== 'swap') this.close();
		if (this.which === 'name') this.chose?.(choice);
		else this.deps.apply(choice, this.which);
		return true;
	}

	private hear({ marked }: SurfaceMenu<AddChoice>): void {
		if (this.previews && marked?.choice?.item) this.deps.preview(marked.choice.item);
	}

	/** In place of the lights around the display. */
	lights(): Light[] {
		const { menu } = this;
		if (!menu) return [];
		return Array.from({ length: IN_SIGHT }, (_, index) => index).flatMap((index): Light[] => {
			const at = menu.first + index;
			const upper = index === CLOSE || index === LOAD ? { hex: WHITE } : index === PREVIEW && this.which !== 'name' ? { hex: ACCENT, dim: !this.previews } : undefined;
			return [
				{ target: { kind: 'device', index }, color: upper },
				{ target: { kind: 'lower', index }, color: menu.entries[at] && { hex: menu.entries[at].color ?? ACCENT, dim: at !== menu.at } },
			];
		});
	}
}
