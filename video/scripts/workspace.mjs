// The workspace of a recording: a fresh copy of the template (the strdltn-template submodule) in tmp/video-ws/<name>,
// so a take never writes to the template and never plays the maintainer's edits in progress. Every file git has comes
// as committed (a solo and a fader at 0 left in example 11 made the FM-1 take of 2026-11-29 silent); a file git does
// not have yet comes as it is on disk. The template itself keeps every edit. The pack and firmware cache (.strdltn) of
// an earlier run is kept.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export function stableCopy(repo, name) {
	const ws = join(repo, 'tmp', 'video-ws', name);
	mkdirSync(ws, { recursive: true });
	for (const entry of readdirSync(ws)) if (entry !== '.strdltn') rmSync(join(ws, entry), { recursive: true, force: true });
	const template = join(repo, 'strdltn-template');
	// The `.git` of a submodule is a file pointing into the parent's .git: copied, it would make the copy a broken repo.
	const gitLink = join(template, '.git');
	cpSync(template, ws, { recursive: true, filter: (src) => src !== gitLink && !(src.endsWith('.strdltn') && existsSync(join(ws, '.strdltn'))) });
	const changed = execFileSync('git', ['diff', '--name-only', 'HEAD'], { cwd: template, encoding: 'utf8' }).split('\n').filter(Boolean);
	for (const file of changed) {
		const inCopy = join(ws, file);
		mkdirSync(dirname(inCopy), { recursive: true });
		writeFileSync(inCopy, execFileSync('git', ['show', `HEAD:${file}`], { cwd: template }));
	}
	if (changed.length) console.log(`[workspace] as committed, not as edited: ${changed.join(', ')}`);
	return ws;
}
