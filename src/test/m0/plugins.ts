// Step of the integration test: the master plugins. A gain (src/test/fixtures/gain.wasm) is installed from its file and
// from an address, goes on the master while the song plays, and Record hears it: at once, without a hole in the sound, at the
// level the song's line says, and gone with its line. A file that is no plugin is refused. Its window is an editor tab.
//
// With STRDLTN_PLUGIN_BROWSER=<a .wasm that uses the camera> the step also puts that plugin on the song, writes the address
// of its page to plugin-address.json among the pictures, and plays until plugin-done.json is there: a script with a browser
// of its own does the rest.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { toBase64 } from '../../shared/bytesJson';
import type { EngineState } from '../../shared/engineControl';
import { must } from '../../shared/must';
import { readWav } from '../../extension/render';
import { type Ctx, sleep } from './context';
import { placeOf } from '../../host/vscode/places';

/** One steady tone, so a hole in the sound shows. */
const TONE = 'setcps(1)\n$tone: note("c3").s("sawtooth").gain(0.5)\n';
/** A short click every second, for a take of the plugin in the browser. */
const CLICKS = 'setcps(1)\n$click: note("c6").s("square").decay(0.04).sustain(0).gain(3)\n';
const GAIN = 'com.example.template';
const CAMERA = 'eu.alienmind.dawcamweb';
const TAKE_MS = 1500;

/** The gain's state: its magic, two parameters, each an id and a value. */
function gainState(db: number): string {
	const bytes = new Uint8Array(32);
	const view = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode('WDP1'));
	view.setUint32(4, 2, true);
	view.setUint32(8, 1, true);
	view.setFloat64(12, db, true);
	view.setUint32(20, 2, true);
	view.setFloat64(24, 1, true);
	return toBase64(bytes);
}

interface Take {
	/** RMS of the last half second. */
	level: number;
	/** The longest run of near silence, ms. */
	hole: number;
}

async function take(t: Ctx, song: vscode.Uri, during?: () => Promise<unknown>): Promise<Take> {
	const folder = vscode.Uri.joinPath(song, '..');
	const wavs = async () => (await vscode.workspace.fs.readDirectory(folder)).map(([name]) => name).filter((name) => /^plugins-test\.rec-.*\.(wav|mp3)$/.test(name));
	const before = await wavs();
	await vscode.commands.executeCommand('strdltn.record');
	await during?.();
	await sleep(TAKE_MS);
	await vscode.commands.executeCommand('strdltn.record');
	let made: string[] = [];
	// The MP3 is written after the WAV: with both there, the WAV is whole.
	await t.until(async () => (made = (await wavs()).filter((name) => !before.includes(name))).length === 2, 20000);
	const wav = readWav(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(folder, must(made.find((name) => name.endsWith('.wav')), 'the take'))));
	for (const name of made) await vscode.workspace.fs.delete(vscode.Uri.joinPath(folder, name));
	const left = Float64Array.from({ length: Math.floor(wav.samples.length / wav.channels) }, (_, i) => (wav.samples[i * wav.channels] ?? 0) / 32768);
	const end = left.subarray(-Math.round(wav.rate / 2));
	let hole = 0;
	let quiet = 0;
	for (const sample of left.subarray(Math.round(wav.rate / 10))) {
		quiet = Math.abs(sample) < 1e-4 ? quiet + 1 : 0;
		hole = Math.max(hole, quiet);
	}
	return { level: Math.sqrt(end.reduce((sum, x) => sum + x * x, 0) / end.length), hole: (hole / wav.rate) * 1000 };
}

const db = (a: number, b: number) => Math.round(20 * Math.log10(a / b) * 100) / 100;

