// The drum machines and synths whose sounds Strudel's `bank` names (the 71 banks of tidal-drum-machines): who made each,
// its name, and what its front looks like, for the picture on the Drum Rack card. The fronts are our own simple
// drawings of a layout, not to scale, for a machine with no photo in src/devices/machines/. Their colors are facts about the machines, so they are here with them and not
// in the theme's tokens.

/** The front's box: every part is in these units. */
export const FRONT = { w: 100, h: 58 } as const;

interface At {
	readonly x: number;
	readonly y: number;
	readonly w: number;
	readonly h: number;
}

interface Repeated {
	readonly is: 'knobs' | 'pads' | 'faders';
	readonly cols: number;
	readonly rows: number;
	readonly colors: readonly string[];
}

/** A piece of a front. `grid` pieces repeat `cols` by `rows` times across their box. */
export type FrontPart =
	| ({ readonly is: 'panel'; readonly color: string } & At)
	| ({ readonly is: 'screen'; readonly color: string } & At)
	| (Repeated & At)
	| ({ readonly is: 'keys'; readonly octaves: number } & At);

export interface Machine {
	readonly maker: string;
	readonly model: string;
	readonly body: string;
	readonly parts: readonly FrontPart[];
}

const [INK, STEEL, SILVER, CREAM, WOOD, RED, ORANGE, YELLOW, WHITE, BLUE, LCD, GREEN] = [
	'#1d1e21', '#4b4f57', '#b9bcc0', '#dcd8cc', '#6b4326', '#d2382c', '#ee7a22', '#edc53a', '#efeee9', '#3f78b5', '#93a77d', '#3f9b6a',
];

const at = (x: number, y: number, w: number, h: number): At => ({ x, y, w, h });
const panel = (color: string, box: At): FrontPart => ({ is: 'panel', color, ...box });
const screen = (box: At, color = LCD): FrontPart => ({ is: 'screen', color, ...box });
const knobs = (cols: number, rows: number, box: At, ...colors: string[]): FrontPart => ({ is: 'knobs', cols, rows, colors, ...box });
const pads = (cols: number, rows: number, box: At, ...colors: string[]): FrontPart => ({ is: 'pads', cols, rows, colors, ...box });
const faders = (cols: number, box: At, ...colors: string[]): FrontPart => ({ is: 'faders', cols, rows: 1, colors, ...box });
const keys = (octaves: number, box: At): FrontPart => ({ is: 'keys', octaves, ...box });

/** Sixteen step buttons along the bottom, under the knobs of the sounds: Roland's rhythm composers. */
const steps = (knob: string, ...colors: string[]): FrontPart[] => [knobs(11, 2, at(24, 7, 72, 22), knob), knobs(2, 2, at(4, 7, 16, 22), knob), pads(16, 1, at(6, 42, 88, 11), ...colors)];
/** Buttons in groups with a small screen above. */
const box = (cols: number, rows: number, ...colors: string[]): FrontPart[] => [screen(at(8, 8, 40, 12)), knobs(3, 1, at(58, 7, 34, 13), STEEL), pads(cols, rows, at(8, 27, 84, 25), ...colors)];
/** A sampler: a screen and controls at the left, 4 by 4 pads at the right. */
const sampler = (screenColor: string, ...colors: string[]): FrontPart[] => [screen(at(7, 8, 34, 13), screenColor), knobs(3, 1, at(7, 25, 34, 9), STEEL), pads(5, 2, at(7, 38, 34, 13), SILVER), pads(4, 4, at(48, 7, 45, 45), ...colors)];
/** A keyboard under a strip of controls. */
const keyboard = (octaves: number, ...top: FrontPart[]): FrontPart[] => [...top, keys(octaves, at(5, 29, 90, 25))];
/** A rack unit: a screen, buttons, a volume knob. */
const unit = (screenColor = LCD, button = STEEL): FrontPart[] => [panel(INK, at(0, 14, 100, 30)), screen(at(24, 20, 34, 11), screenColor), knobs(1, 1, at(6, 21, 14, 14), STEEL), pads(6, 2, at(62, 20, 33, 18), button)];
/** An old preset box: a row of rhythm buttons between wooden sides. */
const preset = (...colors: string[]): FrontPart[] => [panel(WOOD, at(0, 0, 5, 58)), panel(WOOD, at(95, 0, 5, 58)), knobs(4, 1, at(12, 7, 76, 16), SILVER), pads(9, 2, at(12, 29, 76, 21), ...colors)];
/** Panels of knobs and sockets. */
const modular = (...colors: string[]): FrontPart[] => [knobs(10, 5, at(5, 5, 90, 48), ...colors), panel('rgba(255, 255, 255, 0.18)', at(33, 2, 0.6, 54)), panel('rgba(255, 255, 255, 0.18)', at(66, 2, 0.6, 54))];
/** Channel faders over big buttons, a keypad at the right: the American machines. */
const studio = (color: string, ...colors: string[]): FrontPart[] => [faders(13, at(7, 6, 60, 19), color), screen(at(73, 7, 20, 7), RED), pads(3, 4, at(73, 19, 20, 32), SILVER), pads(8, 2, at(7, 31, 60, 20), ...colors)];

