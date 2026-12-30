// What the integration test does with the master plugins: what the commands do, without their dialogs.
import { Place, uriOf } from '#host';
import * as vscode from 'vscode';
import type { InstalledPlugin } from '../../shared/plugins';
import type { MasterPlugins } from './host';
import type { PluginLibrary } from './library';
import type { PluginMarket } from './market';
import type { PluginWindows } from './windows';

export interface PluginApi {
	/** Installs a plugin from a file or an http address of this computer. */
	pluginAdd(from: string): Promise<InstalledPlugin>;
	/** Installs a plugin of the catalog, over the network. */
	pluginInstall(id: string): Promise<InstalledPlugin>;
	/** Puts it on the master of an open song. */
	pluginInsert(uri: Place, id: string): Promise<number>;
	/** Makes its window; the address a browser would be sent to, which is not opened here. */
	pluginOpen(uri: Place, id: string): Promise<string | undefined>;
	pluginRemove(id: string): Promise<void>;
	/** The last thing an engine said of it. */
	pluginStatus(id: string): { ready: boolean; error?: string } | undefined;
}

export function pluginApi(d: { plugins: MasterPlugins; pluginLibrary: PluginLibrary; pluginMarket: PluginMarket; pluginWindows: PluginWindows }): PluginApi {
	const installed = (id: string): InstalledPlugin => {
		const plugin = d.pluginLibrary.find(id);
		if (!plugin) throw new Error(`${id} is not installed`);
		return plugin;
	};
	return {
		pluginAdd: (from) => (/^http:/.test(from) ? d.pluginLibrary.addAddress(from) : d.pluginLibrary.addFile(Place.onDisk(from))),
		pluginInstall: (id) => d.pluginMarket.install(id),
		pluginInsert: async (uri, id) => d.plugins.insert(await vscode.workspace.openTextDocument(uriOf(uri)), installed(id)),
		pluginOpen: async (uri, id) => {
			const document = await vscode.workspace.openTextDocument(uriOf(uri));
			await d.plugins.open(document, installed(id), await d.plugins.insert(document, installed(id)));
			return d.pluginWindows.address;
		},
		pluginRemove: (id) => d.pluginLibrary.remove(id),
		pluginStatus: (id) => d.plugins.status.get(id),
	};
}
