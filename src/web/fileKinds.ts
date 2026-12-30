import { iconHtml } from './icons';

const KINDS: [RegExp, string][] = [
	[/\.strudel$/i, 'song'],
	[/\.(png|jpe?g|webp|gif|svg)$/i, 'picture'],
	[/\.(mp3|wav|ogg|flac|m4a|aac)$/i, 'sample'],
	[/\.(fwsc|vibe|wasm)$/i, 'firmware'],
	[/\.midi?$/i, 'midi'],
];

export const isPicture = (path: string) => KINDS[1]![0].test(path);
export const isSound = (path: string) => KINDS[2]![0].test(path);
export const fileIcon = (path: string): string => iconHtml(KINDS.find(([test]) => test.test(path))?.[1] ?? 'text');
