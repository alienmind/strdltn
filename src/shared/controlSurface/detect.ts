// Which ports are control surfaces we know, by their names. A device has two or three ports with near the same name, and
// each system names them its own way. Windows' names were read from the devices ("LKMK3 MIDI", "MIDIIN2 (LKMK3 MIDI)",
// "Ableton Push 3 MIDI", "MIDIIN2 (Ableton Push 3 MIDI)"); the others are from the makers' documents.
import { LAUNCHKEY_MK3 } from './launchkey.ts';
import type { PortNames } from './midiPort.ts';
import type { SurfaceProfile } from './model.ts';
import { push } from './push.ts';

export interface FoundSurface {
	profile: SurfaceProfile;
	input: string;
	output: string;
}

/** The second port of a device on Windows, as a driver or Windows names it. */
const SECOND = /^MIDI(IN|OUT)2 ?\(|\(Port 2\)/i;

const KINDS: { profile: (name: string) => SurfaceProfile; device: RegExp; port: (name: string) => boolean }[] = [
	{
		profile: () => LAUNCHKEY_MK3,
		// The Mini and the MK4 have other messages.
		device: /LKMK3|Launchkey (?!Mini).*MK3/i,
		port: (name) => /DAW/i.test(name) || SECOND.test(name),
	},
	{
		profile: (name) => push(/Push 3/i.test(name) ? 'Push 3' : 'Push 2'),
		device: /Ableton Push [23]/i,
		port: (name) => /User/i.test(name) || SECOND.test(name),
	},
];

/** The surfaces among the ports, each with its input and output. Two devices of a kind pair up in the order of the ports. */
export function findSurfaces(names: PortNames): FoundSurface[] {
	return KINDS.flatMap((kind) => {
		const ours = (list: string[]) => list.filter((name) => kind.device.test(name) && kind.port(name));
		const outputs = ours(names.outputs);
		return ours(names.inputs).flatMap((input, i) => (outputs[i] === undefined ? [] : [{ profile: kind.profile(input), input, output: outputs[i] }]));
	});
}
