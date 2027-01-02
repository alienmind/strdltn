// The launch settings of the user: `strdltn.launch.*`, set in the Settings editor or under Setup on a Push.
import { settings } from '#host';
import { type LaunchSettings, readLaunchSettings } from '../shared/launchSettings';

export const LAUNCH_SECTION = 'strdltn.launch';

export const launchSettings = (): LaunchSettings => readLaunchSettings((name) => settings.get(`${LAUNCH_SECTION}.${name}`));
