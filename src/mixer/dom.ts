// What every module of the Faders view's page shares: the message to the host.
import type { FromMixer } from '../shared/mixer.ts';
import { vscodeApi } from '../ui/dom.ts';

export const vscode = vscodeApi<FromMixer>();
export const post = (message: FromMixer) => vscode.postMessage(message);
