import type { Views } from '../model/views';
import { post } from './shell';

export const views: Views = {
	reveal: async (view, { quietly = false } = {}) => post({ type: 'reveal', view, focus: !quietly }),
};
