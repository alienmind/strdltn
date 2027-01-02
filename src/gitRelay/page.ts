// The page of the relay where the user says which repositories the web editor may use. It is on the relay's own address, so a
// song that runs in the editor can open it and can neither read it nor click in it.
import { GRANT_MS, MAX_GRANTS } from './session.ts';

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (text: string): string => text.replace(/[&<>"']/g, (char) => ENTITIES[char]!);

const STYLE = `
:root { color-scheme: dark; }
body { margin: 0 auto; max-width: 560px; padding: 24px 16px 60px; background: #14161a; color: #e6e8ec; font: 16px/1.5 system-ui, sans-serif; }
h1 { font-size: 20px; }
ul { margin: 16px 0; padding: 0; list-style: none; }
label { display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 12px; border: 1px solid #333840; border-radius: 6px; margin-bottom: 6px; overflow-wrap: anywhere; }
input { flex: none; width: 20px; height: 20px; }
button { min-height: 48px; padding: 0 20px; border: 0; border-radius: 6px; background: #3b82f6; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
a { color: #7ab4ff; }
.quiet { color: #a2a8b3; font-size: 14px; }
/* A page that opens under a finger that is about to tap takes no tap at first. */
.late { visibility: hidden; animation: come 0s 1.2s forwards; }
@keyframes come { to { visibility: visible; } }
`;

const HEADERS = {
	'content-type': 'text/html; charset=utf-8',
	'cache-control': 'no-store',
	'x-content-type-options': 'nosniff',
	'x-frame-options': 'DENY',
	'cross-origin-opener-policy': 'same-origin',
	'cross-origin-resource-policy': 'same-origin',
	// Not `no-referrer`: the browser would send the form without saying where it comes from.
	'referrer-policy': 'same-origin',
};

/** `to`: the address the form leads back to, which the browser wants named as well. */
export function html(title: string, body: string, status = 200, to = ''): Response {
	const nonce = crypto.randomUUID();
	const policy = `default-src 'none'; style-src 'nonce-${nonce}'; form-action 'self' ${to}; base-uri 'none'; frame-ancestors 'none'`;
	const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)}</title><style nonce="${nonce}">${STYLE}</style><h1>${escape(title)}</h1>${body}`;
	return new Response(page, { status, headers: { ...HEADERS, 'content-security-policy': policy } });
}

export const notice = (title: string, text: string, status: number): Response => html(title, `<p>${escape(text)}</p>`, status);

export interface Choice {
	login: string;
	back: string;
	repos: readonly string[];
	open: readonly string[];
	/** The repository the editor asked for, which is listed first. */
	wanted: string;
	form: string;
	/** Where GitHub lets the user add repositories to the app. */
	more: string;
}

export function choicePage({ login, back, repos, open, wanted, form, more }: Choice): Response {
	const first = (repo: string) => Number(repo.toLowerCase() === wanted.toLowerCase());
	const sorted = [...repos].sort((a, b) => first(b) - first(a) || a.localeCompare(b));
	// Only what is open already has a tick: a yes is always the user's own.
	const rows = sorted.map((repo) => `<li><label><input type="checkbox" name="repo" value="${escape(repo)}"${open.includes(repo) ? ' checked' : ''}>${escape(repo)}</label>`).join('');
	const list = repos.length ? `<ul>${rows}</ul><button class="late">Allow the chosen ones</button>` : '<p>The app may use none of your repositories yet.</p>';
	return html(
		'Which repositories may the editor use?',
		`<p>Signed in at GitHub as <strong>${escape(login)}</strong>.</p>
<p>For ${GRANT_MS / 3_600_000} hours, the editor at ${escape(new URL(back).host)} can read the chosen repositories and add commits to them. It cannot remove commits or branches. Up to ${MAX_GRANTS}.</p>
<p class="quiet">A song is a program and runs in the editor: it could use what you allow here. Choose only what you work on, and do not play songs of people you do not trust meanwhile.</p>
<form method="post" action="/repos"><input type="hidden" name="form" value="${escape(form)}">${list}</form>
<p><a href="${escape(more)}">Add or remove repositories at GitHub</a></p>
<p><a href="${escape(back)}/#git">Back without a change</a></p>`,
		200,
		back,
	);
}
