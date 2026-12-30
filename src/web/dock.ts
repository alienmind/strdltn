// Where the views of the desktop page are: a tree of rows and columns, with groups of tabs at its ends. Pure: frame.ts
// draws it. A hidden view keeps its place in the tree, so it comes back where it was.
import { isFields } from '../shared/messageCheck.ts';

export const DOCK_VIEWS = ['browser', 'files', 'song', 'arrangement', 'session', 'strdltn.devices', 'strdltn.mixer', 'strdltn.visuals', 'output'] as const;
export type DockView = (typeof DOCK_VIEWS)[number];

export interface Group {
	views: DockView[];
	front: DockView;
}
export interface Split {
	dir: 'row' | 'column';
	parts: DockNode[];
	/** The part of the split each has, together 1. */
	shares: number[];
}
export type DockNode = Group | Split;
export interface Dock {
	tree: DockNode;
	hidden: DockView[];
}

export type Side = 'left' | 'right' | 'top' | 'bottom' | 'tabs';
export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}
/** A line between two parts of a split: `path` finds the split, `index` the part before the line. */
export interface Line {
	path: number[];
	index: number;
	dir: Split['dir'];
	box: Box;
	/** The split's box, and the visible part after the line. */
	split: Box;
	next: number;
}
export interface Placed {
	groups: { group: Group; box: Box }[];
	lines: Line[];
}

const LINE = 1;
/** No part gets narrower than this by a drag, as a share of its split. */
const LEAST = 0.08;

const isGroup = (node: DockNode): node is Group => 'views' in node;
const group = (...views: DockView[]): Group => ({ views, front: views[0] ?? 'song' });
const split = (dir: Split['dir'], parts: [DockNode, number][]): Split => ({ dir, parts: parts.map(([part]) => part), shares: normal(parts.map(([, share]) => share)) });
const normal = (shares: number[]): number[] => {
	const sum = shares.reduce((a, b) => a + b, 0);
	return shares.map((share) => share / sum);
};

export const groupsOf = (node: DockNode): Group[] => (isGroup(node) ? [node] : node.parts.flatMap(groupsOf));

/** The group as it shows: without hidden views, or undefined when none is left. */
function seen(one: Group, hidden: ReadonlySet<DockView>): Group | undefined {
	const views = one.views.filter((view) => !hidden.has(view));
	return views[0] ? { views, front: views.includes(one.front) ? one.front : views[0] } : undefined;
}

const shows = (node: DockNode, hidden: ReadonlySet<DockView>): boolean => groupsOf(node).some((one) => seen(one, hidden));

/** The Browser's rows need this width under a finger: a name, a count and a button of 40 px. */
export const BROWSER_LEAST = 280;

/** The parts of a row, wide enough for the Browser where there is room for two of it: the others give what it lacks. */
function widths(sizes: number[], browser: number, least: number): number[] {
	const has = sizes[browser];
	const all = sizes.reduce((sum, size) => sum + size, 0);
	if (has === undefined || has >= least || all < 2 * least) return sizes;
	return sizes.map((size, index) => (index === browser ? least : (size * (all - least)) / (all - has)));
}

