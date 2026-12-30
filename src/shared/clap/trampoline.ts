// A plugin calls its host through function pointers, which are entries of the module's table, and only a WebAssembly
// function may go there. This makes a small module that imports JavaScript functions and exports them again as such.

export const I32 = 0x7f;
export const I64 = 0x7e;
export type WasmType = typeof I32 | typeof I64;

/** A host function: the types of its arguments, of its results, and what it does. */
export interface HostFunction {
	takes: WasmType[];
	gives: WasmType[];
	run: (...args: never[]) => number | bigint | void;
}

function uleb(value: number): number[] {
	const bytes: number[] = [];
	let rest = value;
	do {
		bytes.push((rest & 127) | (rest > 127 ? 128 : 0));
		rest >>>= 7;
	} while (rest);
	return bytes;
}

const vector = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const text = (value: string): number[] => vector([...value].map((char) => [char.charCodeAt(0)]));

export function wasmFunctions(functions: Record<string, HostFunction>): WebAssembly.Exports {
	const entries = Object.entries(functions);
	const bytes = new Uint8Array([
		...[0, 97, 115, 109, 1, 0, 0, 0],
		...section(1, vector(entries.map(([, { takes, gives }]) => [0x60, ...vector(takes.map((t) => [t])), ...vector(gives.map((t) => [t]))]))),
		...section(2, vector(entries.map(([name], i) => [...text('e'), ...text(name), 0, ...uleb(i)]))),
		...section(7, vector(entries.map(([name], i) => [...text(name), 0, ...uleb(i)]))),
	]);
	const imports = Object.fromEntries(entries.map(([name, { run }]) => [name, run]));
	return new WebAssembly.Instance(new WebAssembly.Module(bytes), { e: imports as WebAssembly.ModuleImports }).exports;
}