const machine = (maker: string, model: string, body: string, parts: readonly FrontPart[]): Machine => ({ maker, model, body, parts });

/** Each machine by its bank's name in Strudel. */
export const MACHINES: Readonly<Record<string, Machine>> = {
	AJKPercusyn: machine('AJK', 'Percusyn', INK, modular(SILVER, RED)),
	AkaiLinn: machine('Akai / Linn', 'MPC', SILVER, sampler(LCD, STEEL)),
	AkaiMPC60: machine('Akai', 'MPC60', CREAM, sampler(LCD, STEEL)),
	AkaiXR10: machine('Akai', 'XR10', INK, box(8, 2, STEEL)),
	AlesisHR16: machine('Alesis', 'HR-16', SILVER, box(8, 2, INK)),
	AlesisSR16: machine('Alesis', 'SR-16', INK, box(6, 2, STEEL)),
	BossDR110: machine('Boss', 'DR-110', SILVER, [screen(at(8, 8, 50, 18)), knobs(3, 1, at(64, 8, 30, 14), INK), pads(8, 1, at(8, 38, 84, 12), INK, ORANGE)]),
	BossDR220: machine('Boss', 'DR-220', STEEL, box(8, 1, SILVER, ORANGE)),
	BossDR55: machine('Boss', 'DR-55', STEEL, [knobs(4, 1, at(8, 8, 84, 18), INK), pads(4, 1, at(8, 37, 50, 13), SILVER), pads(1, 1, at(74, 37, 18, 13), ORANGE)]),
	BossDR550: machine('Boss', 'DR-550', INK, box(6, 2, SILVER)),
	CasioRZ1: machine('Casio', 'RZ-1', INK, [faders(10, at(7, 6, 52, 20), SILVER), screen(at(66, 8, 27, 9)), pads(12, 2, at(7, 32, 86, 20), SILVER, BLUE)]),
	CasioSK1: machine('Casio', 'SK-1', STEEL, keyboard(3, faders(3, at(30, 6, 14, 17), WHITE), pads(8, 2, at(50, 8, 44, 13), SILVER, BLUE))),
	CasioVL1: machine('Casio', 'VL-1', CREAM, [screen(at(38, 8, 32, 11)), pads(17, 2, at(6, 30, 88, 20), WHITE), faders(2, at(78, 6, 14, 17), STEEL)]),
	DoepferMS404: machine('Doepfer', 'MS-404', SILVER, [panel(SILVER, at(0, 14, 100, 30)), knobs(10, 2, at(5, 17, 90, 24), INK)]),
	EmuDrumulator: machine('E-mu', 'Drumulator', CREAM, [screen(at(8, 8, 22, 9), RED), faders(4, at(70, 7, 22, 18), INK), pads(8, 1, at(8, 24, 54, 9), STEEL), pads(4, 1, at(8, 39, 84, 13), BLUE)]),
	EmuModular: machine('E-mu', 'Modular', INK, modular(SILVER, INK, SILVER, BLUE)),
	EmuSP12: machine('E-mu', 'SP-12', STEEL, [faders(8, at(7, 6, 50, 18), WHITE), screen(at(64, 7, 29, 9)), pads(4, 3, at(64, 21, 29, 14), SILVER), pads(8, 1, at(7, 38, 86, 14), CREAM)]),
	KorgDDM110: machine('Korg', 'DDM-110', INK, box(10, 2, SILVER)),
	KorgKPR77: machine('Korg', 'KPR-77', INK, steps(SILVER, SILVER, SILVER, ORANGE, SILVER)),
	KorgKR55: machine('Korg', 'KR-55', INK, preset(CREAM, CREAM, ORANGE)),
	KorgKRZ: machine('Korg', 'KRZ', INK, box(8, 2, STEEL)),
	KorgM1: machine('Korg', 'M1', INK, keyboard(5, screen(at(34, 8, 24, 11)), pads(10, 1, at(62, 12, 32, 6), STEEL), faders(2, at(8, 6, 10, 17), SILVER))),
	KorgMinipops: machine('Korg', 'Mini Pops', SILVER, preset(WHITE, WHITE, RED)),
	KorgPoly800: machine('Korg', 'Poly-800', INK, keyboard(4, screen(at(62, 8, 16, 7), RED), pads(8, 2, at(26, 7, 32, 14), SILVER, BLUE), knobs(2, 1, at(6, 7, 16, 14), STEEL))),
	KorgT3: machine('Korg', 'T3', INK, keyboard(5, screen(at(34, 6, 30, 15), BLUE), pads(8, 2, at(68, 8, 26, 11), STEEL))),
	Linn9000: machine('Linn', '9000', CREAM, [faders(18, at(6, 6, 58, 17), INK), screen(at(70, 7, 24, 8)), pads(6, 3, at(6, 29, 50, 24), STEEL), pads(6, 4, at(62, 21, 32, 32), SILVER)]),
	LinnDrum: machine('Linn', 'LinnDrum', CREAM, [panel(WOOD, at(0, 0, 4, 58)), panel(WOOD, at(96, 0, 4, 58)), ...studio(INK, INK, STEEL)]),
	LinnLM1: machine('Linn', 'LM-1', INK, [panel(WOOD, at(0, 0, 4, 58)), panel(WOOD, at(96, 0, 4, 58)), ...studio(SILVER, SILVER, BLUE)]),
	LinnLM2: machine('Linn', 'LM-2 LinnDrum', CREAM, [panel(WOOD, at(0, 0, 4, 58)), panel(WOOD, at(96, 0, 4, 58)), ...studio(INK, INK, STEEL)]),
	MFB512: machine('MFB', '512', INK, steps(SILVER, SILVER)),
	MPC1000: machine('Akai', 'MPC1000', SILVER, sampler(BLUE, INK)),
	MoogConcertMateMG1: machine('Moog / Realistic', 'Concertmate MG-1', INK, keyboard(3, faders(12, at(6, 6, 46, 18), RED, YELLOW, BLUE), knobs(6, 1, at(56, 8, 38, 12), SILVER))),
	OberheimDMX: machine('Oberheim', 'DMX', INK, [panel(BLUE, at(6, 27, 62, 1.5)), panel(RED, at(6, 30, 62, 1.5)), faders(9, at(7, 5, 60, 19), WHITE), screen(at(73, 7, 20, 7), RED), pads(4, 4, at(73, 19, 20, 32), SILVER), pads(8, 2, at(7, 35, 60, 17), SILVER)]),
	RhodesPolaris: machine('Rhodes', 'Chroma Polaris', INK, keyboard(5, faders(14, at(6, 6, 50, 18), WHITE), pads(12, 2, at(60, 8, 34, 12), BLUE, RED))),
	RhythmAce: machine('Ace Tone', 'Rhythm Ace', SILVER, preset(WHITE)),
	RolandCompurhythm1000: machine('Roland', 'CR-1000', INK, box(10, 2, SILVER, SILVER, BLUE)),
	RolandCompurhythm78: machine('Roland', 'CR-78', INK, preset(ORANGE, YELLOW, WHITE, BLUE)),
	RolandCompurhythm8000: machine('Roland', 'CR-8000', INK, steps(SILVER, BLUE, YELLOW, ORANGE, WHITE)),
	RolandD110: machine('Roland', 'D-110', INK, unit()),
	RolandD70: machine('Roland', 'D-70', INK, keyboard(6, screen(at(36, 6, 28, 15), BLUE), faders(4, at(8, 6, 20, 17), SILVER), pads(8, 2, at(68, 8, 26, 11), STEEL))),
	RolandDDR30: machine('Roland', 'DDR-30', INK, unit(RED, SILVER)),
	RolandJD990: machine('Roland', 'JD-990', INK, unit(BLUE)),
	RolandMC202: machine('Roland', 'MC-202', SILVER, [faders(12, at(6, 5, 60, 18), INK), screen(at(72, 7, 22, 9)), pads(16, 1, at(6, 27, 88, 6), STEEL), keys(3, at(6, 37, 88, 16))]),
	RolandMC303: machine('Roland', 'MC-303', '#39424f', [knobs(8, 1, at(6, 6, 60, 13), SILVER), screen(at(72, 7, 21, 8), RED), pads(12, 1, at(6, 24, 88, 6), RED, YELLOW, GREEN), keys(2, at(6, 35, 88, 18))]),
	RolandMT32: machine('Roland', 'MT-32', INK, unit()),
	RolandR8: machine('Roland', 'R-8', STEEL, box(8, 2, INK)),
	RolandS50: machine('Roland', 'S-50', INK, keyboard(5, screen(at(38, 8, 26, 9)), pads(8, 2, at(68, 8, 26, 11), STEEL))),
	RolandSH09: machine('Roland', 'SH-09', INK, keyboard(3, faders(13, at(6, 5, 62, 19), WHITE, WHITE, ORANGE), knobs(3, 1, at(72, 8, 22, 12), SILVER))),
	RolandSystem100: machine('Roland', 'System-100', STEEL, keyboard(3, faders(16, at(6, 5, 58, 19), WHITE), knobs(4, 2, at(68, 5, 26, 19), INK))),
	RolandTR505: machine('Roland', 'TR-505', STEEL, [screen(at(8, 8, 46, 17)), knobs(3, 1, at(60, 8, 33, 13), INK), pads(16, 1, at(6, 40, 88, 12), SILVER, ORANGE)]),
	RolandTR606: machine('Roland', 'TR-606', SILVER, [panel(INK, at(3, 4, 94, 28)), ...steps(SILVER, INK)]),
	RolandTR626: machine('Roland', 'TR-626', STEEL, [screen(at(8, 7, 40, 17)), faders(12, at(54, 6, 40, 19), WHITE), pads(16, 1, at(6, 40, 88, 12), SILVER, ORANGE)]),
	RolandTR707: machine('Roland', 'TR-707', CREAM, [panel(INK, at(3, 3, 94, 28)), screen(at(8, 7, 44, 19)), faders(12, at(56, 6, 38, 21), WHITE), pads(16, 1, at(6, 40, 88, 12), WHITE, ORANGE)]),
	RolandTR727: machine('Roland', 'TR-727', CREAM, [panel(INK, at(3, 3, 94, 28)), screen(at(8, 7, 44, 19)), faders(12, at(56, 6, 38, 21), WHITE), pads(16, 1, at(6, 40, 88, 12), WHITE, BLUE)]),
	RolandTR808: machine('Roland', 'TR-808', INK, [panel(ORANGE, at(24, 4, 72, 1.6)), ...steps(CREAM, RED, ORANGE, YELLOW, WHITE)]),
	RolandTR909: machine('Roland', 'TR-909', CREAM, [panel(SILVER, at(3, 3, 94, 29)), panel(ORANGE, at(3, 34, 94, 1.6)), ...steps(INK, WHITE)]),
	SakataDPM48: machine('Sakata', 'DPM-48', INK, box(8, 2, SILVER, ORANGE)),
	SequentialCircuitsDrumtracks: machine('Sequential Circuits', 'Drumtraks', INK, [panel(WOOD, at(0, 0, 4, 58)), panel(WOOD, at(96, 0, 4, 58)), ...studio(SILVER, BLUE)]),
	SequentialCircuitsTom: machine('Sequential Circuits', 'TOM', INK, box(8, 2, BLUE, SILVER)),
	SergeModular: machine('Serge', 'Modular', SILVER, modular(INK, BLUE, INK, RED)),
	SimmonsSDS400: machine('Simmons', 'SDS 400', INK, modular(SILVER, RED)),
	SimmonsSDS5: machine('Simmons', 'SDS 5', INK, modular(SILVER, RED, YELLOW, GREEN, BLUE)),
	SoundmastersR88: machine('Soundmaster', 'SR-88', INK, box(8, 1, SILVER, RED)),
	UnivoxMicroRhythmer12: machine('Univox', 'Micro-Rhythmer 12', SILVER, preset(INK)),
	ViscoSpaceDrum: machine('Visco', 'Space Drum', INK, modular(RED, SILVER)),
	XdrumLM8953: machine('Xdrum', 'LM8953', INK, box(8, 2, GREEN)),
	YamahaRM50: machine('Yamaha', 'RM50', INK, unit()),
	YamahaRX21: machine('Yamaha', 'RX21', INK, box(12, 2, STEEL)),
	YamahaRX5: machine('Yamaha', 'RX5', INK, [screen(at(38, 7, 30, 10)), faders(3, at(74, 6, 18, 18), SILVER), pads(12, 2, at(7, 30, 86, 22), STEEL, BLUE)]),
	YamahaRY30: machine('Yamaha', 'RY30', INK, box(6, 2, STEEL)),
	YamahaTG33: machine('Yamaha', 'TG33', INK, [screen(at(10, 8, 34, 10), BLUE), pads(8, 2, at(10, 26, 48, 22), STEEL), knobs(1, 1, at(66, 12, 28, 36), SILVER)]),
};