async function runGain(t: Ctx, song: vscode.Uri, r: Record<string, unknown>): Promise<void> {
	const { api, until } = t;
	const file = join(must(process.env.STRDLTN_TEST_FIXTURES, 'STRDLTN_TEST_FIXTURES'), 'gain.wasm');
	r.refused = await api.pluginAdd(__filename).then(() => 'installed', (error: Error) => error.message);
	const server = createServer((_request, response) => response.end(readFileSync(file)));
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const { port } = server.address() as { port: number };
	r.fromAddress = (await api.pluginAdd(`http://127.0.0.1:${port}/gain.wasm`)).name;
	server.close();
	r.fromFile = (await api.pluginAdd(file)).id;

	await t.openSong(song, TONE, true);
	const plain = await take(t, song);
	const inserted = await take(t, song, async () => {
		await api.pluginInsert(placeOf(song), GAIN);
		r.ready = await until(() => api.pluginStatus(GAIN)?.ready === true, 10000);
	});
	r.insertHoleMs = [plain.hole, inserted.hole];
	r.insertLevel = db(inserted.level, plain.level);
	r.line = (await t.textLf(song)).split('\n')[0];
	const edit = async (from: string | RegExp, to: string) => t.restore(song, (await t.textLf(song)).replace(from, to));
	await edit(`id=${GAIN}`, `id=${GAIN} state=${gainState(-12)}`);
	// The host sends the chain 300 ms after the edit.
	await sleep(500);
	r.stateLevel = db((await take(t, song)).level, plain.level);
	const tabs = () => vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => tab.label === 'Template');
	await api.pluginOpen(placeOf(song), GAIN);
	r.tab = await until(() => tabs().length === 1, 5000);
	await sleep(1500);
	await t.shot('plugin-gain');
	await vscode.window.tabGroups.close(tabs());
	await edit(/^.*@master.*\n/, '');
	await sleep(500);
	r.removedLevel = db((await take(t, song)).level, plain.level);
	r.health = t.healthy(song);
}

/** The same gain while the engine page plays the song: the page loads the plugin and its take is as much quieter. */
async function runEnginePage(t: Ctx, song: vscode.Uri, r: Record<string, unknown>): Promise<void> {
	const { api, until } = t;
	const config = vscode.workspace.getConfiguration('strdltn');
	const plays = async () => ((await api.engineState()) as EngineState | undefined)?.started === true;
	const query = process.env.STRDLTN_ENGINE_QUERY;
	// A page in a muted window counts as silent and drops slots: see enginePage.ts.
	process.env.STRDLTN_ENGINE_QUERY = query ?? 'drops=0';
	await vscode.commands.executeCommand('strdltn.stop');
	await t.restore(song, TONE);
	await config.update('experimental.engineHost', 'browser', vscode.ConfigurationTarget.Global);
	try {
		await until(() => api.enginePage().active, 3000);
		await vscode.commands.executeCommand('strdltn.play');
		r.pagePlays = await until(plays, 45000);
		// Out of sight, the page of a muted window gets a timer a second and leaves notes out: the song goes to a group beside it.
		await vscode.commands.executeCommand('workbench.action.moveEditorToNextGroup');
		await sleep(1500);
		const plain = await take(t, song);
		r.pageAgain = db((await take(t, song)).level, plain.level);
		await t.restore(song, `// @master 1 wclap "Template" id=${GAIN} state=${gainState(-12)}\n${TONE}`);
		r.pageReady = await until(() => api.pluginStatus(GAIN)?.ready === true, 10000);
		await sleep(500);
		const quieter = await take(t, song);
		r.pageTakes = [plain, quieter];
		r.pageLevel = db(quieter.level, plain.level);
	} finally {
		if (query === undefined) delete process.env.STRDLTN_ENGINE_QUERY;
		await vscode.commands.executeCommand('strdltn.stop');
		await config.update('experimental.engineHost', undefined, vscode.ConfigurationTarget.Global);
		const tabs = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => tab.label === 'strdltn engine' && tab.input === undefined);
		await vscode.window.tabGroups.close(tabs, true).then(undefined, () => undefined);
	}
}

/** The Library's WebCLAP category: DAWCamWeb is there to install, comes from its release, and moves to Installed. */
async function runCatalog(t: Ctx, r: Record<string, unknown>): Promise<void> {
	const { api } = t;
	const rows = (group: string) => api.browserFind({ category: 'webclap', group });
	r.offered = rows('Available')[0];
	r.found = api.browserFind({ category: 'plugins', query: 'camera' }).includes(`plugin:${CAMERA}`);
	await vscode.commands.executeCommand('strdltn.browser.focus');
	const nothing = { query: '', chips: [], color: undefined, place: undefined, scope: undefined, group: undefined };
	r.shown = await api.browserShow({ ...nothing, category: 'webclap' });
	// The picture comes over the network; nothing reports it to the test.
	await sleep(4000);
	await t.shot('plugin-catalog');
	r.installed = (await api.pluginInstall(CAMERA)).id;
	r.moved = await t.until(() => rows('Installed').includes(`plugin:${CAMERA}`) && !rows('Available').includes(`plugin:${CAMERA}`), 3000);
	await sleep(500);
	await t.shot('plugin-catalog-installed');
	await api.pluginRemove(CAMERA);
	await api.browserShow({ ...nothing, category: 'all' });
}