/** The boxes of the visible groups and the lines between them, in `box`. `least`: the width the Browser has at least. */
export function place(node: DockNode, hidden: ReadonlySet<DockView>, box: Box, least = 0, path: number[] = []): Placed {
	if (isGroup(node)) {
		const one = seen(node, hidden);
		return { groups: one ? [{ group: one, box }] : [], lines: [] };
	}
	const parts = node.parts.map((part, index) => ({ part, index, share: node.shares[index] ?? 0 })).filter(({ part }) => shows(part, hidden));
	const row = node.dir === 'row';
	const length = (row ? box.w : box.h) - LINE * Math.max(0, parts.length - 1);
	const total = parts.reduce((sum, { share }) => sum + share, 0);
	const shared = parts.map(({ share }) => (length * share) / total);
	const browser = parts.findIndex(({ part }) => isGroup(part) && seen(part, hidden)?.front === 'browser');
	const sizes = row ? widths(shared, browser, least) : shared;
	const out: Placed = { groups: [], lines: [] };
	let at = row ? box.x : box.y;
	parts.forEach(({ part, index }, i) => {
		const size = sizes[i] ?? 0;
		const inside = place(part, hidden, row ? { ...box, x: at, w: size } : { ...box, y: at, h: size }, least, [...path, index]);
		out.groups.push(...inside.groups);
		out.lines.push(...inside.lines);
		at += size;
		const next = parts[i + 1];
		if (!next) return;
		out.lines.push({ path, index, dir: node.dir, split: box, next: next.index, box: row ? { ...box, x: at, w: LINE } : { ...box, y: at, h: LINE } });
		at += LINE;
	});
	return out;
}

const mapGroups = (node: DockNode, change: (one: Group) => DockNode): DockNode => (isGroup(node) ? change(node) : { ...node, parts: node.parts.map((part) => mapGroups(part, change)) });

/** Without empty groups, splits of one part, and splits inside a split of the same direction. */
function tidy(node: DockNode): DockNode | undefined {
	if (isGroup(node)) return node.views.length ? node : undefined;
	const parts: [DockNode, number][] = node.parts.flatMap((part, index): [DockNode, number][] => {
		const kept = tidy(part);
		const share = node.shares[index] ?? 0;
		if (!kept) return [];
		return !isGroup(kept) && kept.dir === node.dir ? kept.parts.map((inner, i) => [inner, share * (kept.shares[i] ?? 0)]) : [[kept, share]];
	});
	return parts.length > 1 ? split(node.dir, parts) : parts[0]?.[0];
}

/** The view in front of its group, and in sight. */
export function showView(dock: Dock, view: DockView): Dock {
	return { hidden: dock.hidden.filter((one) => one !== view), tree: mapGroups(dock.tree, (one) => (one.views.includes(view) ? { ...one, front: view } : one)) };
}

/** The song stays: everything else is about it. */
export const hideView = (dock: Dock, view: DockView): Dock => (view === 'song' || dock.hidden.includes(view) ? dock : { ...dock, hidden: [...dock.hidden, view] });

/** `view` beside, above or below the group of `target`, or into its tabs. The song has no tabs beside it. */
export function moveView(dock: Dock, view: DockView, target: DockView, side: Side): Dock {
	const alone = groupsOf(dock.tree).find((one) => one.views.includes(target))?.views.length === 1;
	if (view === 'song' || (side === 'tabs' && target === 'song') || (view === target && alone)) return dock;
	// The target may be the view itself, taken out of its tabs: then its neighbor says where.
	const anchor = view === target ? groupsOf(dock.tree).find((one) => one.views.includes(target))?.views.find((one) => one !== view) : target;
	if (!anchor || (view === target && side === 'tabs')) return dock;
	const without = mapGroups(dock.tree, (one) => {
		const views = one.views.filter((other) => other !== view);
		return { views, front: one.front === view ? (views[0] ?? view) : one.front };
	});
	const tree = mapGroups(without, (one) => {
		if (!one.views.includes(anchor)) return one;
		if (side === 'tabs') return { views: [...one.views, view], front: view };
		const both: [DockNode, number][] = side === 'left' || side === 'top' ? [[group(view), 1], [one, 1]] : [[one, 1], [group(view), 1]];
		return split(side === 'left' || side === 'right' ? 'row' : 'column', both);
	});
	return { tree: tidy(tree) ?? tree, hidden: dock.hidden.filter((one) => one !== view) };
}

