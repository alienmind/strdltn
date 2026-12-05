// The 0.7 video's scenes (video/strdltn-v0.7.0.json), as driver.cjs plays them: one take (capture.mjs, ONE_TAKE) of
// examples/12-video.strudel. The script is still a draft being refined, so no scene has its steps yet: each one only
// holds on the window for the length of its voice. The steps are written once the script is final, from the
// "steps" of each scene in strdltn-v0.7.0.json, with the helpers of scenes-fm1.cjs.
const script = require('../strdltn-v0.7.0.json');

module.exports = {
	list: script.scenes.map((scene) => ({
		id: scene.id,
		...(scene.extra ? { extra: scene.extra } : {}),
		run: async (ctx) => {
			await ctx.full();
			ctx.say(`${scene.id}: no steps yet (draft script)`);
		},
	})),
};
