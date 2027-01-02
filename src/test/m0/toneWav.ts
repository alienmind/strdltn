// A sound for the tests that need a file of one, so no sound of anybody has to be in the repository.
const RATE = 22050;

/** A tone as a WAV file of one channel: 44 bytes of header, then 16 bit samples. */
export function toneWav(pitch: number, seconds = 0.3): Uint8Array {
	const count = Math.round(RATE * seconds);
	const file = Buffer.alloc(44 + count * 2);
	file.write('RIFF', 0);
	file.writeUInt32LE(36 + count * 2, 4);
	file.write('WAVEfmt ', 8);
	file.writeUInt32LE(16, 16);
	file.writeUInt16LE(1, 20);
	file.writeUInt16LE(1, 22);
	file.writeUInt32LE(RATE, 24);
	file.writeUInt32LE(RATE * 2, 28);
	file.writeUInt16LE(2, 32);
	file.writeUInt16LE(16, 34);
	file.write('data', 36);
	file.writeUInt32LE(count * 2, 40);
	for (let i = 0; i < count; i++) file.writeInt16LE(Math.round(9000 * Math.sin((2 * Math.PI * pitch * i) / RATE)), 44 + i * 2);
	return new Uint8Array(file);
}