async function runBrowser(t: Ctx, song: vscode.Uri, plugin: string, r: Record<string, unknown>): Promise<void> {
	const shots = must(t.shots, 'the folder of the pictures');
	const done = join(shots, 'plugin-done.json');
	rmSync(done, { force: true });
	await t.restore(song, CLICKS);
	await vscode.commands.executeCommand('strdltn.stop');
	const { id } = await t.api.pluginAdd(plugin);
	const address = await t.api.pluginOpen(placeOf(song), id);
	r.browserReady = await t.until(() => t.api.pluginStatus(id)?.ready === true, 10000);
	writeFileSync(join(shots, 'plugin-address.json'), JSON.stringify({ address }));
	// The script says when to play and stop with files of its own names, and ends the wait with the last one.
	const command = async (name: string) => {
		const file = join(shots, `plugin-${name}.command`);
		if (!existsSync(file)) return;
		rmSync(file);
		await vscode.commands.executeCommand(`strdltn.${name}`);
	};
	await t.until(async () => {
		await command('play');
		await command('stop');
		return existsSync(done);
	}, 180000);
	r.browser = existsSync(done) ? JSON.parse(readFileSync(done, 'utf8')) : 'no answer';
	r.browserLine = (await t.textLf(song)).split('\n')[0];
	await t.shot('plugin-browser');
	await t.api.pluginRemove(id);
}

export async function runPlugins(t: Ctx): Promise<void> {
	const song = vscode.Uri.joinPath(t.folder, 'plugins-test.strudel');
	const r: Record<string, unknown> = {};
	t.steps.plugins = r;
	try {
		await runCatalog(t, r);
		await runGain(t, song, r);
		await runEnginePage(t, song, r);
		await t.api.pluginRemove(GAIN);
		if (process.env.STRDLTN_PLUGIN_BROWSER) await runBrowser(t, song, process.env.STRDLTN_PLUGIN_BROWSER, r);
	} finally {
		await vscode.commands.executeCommand('strdltn.stop');
		await t.closeTabs(song);
		await vscode.workspace.fs.delete(song).then(undefined, () => undefined);
	}
	check(t, r);
}

function check(t: Ctx, r: Record<string, unknown>): void {
	const near = (value: unknown, want: number) => typeof value === 'number' && Math.abs(value - want) < 0.5;
	const [plain = 0, inserted = 99] = (r.insertHoleMs as number[] | undefined) ?? [];
	t.expect('PLUGINS', 'the Library offers DAWCamWeb first, and a search finds it', [r.offered, r.found], [`plugin:${CAMERA}`, true]);
	t.expect('PLUGINS', 'it installs from its release and moves to Installed', [r.installed, r.moved], [CAMERA, true]);
	t.expectTrue('PLUGINS', 'a file that is no plugin is refused with the reason', String(r.refused).includes('not a WebAssembly file'));
	t.expect('PLUGINS', 'a plugin installs from an address and from a file', [r.fromAddress, r.fromFile], ['Template', GAIN]);
	t.expect('PLUGINS', 'the plugin runs on the master', r.ready, true);
	t.expect('PLUGINS', 'its line is in the song', r.line, `// @master 1 wclap "Template" id=${GAIN}`);
	t.expectTrue('PLUGINS', 'the sound has no hole when it goes in', inserted <= plain + 3);
	t.expectTrue('PLUGINS', 'the sound is as before with the gain at 0 dB', near(r.insertLevel, 0));
	t.expectTrue('PLUGINS', 'the state in the song turns the gain down 12 dB', near(r.stateLevel, -12));
	t.expect('PLUGINS', 'its window is an editor tab', r.tab, true);
	t.expectTrue('PLUGINS', 'without its line the sound is as before', near(r.removedLevel, 0));
	t.expect('PLUGINS', 'the engine page plays the song and runs the plugin', [r.pagePlays, r.pageReady], [true, true]);
	t.expectTrue('PLUGINS', 'the state turns the gain down 12 dB in the engine page too', near(r.pageAgain, 0) && near(r.pageLevel, -12));
}
