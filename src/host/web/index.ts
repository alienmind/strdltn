// The model on the web page: what `#host` is in the web build. It runs in the worker; the page (src/web/) draws and asks.
export * from '../model/machine';
export * from '../model/model';
export * from '../model/place';
export * from '../model/signal';
export * from '../model/song';
export * from '../model/tabs';
export * from '../model/views';
export { actions } from './commands';
export { desk } from './desk';
export { songs } from './documents';
export { machine, threads } from './machine';
export { notices, openLog } from './notices';
export { disk, home, project } from './project';
export { settings, stores } from './settings';
export { problems, tabs, texts } from './tabs';
export { views } from './views';
