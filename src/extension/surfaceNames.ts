// Shift with a scene, a part or a clip on a control surface: its name from a list, its color and its place. The edits are
// those of the Clips view and of the Faders.
import { clipLabel } from '../shared/sessionGrid';
import { type NameChoice, nameTree } from '../shared/controlSurface/nameTree';
import type { AddChoice } from '../shared/controlSurface/addTree';
import type { TimedSession } from '../shared/controlSurface/songSession';
import { songParts } from '../shared/songParts';
import type { Parts } from './parts';
import type { MenuHand } from '../shared/controlSurface/menuHand';

export interface NamePlace {
	column?: number;
	row?: number;
}

const isName = (choice: AddChoice): choice is NameChoice => choice.type === 'name' || choice.type === 'color' || choice.type === 'place';

export class SurfaceNames {
	constructor(
		private readonly p: Pick<Parts, 'arrangement' | 'mixer'>,
		private readonly menu: MenuHand,
		private readonly say: (text: string) => void,
	) {}

	open({ column, row }: NamePlace): void {
		const session = this.p.arrangement.session();
		if (!session) return;
		if (column === undefined) this.scene(session, row ?? -1);
		else if (row === undefined) this.part(session, column);
		else this.clip(session, column, row);
	}

	private show(title: string, entries: ReturnType<typeof nameTree>, write: (choice: NameChoice) => void): void {
		this.menu.show({ title, entries }, (choice) => isName(choice) && write(choice));
	}

	private scene({ rows, sections }: TimedSession, row: number): void {
		const at = rows[row]?.section;
		const scene = at === undefined ? undefined : sections[at];
		if (at === undefined || !scene) return this.say('this row is no scene: its clips are played by hand');
		const taken = sections.flatMap(({ label }, i) => (i === at ? [] : [label]));
		this.show(`Scene ${scene.label}`, nameTree({ kind: 'scene', label: scene.label, taken, at, count: sections.length }), (choice) => {
			const edit = { type: 'sceneEdit', first: at, last: at } as const;
			if (choice.type === 'name') return this.p.arrangement.receive({ ...edit, op: 'rename', label: choice.name });
			if (choice.type !== 'place') return;
			const beside = sections[at + choice.by];
			if (beside) this.p.arrangement.receive({ ...edit, op: 'move', at: choice.by < 0 ? beside.start : beside.start + beside.cycles });
		});
	}

	private part({ parts, lanes }: TimedSession, column: number): void {
		const label = parts[column]?.name;
		const song = this.p.mixer.front();
		const chain = song && songParts(song.text)[column]?.chain;
		if (label === undefined || chain === undefined) return;
		const taken = parts.flatMap(({ name }, i) => (i === column ? [] : [name]));
		const lane = lanes[column]?.chain;
		this.show(`Part ${label}`, nameTree({ kind: 'part', label, taken, at: column, count: parts.length }), (choice) => {
			const edit = { type: 'partEdit', column, ...(lane === undefined ? {} : { part: lane }) } as const;
			if (choice.type === 'color') return this.p.mixer.receive({ type: 'setColor', chain, color: choice.color });
			if (choice.type === 'name') return this.p.arrangement.receive({ ...edit, op: 'rename', name: choice.name });
			// A part goes in front of another one, and two on is behind the next.
			this.p.arrangement.receive({ ...edit, op: 'move', before: choice.by < 0 ? column - 1 : column + 2 });
		});
	}

	private clip({ parts, lanes, rows, cells, sections }: TimedSession, column: number, row: number): void {
		const lane = lanes[column];
		const key = clipLabel(cells[column]?.[row], lane, parts[column]?.name);
		if (!lane || key === undefined) return this.say('there is no clip on this pad with a name of its own');
		const taken = (cells[column] ?? []).flatMap((cell) => (cell.kind === 'clip' && cell.key !== key ? [cell.key] : []));
		const at = rows[row]?.section;
		const section = at === undefined ? undefined : sections[at];
		this.show(`Clip ${key}`, nameTree({ kind: 'clip', label: key, taken, at: 0, count: 1 }), (choice) => {
			if (choice.type !== 'name') return;
			const gesture = { op: 'rename', key, to: choice.name, ...(section ? { start: section.start, bars: section.cycles } : {}) } as const;
			this.p.arrangement.receive({ type: 'clipEdit', chain: column, part: lane.chain, gesture });
		});
	}
}
