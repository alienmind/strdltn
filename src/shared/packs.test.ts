// Cases for the pack rules in packs.ts. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cacheSegments, findPackSources, hasOwnBases, mapFolder, packAddress, packFileUrls, packFiles, relocateMap, resolveBase, sampleUrl, unsafeFile } from './packs.ts';

test('a song names its packs', () => {
	const song = [
		`samples('github:eddyflux/crate')`,
		`// samples('github:not/used')`,
		`await samples("https://example.org/kit/strudel.json")`,
		`samples('https://shabda.ndre.gr/bass.json?strudel=1')`,
		`samples('github:eddyflux/crate')`,
	].join('\n');
	assert.deepEqual(findPackSources(song), ['github:eddyflux/crate', 'https://example.org/kit/strudel.json']);
});

test('where the map of a pack is', () => {
	assert.deepEqual(packAddress('github:eddyflux/crate'), {
		map: 'https://raw.githubusercontent.com/eddyflux/crate/main/strudel.json',
		folder: 'https://raw.githubusercontent.com/eddyflux/crate/main/',
		name: 'strudel.json',
	});
	assert.deepEqual(packAddress('https://example.org/kit/piano.json'), {
		map: 'https://example.org/kit/piano.json',
		folder: 'https://example.org/kit/',
		name: 'piano.json',
	});
	assert.equal(packAddress('https://example.org/kit.json?x=1'), undefined);
	assert.equal(packAddress('http://example.org/kit.json'), undefined);
});

test('the place of a folder in the cache', () => {
	// The place a github: pack had before https addresses were cached. It must not move.
	assert.deepEqual(cacheSegments('https://raw.githubusercontent.com/eddyflux/crate/main/'), ['github', 'eddyflux', 'crate', 'main']);
	assert.deepEqual(cacheSegments('https://example.org:8443/a/b/'), ['https', 'example.org_8443', 'a', 'b']);
	assert.equal(cacheSegments('https://example.org/a/b'), undefined);
	assert.equal(cacheSegments('https://example.org/a/?x=1'), undefined);
	assert.equal(cacheSegments('http://example.org/a/'), undefined);
	assert.equal(cacheSegments('github:eddyflux/crate'), undefined);
});

test('a path that would leave the cache folder', () => {
	for (const file of ['../x.wav', 'a/../../x.wav', '/x.wav', '\\x.wav', 'a\\..\\x.wav', 'https://example.org/x.wav', 'c:/x.wav', ''])
		assert.equal(unsafeFile(file), true, file);
	for (const file of ['x.wav', 'bd/10 kick #1.wav', 'a/b/c..d.wav']) assert.equal(unsafeFile(file), false, file);
});

test('the files of a map', () => {
	const map = { _base: 'https://example.org/', bd: 'bd/a.wav', sd: ['sd/a.wav', 'sd/b.wav'], piano: { c3: 'p/c3.mp3', e3: ['p/e3.mp3'] } };
	assert.deepEqual(packFiles(map), ['bd/a.wav', 'sd/a.wav', 'sd/b.wav', 'p/c3.mp3', 'p/e3.mp3']);
	assert.equal(hasOwnBases(map), false);
	assert.equal(hasOwnBases({ piano: { _base: 'https://example.org/p/', c3: 'c3.mp3' } }), true);
});


const raw = 'https://raw.githubusercontent.com/alienmind/strdltn-template/abc123';

test('the base of a map without _base has no trailing slash, as getBaseURL', () => {
	assert.equal(mapFolder(`${raw}/samples/strudel.json`), `${raw}/samples`);
	assert.equal(mapFolder('github:user/repo/strudel.json'), 'github:user/repo');
});

test('a github or bubo base becomes a folder address with a slash, as githubPath', () => {
	assert.equal(resolveBase('github:tidalcycles/dirt-samples'), 'https://raw.githubusercontent.com/tidalcycles/dirt-samples/main/');
	assert.equal(resolveBase('bubo:waveforms'), 'https://raw.githubusercontent.com/Bubobubobubobubo/dough-waveforms/main/');
	assert.equal(resolveBase('https://example.org/kit'), 'https://example.org/kit');
});

test('upstream glues base and file as they are', () => {
	// The 1.3.0 bug of the template's pack: a plain path after a base without a slash.
	assert.equal(sampleUrl(`${raw}/samples`, 'sos-vocals/a.mp3'), `${raw}/samplessos-vocals/a.mp3`);
	assert.equal(sampleUrl(`${raw}/samples`, '/sos-vocals/a.mp3'), `${raw}/samples/sos-vocals/a.mp3`);
	assert.equal(sampleUrl('github:user/repo', 'bd/1.wav'), 'https://raw.githubusercontent.com/user/repo/main/bd/1.wav');
});

test('files of a map without _base, written from its folder', () => {
	const map = { vox: ['/sos-vocals/a.mp3'], blip: '/blip/blip.wav' };
	const files = packFileUrls(map, `${raw}/samples/strudel.json`, `${raw}/samples/`, ['/sos-vocals/a.mp3', '/blip/blip.wav']);
	assert.deepEqual(files[0], { file: '/sos-vocals/a.mp3', url: `${raw}/samples/sos-vocals/a.mp3`, path: 'sos-vocals/a.mp3' });
	assert.deepEqual(relocateMap(map, files), { vox: ['sos-vocals/a.mp3'], blip: 'blip/blip.wav' });
});

test('a map without _base and plain paths gives the address upstream fails on', () => {
	const [file] = packFileUrls({}, `${raw}/samples/strudel.json`, `${raw}/samples/`, ['sos-vocals/a.mp3']);
	assert.equal(file?.url, `${raw}/samplessos-vocals/a.mp3`);
	assert.equal(file?.path, 'samplessos-vocals/a.mp3');
});

test('a _base on another repository keeps the paths of the map', () => {
	const map = { _base: 'https://raw.githubusercontent.com/tidalcycles/Dirt-Samples/master/', bd: ['bd/1.wav'] };
	const files = packFileUrls(map, 'https://raw.githubusercontent.com/x/y/main/strudel.json', 'https://raw.githubusercontent.com/x/y/main/', ['bd/1.wav']);
	assert.deepEqual(files[0], { file: 'bd/1.wav', url: 'https://raw.githubusercontent.com/tidalcycles/Dirt-Samples/master/bd/1.wav', path: 'bd/1.wav' });
	assert.deepEqual(relocateMap(map, files), { bd: ['bd/1.wav'] });
});

test('note maps are relocated too', () => {
	const map = { piano: { c4: '/p/c4.wav', d4: ['/p/d4.wav'] } };
	const files = packFileUrls(map, 'https://e.org/k/strudel.json', 'https://e.org/k/', ['/p/c4.wav', '/p/d4.wav']);
	assert.deepEqual(relocateMap(map, files), { piano: { c4: 'p/c4.wav', d4: ['p/d4.wav'] } });
});
