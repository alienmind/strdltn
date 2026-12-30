// What is kept between visits. VS Code hands it over with the extension's context, so `openStores` comes before the first use.
import type { ExtensionContext, Memento } from 'vscode';
import type { Store, Stores } from '../model/model';

let context: Pick<ExtensionContext, 'globalState' | 'workspaceState'> | undefined;

export function openStores(from: Pick<ExtensionContext, 'globalState' | 'workspaceState'>): void {
	context = from;
}

function storeOf(which: 'globalState' | 'workspaceState'): Store {
	const memento = (): Memento => {
		if (!context) throw new Error('the stores are not open yet');
		return context[which];
	};
	return { get: <T>(key: string, fallback?: T) => memento().get<T>(key) ?? (fallback as T), set: async (key, value) => memento().update(key, value) };
}

export const stores: Stores = { user: storeOf('globalState'), project: storeOf('workspaceState') };
