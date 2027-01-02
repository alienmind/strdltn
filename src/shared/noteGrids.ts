// The grids that notes and hits go to, by the names Live gives them, in steps of a bar.
export const NOTE_GRIDS = { '1/4': 4, '1/8': 8, '1/8T': 12, '1/16': 16, '1/16T': 24, '1/32': 32 } as const;
export type NoteGrid = keyof typeof NOTE_GRIDS;
export const GRID_NAMES = Object.keys(NOTE_GRIDS) as NoteGrid[];
export const DEFAULT_GRID: NoteGrid = '1/16';
/** Recording with no quantization: the finest steps a drum row is read in. */
export const FREE_GRID = 64;
export const FREE = 'off';
export type RecordGrid = NoteGrid | typeof FREE;
export const RECORD_GRIDS: readonly RecordGrid[] = [FREE, ...GRID_NAMES];

export const readGrid = (value: unknown): NoteGrid => GRID_NAMES.find((name) => name === value) ?? DEFAULT_GRID;
export const readRecordGrid = (value: unknown): RecordGrid => (value === FREE ? FREE : readGrid(value));
export const gridSteps = (grid: RecordGrid): number => (grid === FREE ? FREE_GRID : NOTE_GRIDS[grid]);