/** The short names Strudel knows a bank by, where the maker's name is not just left off (`"TR909"`). */
const SHORT: Readonly<Record<string, string>> = {
	percysyn: 'AJKPercusyn', linn: 'AkaiLinn', ace: 'RhythmAce', '9000': 'Linn9000', concertmatemg1: 'MoogConcertMateMG1', compurhythm78: 'RolandCompurhythm78',
	compurhythm1000: 'RolandCompurhythm1000', compurhythm8000: 'RolandCompurhythm8000', circuitsdrumtracks: 'SequentialCircuitsDrumtracks', circuitstom: 'SequentialCircuitsTom',
};
const MAKERS = /^(?:AJK|Akai|Alesis|Boss|Casio|Doepfer|Emu|Korg|Linn(?=LM)|Moog|Oberheim|Rhodes|Roland|Sakata|SequentialCircuits|Simmons|Soundmasters|Univox|Visco|Xdrum|Yamaha)/;
const BY_NAME: ReadonlyMap<string, string> = new Map([
	...Object.keys(MACHINES).flatMap((bank): [string, string][] => [[bank.replace(MAKERS, '').toLowerCase(), bank], [bank.toLowerCase(), bank]]),
	...Object.entries(SHORT),
]);

/** The name on the machine a bank is from, `Roland TR-909`. A bank we do not know, or only by a short name another kit may have too, keeps its own. */
export function machineName(bank: string): string {
	const found = machineOf(bank);
	if (found?.bank.toLowerCase() !== bank.toLowerCase()) return bank;
	return found.model.startsWith(found.maker) ? found.model : `${found.maker} ${found.model}`;
}

/** The machine a bank's name means, in any case, by its full name or Strudel's short one. */
export function machineOf(bank: string | undefined): (Machine & { readonly bank: string }) | undefined {
	const name = BY_NAME.get(bank?.trim().toLowerCase() ?? '');
	const found = name ? MACHINES[name] : undefined;
	return name && found ? { ...found, bank: name } : undefined;
}
