import * as vscode from 'vscode';
import { eachArg } from '../model/args';
import type { Actions } from '../model/model';
import { Place } from '../model/place';
import { placeOf, uriOf } from './places';

// Commands take anything, so no type says where a place meets a command of VS Code or a menu that hands over a Uri.
const outward = (value: unknown) => (Place.is(value) ? uriOf(value) : value);
const inward = (value: unknown) => (value instanceof vscode.Uri ? placeOf(value) : value);

export const actions: Actions = {
	register: (name, run) => vscode.commands.registerCommand(name, (...args: unknown[]) => (run as (...args: unknown[]) => unknown)(...eachArg(args, inward))),
	run: async <T>(name: string, ...args: unknown[]) => vscode.commands.executeCommand<T>(name, ...eachArg(args, outward)),
	names: async () => vscode.commands.getCommands(true),
};
