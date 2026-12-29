// Tries a control surface without VS Code: finds a Launchkey MK3 or a Push, takes it over, lights a test picture on its
// pads and prints every control as our profile reads it. Ctrl+C gives the device back.
//   pnpm surface:probe                 waits for a device
//   pnpm surface:probe --list          prints the MIDI ports and what is found among them
//   pnpm surface:probe --seconds 5     ends by itself
//   pnpm surface:probe --as push --port "name of its User port" --out "..."     for a device whose port has a name we do not know
// It sends only what the profiles send (src/shared/controlSurface/): the mode, lights and text. Nothing is stored in a device.
import { Input, Output } from '@julusian/midi';
import { findSurfaces } from '../../src/shared/controlSurface/detect.ts';
import { LAUNCHKEY_MK3, LAUNCHKEY_PALETTE } from '../../src/shared/controlSurface/launchkey.ts';
import { push } from '../../src/shared/controlSurface/push.ts';

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const seconds = Number(option('--seconds') ?? 0);
const names = (port) => Array.from({ length: port.getPortCount() }, (_, i) => port.getPortName(i));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const hex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ');

function ports() {
	const input = new Input();
	const output = new Output();
	const found = { inputs: names(input), outputs: names(output) };
	input.destroy?.();
	output.destroy?.();
	return found;
}

async function find() {
	const port = option('--port');
	if (port) {
		const output = option('--out') ?? port;
		return { profile: option('--as') === 'push' ? push('Push') : LAUNCHKEY_MK3, input: port, output };
	}
	for (let told = false; ; told = true) {
		const [found] = findSurfaces(ports());
		if (found) return found;
		if (!told) console.log(`No Launchkey MK3 or Push yet. Plug it in and turn it on; this waits. Ctrl+C ends.\nInputs now: ${ports().inputs.join(', ') || 'none'}`);
		await sleep(1000);
	}
}

/** A color per column, low light on every second row, the top left pad white. */
function testPicture(profile) {
	const picture = [];
	for (let row = 0; row < profile.rows; row++) {
		for (let column = 0; column < profile.columns; column++) {
			const hexColor = row + column === 0 ? '#ffffff' : LAUNCHKEY_PALETTE[(column * 2) % LAUNCHKEY_PALETTE.length].hex;
			picture.push([{ kind: 'pad', column, row }, { hex: hexColor, dim: row % 2 === 1 }]);
		}
		picture.push([{ kind: 'scene', row }, { hex: '#00ff00' }]);
	}
	for (let column = 0; column < profile.columns; column++) picture.push([{ kind: 'stopColumn', column }, { hex: '#ffffff' }]);
	for (const direction of ['up', 'down', 'left', 'right']) picture.push([{ kind: 'move', direction }, { hex: '#ffffff' }]);
	picture.push([{ kind: 'play' }, { hex: '#00ff00' }]);
	return picture;
}

const describe = (action) => (action ? Object.entries(action).map(([key, value]) => (key === 'type' ? value : `${key} ${typeof value === 'number' ? Number(value.toFixed(3)) : value}`)).join(', ') : '(not used)');

function openAt(port, list, name) {
	try {
		port.openPort(list.indexOf(name));
	} catch (error) {
		console.error(`${name} does not open: ${error.message}. Close the other program that uses it (Ableton Live, Components, VS Code) and try again.`);
		process.exit(1);
	}
}

if (args.includes('--list')) {
	const all = ports();
	console.log(JSON.stringify({ ...all, surfaces: findSurfaces(all).map((f) => `${f.profile.name}: ${f.input} / ${f.output}`) }, null, 2));
	process.exit(0);
}

const { profile, input: inputName, output: outputName } = await find();
console.log(`${profile.name}: in "${inputName}", out "${outputName}"`);
const pressed = new Set();
const input = new Input();
const output = new Output();
// SysEx in as well: a Push answers a mode change with it.
input.ignoreTypes(false, true, true);
input.on('message', (_seconds, bytes) => {
	const action = profile.read(bytes);
	console.log(`${hex(bytes).padEnd(12)} ${describe(action)}`);
	if (action?.type === 'shown') light();
	if (action?.type === 'fader') send(profile.levelText?.(action.index, `Fader ${action.index + 1}`, action.position.toFixed(2)) ?? []);
	// Once per pad: a port that sends back what it gets would go round for ever.
	if (action?.type === 'pad' && !pressed.has(`${action.column}/${action.row}`) && pressed.add(`${action.column}/${action.row}`)) send(profile.light({ kind: 'pad', column: action.column, row: action.row }, { hex: '#ffffff' }));
});
openAt(input, names(input), inputName);
openAt(output, names(output), outputName);
const send = (messages) => messages.forEach((message) => output.sendMessage(message));
const picture = testPicture(profile);
const light = () => picture.forEach(([target, color]) => send(profile.light(target, color)));

let ended = false;
function giveBack() {
	if (ended) return;
	ended = true;
	picture.forEach(([target]) => send(profile.light(target, undefined)));
	send([...profile.leave]);
	input.closePort();
	output.closePort();
	console.log('The device is given back.');
	process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, giveBack);

send([...profile.enter]);
await sleep(100);
light();
send(profile.screen?.(['strdltn probe', 'press anything']) ?? []);
console.log('The pads should show one color per column, every second row darker, the top left pad white.');
console.log('Press each pad, button and fader: bytes, then what strdltn does with them. A pressed pad turns white. Ctrl+C ends.');
if (seconds) setTimeout(giveBack, seconds * 1000);
