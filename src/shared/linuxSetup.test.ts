import assert from 'node:assert/strict';
import test from 'node:test';
import { copyText, listedGroups, parseLimitsConf, rootSections } from './linuxSetup.ts';

const nobody = { groups: ['jaime', 'wheel'], listedIn: ['wheel'] };

test('limits files: the groups with real-time or nice, soft lines and comments left out', () => {
	const fedora = '# PipeWire\n@pipewire   - rtprio  95\n@pipewire   - nice    -19\n@pipewire   - memlock 4194304\n';
	assert.deepEqual(parseLimitsConf('/etc/security/limits.d/25-pw-rlimits.conf', fedora), [{ group: 'pipewire', file: '/etc/security/limits.d/25-pw-rlimits.conf', rtprio: 95, nice: -19 }]);
	assert.deepEqual(parseLimitsConf('a.conf', '@audio soft rtprio 95\njaime - rtprio 99\n@audio hard rtprio 70\n'), [{ group: 'audio', file: 'a.conf', rtprio: 70, nice: 0 }]);
	assert.deepEqual(parseLimitsConf('a.conf', '@audio - memlock unlimited\n'), []);
});

test('/etc/group lists the groups of the next login', () => {
	assert.deepEqual(listedGroups('realtime:x:967:jaime,anna\naudio:x:995:anna\nwheel:x:998:jaime\n', 'jaime'), ['realtime', 'wheel']);
});

test('Arch: the realtime-privileges package and its group', () => {
	const [section] = rootSections('arch', [], nobody, false);
	assert.deepEqual(section?.steps.map((s) => s.command), ['sudo pacman -S --needed realtime-privileges', 'sudo gpasswd -a "$USER" realtime']);
	assert.equal(section?.steps[1]?.undo, 'sudo gpasswd -d "$USER" realtime');
});

test('Debian and Ubuntu: a limits file for audio and the audio group', () => {
	const [section] = rootSections('debian', [], nobody, false);
	assert.equal(section?.steps[0]?.command, "printf '@audio - rtprio 95\\n@audio - nice -10\\n' | sudo tee /etc/security/limits.d/95-strdltn-audio.conf");
	assert.equal(section?.steps[0]?.undo, 'sudo rm /etc/security/limits.d/95-strdltn-audio.conf');
	assert.equal(section?.steps[1]?.command, 'sudo gpasswd -a "$USER" audio');
});

test('Fedora: its pipewire group when the limits file is there, else the generic group', () => {
	const pw = [{ group: 'pipewire', file: '/etc/security/limits.d/25-pw-rlimits.conf', rtprio: 95, nice: -19 }];
	const [section] = rootSections('fedora', pw, nobody, false);
	assert.deepEqual(section?.steps.map((s) => s.command), ['sudo gpasswd -a "$USER" pipewire']);
	assert.match(section?.steps[0]?.what ?? '', /25-pw-rlimits.conf lets use real-time priority up to 95/);
	const [generic] = rootSections('fedora', [], nobody, false);
	assert.deepEqual(generic?.steps.map((s) => s.command.split(' ').slice(0, 3).join(' ')), ['sudo groupadd -f', "printf '@realtime -", 'sudo gpasswd -a']);
});

test('no real-time steps for a group the account has or gets at the next login; rtkit when asked', () => {
	const rt = [{ group: 'realtime', file: '/etc/security/limits.d/99-realtime-privileges.conf', rtprio: 98, nice: 0 }];
	assert.deepEqual(rootSections('arch', rt, { groups: ['realtime'], listedIn: ['realtime'] }, false), []);
	assert.deepEqual(rootSections('arch', rt, { groups: [], listedIn: ['realtime'] }, false), []);
	const sections = rootSections('other', [], nobody, true);
	assert.equal(sections.length, 2);
	assert.equal(sections[1]?.steps[0]?.command, '# install the package rtkit with your package manager');
	assert.equal(rootSections('debian', [], nobody, true)[1]?.steps[0]?.command, 'sudo apt install rtkit');
});

test('the copied text is sh: each step a comment line with its undo, then the command', () => {
	const text = copyText(rootSections('arch', [], nobody, false));
	const lines = text.split('\n');
	assert.equal(lines[0], '# strdltn: Real-time priority for your account, then log out and in again');
	assert.match(lines[1] ?? '', /^# Installs realtime-privileges.* Undo: sudo pacman -Rns realtime-privileges$/);
	assert.equal(lines[2], 'sudo pacman -S --needed realtime-privileges');
	assert.ok(lines.every((line) => line === '' || line.startsWith('#') || line.startsWith('sudo ') || line.startsWith('printf ')));
});
