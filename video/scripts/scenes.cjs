// A recording's script and its scenes. A video in another language is a script of its own that plays the gestures of the
// first: `gestures` names the recording whose scenes-<recording>.cjs it uses, and `cues` gives its words for the words
// those gestures wait for (doc/VIDEO.md, "Languages").
const fs = require('fs');
const path = require('path');

const video = path.resolve(__dirname, '..');

/** The script in video/*.json with this name in its `recording` field. */
function scriptOf(recording) {
	for (const file of fs.readdirSync(video).filter((name) => name.endsWith('.json'))) {
		const script = JSON.parse(fs.readFileSync(path.join(video, file), 'utf8'));
		if (script.recording === recording && Array.isArray(script.scenes)) return script;
	}
	return {};
}

/** The scenes a recording plays (`list`, `setup`, `stage`) and its words for their cues. */
function scenesOf(recording) {
	const script = scriptOf(recording);
	const scenes = require(path.join(__dirname, `scenes-${script.gestures ?? recording}.cjs`));
	return { scenes: scenes.of ? scenes.of(script) : scenes, translated: script.cues ?? {} };
}

module.exports = { scenesOf };
