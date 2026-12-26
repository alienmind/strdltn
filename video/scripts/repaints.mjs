// The picture of a take from the window's own repaints (DevTools' screencast), for a screen that is locked or a window
// that is not in sight. A repaint comes with its time; ffmpeg gets the picture that was on screen at each frame of a
// steady rate, so the video keeps the time of the gestures however unevenly the window paints.
import { spawn } from 'node:child_process';
import { once } from 'node:events';

/**
 * Starts a recording of the page at `url` into `file`. Resolves when the first picture is there: `startedAt` is its time
 * in seconds of the wall clock, `stop` ends the file and says how evenly the window painted.
 */
export async function repaints({ ffmpeg, file, fps, url, w, h }) {
	const ff = spawn(ffmpeg, ['-hide_banner', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', '-r', String(fps), file], { stdio: ['pipe', 'ignore', 'ignore'] });
	const ended = once(ff, 'exit');
	const socket = new WebSocket(url);
	let id = 0;
	const send = (method, params = {}) => socket.send(JSON.stringify({ id: ++id, method, params }));

	/** The picture on screen now, and the frames written so far. */
	let last;
	let written = 0;
	let startedAt = 0;
	const stats = { pictures: 0, longest: 0 };
	let before = 0;
	const fill = (until) => {
		for (const want = Math.round((until - startedAt) * fps); written < want; written++) ff.stdin.write(last);
	};

	const first = new Promise((resolve, reject) => {
		socket.onerror = () => reject(new Error('no DevTools connection for the picture'));
		setTimeout(() => reject(new Error('the window painted no picture in 10 s')), 10000).unref();
		socket.onmessage = (event) => {
			const message = JSON.parse(event.data);
			if (message.method !== 'Page.screencastFrame') return;
			const { data, metadata, sessionId } = message.params;
			send('Page.screencastFrameAck', { sessionId });
			const at = metadata.timestamp;
			if (!last) startedAt = at;
			else fill(at);
			if (before) stats.longest = Math.max(stats.longest, at - before);
			before = at;
			stats.pictures++;
			last = Buffer.from(data, 'base64');
			resolve();
		};
	});
	await once(socket, 'open');
	send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: w, maxHeight: h, everyNthFrame: 1 });
	await first;
	return {
		startedAt,
		stop: async () => {
			fill(Date.now() / 1000);
			send('Page.stopScreencast');
			socket.close();
			ff.stdin.end();
			await ended;
			const seconds = written / fps;
			console.log(`[picture] ${stats.pictures} repaints in ${seconds.toFixed(1)} s (${(stats.pictures / seconds).toFixed(0)} a second), the longest wait ${(stats.longest * 1000).toFixed(0)} ms`);
		},
	};
}
