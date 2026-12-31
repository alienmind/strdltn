// How loud the Browser's previews are against the song: the setting `strdltn.browser.previewLevel`. It counts where the page
// plays a preview itself and where the song's engine does.
import { type Disposable, settings } from '#host';
import { previewLevel } from '../shared/preview';

const KEY = 'strdltn.browser.previewLevel';

export const previewLevelNow = (): number => previewLevel(settings.get(KEY));

/** Calls `changed` with each new level. */
export const onPreviewLevel = (changed: (level: number) => void): Disposable =>
	settings.onChange((touches) => {
		if (touches(KEY)) changed(previewLevelNow());
	});
