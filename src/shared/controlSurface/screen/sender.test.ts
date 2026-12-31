import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FRAME_HEADER } from './draw.ts';
import { type DisplayDevice, PushScreen } from './sender.ts';

class FakeDisplay implements DisplayDevice {
	configuration: unknown = undefined;
	readonly calls: string[] = [];
	readonly sent: Uint8Array[] = [];
	hold?: Promise<void>;
	broken = false;
	open = async () => void this.calls.push('open');
	close = async () => void this.calls.push('close');
	selectConfiguration = async (value: number) => void this.calls.push(`configuration ${value}`);
	claimInterface = async (index: number) => void this.calls.push(`interface ${index}`);
	transferOut = async (endpoint: number, data: Uint8Array) => {
		assert.equal(endpoint, 1);
		if (this.broken) throw new Error('unplugged');
		this.sent.push(data);
		await this.hold;
		return { status: 'ok' };
	};
}

const text = (title: string) => ({ kind: 'text', title, line: '' }) as const;
const settle = () => new Promise((done) => setTimeout(done, 5));

test('a picture is the header and 160 lines of 2048 bytes', async () => {
	const device = new FakeDisplay();
	const screen = await PushScreen.open(device, assert.fail);
	assert.deepEqual(device.calls, ['open', 'configuration 1', 'interface 0']);
	screen.show(text('one'));
	await settle();
	assert.deepEqual(device.sent.map((data) => data.length), [16, 160 * 2048]);
	assert.deepEqual(device.sent[0], FRAME_HEADER);
	await screen.close();
});

test('while a picture is on its way only the newest of the next ones follows', async () => {
	const device = new FakeDisplay();
	const screen = await PushScreen.open(device, assert.fail);
	let release = () => {};
	device.hold = new Promise((done) => (release = done));
	screen.show(text('one'));
	screen.show(text('two'));
	screen.show(text('three'));
	device.hold = undefined;
	release();
	await settle();
	const pictures = device.sent.filter((data) => data.length > 16);
	assert.equal(pictures.length <= 2, true);
	const fresh = new FakeDisplay();
	const other = await PushScreen.open(fresh, assert.fail);
	other.show(text('three'));
	await settle();
	assert.deepEqual(pictures.at(-1), fresh.sent[1]);
	await Promise.all([screen.close(), other.close()]);
});

test('a display that goes away is reported once and gets nothing more', async () => {
	const device = new FakeDisplay();
	const problems: string[] = [];
	const screen = await PushScreen.open(device, (error) => problems.push(error.message));
	device.broken = true;
	screen.show(text('one'));
	await settle();
	screen.show(text('two'));
	await settle();
	assert.deepEqual(problems, ['unplugged']);
	assert.equal(device.sent.length, 0);
});
