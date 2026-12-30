import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Place } from './place.ts';

test('a path of Windows, of Linux and of a server come back as they were written', () => {
	for (const path of ['c:\\songs\\my song.strudel', '/home/me/songs/a#b.strudel', '\\\\nas\\music\\a.wav']) assert.equal(Place.onDisk(path).disk, path);
	assert.equal(Place.onDisk('C:\\songs').disk, 'c:\\songs');
});

test('the drive letter does not make two places of one', () => {
	assert.ok(Place.onDisk('C:\\songs').same(Place.onDisk('c:/songs')));
});

test('a key can be read back', () => {
	for (const place of [Place.onDisk('c:\\songs\\50% ü #1.strudel'), Place.in('vscode-remote://ssh-remote+pc', '/home/me/a b.strudel'), Place.in('file://', '/')]) assert.ok(Place.read(place.key).same(place), place.key);
});

test('a key from VS Code is read as the same place, however it is encoded', () => {
	assert.ok(Place.read('file:///c%3A/songs/a%20b.strudel').same(Place.onDisk('C:\\songs\\a b.strudel')));
	assert.ok(Place.read('file:///c:/songs/a.strudel').same(Place.onDisk('C:\\songs\\a.strudel')));
	assert.ok(Place.read('vscode-remote://ssh-remote%2Bpc/home/a.strudel').same(Place.in('vscode-remote://ssh-remote+pc', '/home/a.strudel')));
});

test('below and above', () => {
	const song = Place.in('file://', '/songs/set/a.strudel');
	assert.equal(song.name, 'a.strudel');
	assert.equal(song.folder.path, '/songs/set');
	assert.equal(song.at('..', '..', 'lib', 'x/y.wav').path, '/songs/lib/x/y.wav');
	assert.equal(Place.in('file://', '/').at('..').path, '/');
});

test('what is in a folder', () => {
	const songs = Place.in('file://', '/songs');
	assert.deepEqual(songs.below(songs.at('set', 'a.strudel')), ['set', 'a.strudel']);
	assert.equal(songs.below(Place.in('file://', '/songs2/a.strudel')), undefined);
	assert.equal(songs.below(songs), undefined);
	assert.equal(songs.below(Place.in('vscode-remote://pc', '/songs/a')), undefined);
});

test('a key is written as VS Code writes the address of the same file', () => {
	assert.equal(Place.onDisk("C:\\songs\\it's (new)! 50%.strudel").key, 'file:///c%3A/songs/it%27s%20%28new%29%21%2050%25.strudel');
	assert.equal(Place.in('vscode-remote://ssh-remote+pc', '/home/a.strudel').key, 'vscode-remote://ssh-remote%2Bpc/home/a.strudel');
});

test('a song that is not a file yet keeps its address', () => {
	const song = Place.in('untitled:', 'Untitled-1');
	assert.equal(song.key, 'untitled:Untitled-1');
	assert.ok(Place.read(song.key).same(song));
});
