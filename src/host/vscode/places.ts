// A Place of the model as VS Code's Uri, and back.
import * as vscode from 'vscode';
import { Place } from '../model/place';

export const placeOf = (uri: vscode.Uri): Place => Place.in(uri.authority || uri.scheme === 'file' ? `${uri.scheme}://${uri.authority}` : `${uri.scheme}:`, uri.path);

export function uriOf({ realm, path }: Place): vscode.Uri {
	const at = realm.indexOf(':');
	return vscode.Uri.from({ scheme: realm.slice(0, at), authority: realm.slice(at + 1).replace(/^\/\//, ''), path });
}