/** The line dragged to `at` (0 to 1 of the two parts beside it): they share what they had together. */
export function moveLine(dock: Dock, { path, index, next }: Pick<Line, 'path' | 'index' | 'next'>, at: number): Dock {
	const change = (node: DockNode, [first, ...rest]: number[]): DockNode => {
		if (isGroup(node)) return node;
		if (first !== undefined) return { ...node, parts: node.parts.map((part, i) => (i === first ? change(part, rest) : part)) };
		const both = (node.shares[index] ?? 0) + (node.shares[next] ?? 0);
		const least = Math.min(LEAST, both / 2);
		const before = Math.min(both - least, Math.max(least, both * at));
		return { ...node, shares: node.shares.map((share, i) => (i === index ? before : i === next ? both - before : share)) };
	};
	return { ...dock, tree: change(dock.tree, path) };
}

const below = () => group('strdltn.devices', 'strdltn.mixer', 'strdltn.visuals', 'output');
const side = () => group('browser', 'files');
/** Every layout holds every view: the ones it does not show are hidden at a sensible place. */
export const LAYOUTS: Readonly<Record<string, Dock>> = {
	Default: { tree: split('row', [[side(), 0.26], [split('column', [[split('row', [[group('song'), 0.5], [group('arrangement', 'session'), 0.5]]), 0.62], [below(), 0.38]]), 0.74]]), hidden: ['arrangement', 'session'] },
	'Code and Session': { tree: split('row', [[side(), 0.22], [split('column', [[split('row', [[group('song'), 0.5], [group('session', 'arrangement'), 0.5]]), 0.62], [below(), 0.38]]), 0.78]]), hidden: ['arrangement', 'browser', 'files'] },
	Arrange: { tree: split('row', [[side(), 0.22], [split('column', [[group('arrangement'), 0.45], [split('row', [[group('song'), 0.5], [group('session'), 0.5]]), 0.3], [below(), 0.25]]), 0.78]]), hidden: ['session', 'browser', 'files'] },
	Mix: { tree: split('row', [[side(), 0.22], [split('column', [[split('row', [[group('session', 'arrangement'), 0.6], [group('song'), 0.4]]), 0.45], [split('row', [[group('strdltn.mixer'), 0.6], [group('strdltn.devices', 'strdltn.visuals', 'output'), 0.4]]), 0.55]]), 0.78]]), hidden: ['arrangement', 'browser', 'files'] },
	'Code alone': { tree: split('row', [[side(), 0.26], [split('column', [[split('row', [[group('song'), 0.5], [group('arrangement', 'session'), 0.5]]), 0.62], [below(), 0.38]]), 0.74]]), hidden: DOCK_VIEWS.filter((view) => view !== 'song') },
};

const isView = (value: unknown): value is DockView => DOCK_VIEWS.some((view) => view === value);

function readNode(value: unknown, depth = 0): DockNode | undefined {
	if (!isFields(value) || depth > 12) return undefined;
	const { views, front, dir, parts, shares } = value;
	if (Array.isArray(views)) return views.length && views.every(isView) ? { views, front: isView(front) && views.includes(front) ? front : views[0]! } : undefined;
	if ((dir !== 'row' && dir !== 'column') || !Array.isArray(parts) || !Array.isArray(shares) || parts.length !== shares.length) return undefined;
	const read = parts.map((part) => readNode(part, depth + 1));
	if (read.length < 2 || !read.every((part) => !!part) || !shares.every((share) => typeof share === 'number' && share > 0 && Number.isFinite(share))) return undefined;
	return { dir, parts: read, shares: normal(shares) };
}

/** A layout that was kept, or undefined when it is not one that has every view once and the song alone in its group. */
export function readDock(value: unknown): Dock | undefined {
	if (!isFields(value) || !Array.isArray(value.hidden) || !value.hidden.every(isView)) return undefined;
	const tree = readNode(value.tree);
	if (!tree) return undefined;
	const groups = groupsOf(tree);
	const views = groups.flatMap((one) => one.views);
	const whole = views.length === DOCK_VIEWS.length && new Set(views).size === views.length;
	return whole && groups.some((one) => one.views.length === 1 && one.front === 'song') ? { tree, hidden: value.hidden.filter((view) => view !== 'song') } : undefined;
}
