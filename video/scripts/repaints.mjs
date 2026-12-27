// The picture of a take from the window's own repaints (DevTools' screencast), for a screen that is locked or a window
// that is not in sight. A repaint comes with its time. During the take each one is only saved: x264 could not keep up with
// a 2560 wide window beside the engine (75 s behind after 3 minutes), and the backlog broke its pipe. The video is made
// after the take, at a steady rate that keeps the time of the gestures however unevenly the window painted.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { slowed } from './slow.mjs';

/** The pictures as a list for ffmpeg's concat demuxer, each until the next one came. */
function listOf(times, end) {
	// A picture's own rate, 25 a second when not said, is the grid its time is rounded to.
	const lines = times.map((at, i) => `file ${i}.jpg\noption framerate 1000\nduration ${Math.max(0.001, (times[i + 1] ?? end) - at).toFixed(6)}`);
	// The demuxer uses a duration only when a file follows.
	return `ffconcat version 1.0\n${lines.join('\n')}\nfile ${times.length - 1}.jpg\noption framerate 1000\n`;
}

/**
 * Starts a recording of the page at `url` into `file`, with its pictures in `folder`, which is emptied. Resolves when the
 * first picture is there: `startedAt` is its time in seconds of the wall clock, `stop` makes the file and says how evenly
 * the window painted.
 */
export async function repaints({ ffmpeg, file, folder, fps, url, w, h }) {
	rmSync(folder, { recursive: true, force: true });
	mkdirSync(folder, { recursive: true });
	const socket = new WebSocket(url);
	let id = 0;
	const send = (method, params = {}) => socket.send(JSON.stringify({ id: ++id, method, params }));
	const times = [];
	const saves = new Set();
	let failed;
	const save = (picture) => {
		const saving = writeFile(join(folder, `${times.length}.jpg`), picture).catch((error) => (failed ??= error)).finally(() => saves.delete(saving));
		saves.add(saving);
	};

	const first = new Promise((resolve, reject) => {
		socket.onerror = () => reject(new Error('no DevTools connection for the picture'));
		setTimeout(() => reject(new Error('the window painted no picture in 10 s')), 10000).unref();
		socket.onmessage = (event) => {
			const message = JSON.parse(event.data);
			if (message.method !== 'Page.screencastFrame') return;
			const { data, metadata, sessionId } = message.params;
			send('Page.screencastFrameAck', { sessionId });
			save(Buffer.from(data, 'base64'));
			times.push(slowed(metadata.timestamp));
			resolve();
		};
	});
	await once(socket, 'open');
	send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: w, maxHeight: h, everyNthFrame: 1 });
	await first;
	return {
		startedAt: times[0],
		stop: async () => {
			const end = Date.now() / 1000;
			send('Page.stopScreencast');
			socket.close();
			await Promise.all(saves);
			if (failed) throw new Error(`a picture was not saved: ${failed.message}`);
			const seconds = end - times[0];
			const longest = Math.max(...times.map((at, i) => (times[i + 1] ?? end) - at));
			console.log(`[picture] ${times.length} repaints in ${seconds.toFixed(1)} s (${(times.length / seconds).toFixed(0)} a second), the longest wait ${(longest * 1000).toFixed(0)} ms`);
			const list = join(folder, 'list.txt');
			writeFileSync(list, listOf(times, end));
			const args = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-g', String(fps * 2), '-pix_fmt', 'yuv420p', '-r', String(fps), '-frames:v', String(Math.round(seconds * fps)), file];
			const [code] = await once(spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'inherit'] }), 'exit');
			if (code) throw new Error(`ffmpeg ended with ${code} on ${list}`);
		},
	};
}
