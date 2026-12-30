// The messages between the extension host and the editor tab of a master plugin (src/pluginPage/main.ts).

export type ToPluginPanel = { type: 'open'; html: string } | { type: 'messages'; messages: Uint8Array[] };
export type FromPluginPanel = { type: 'ready' } | { type: 'page'; data: Uint8Array };
