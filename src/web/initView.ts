// The view the page starts with: `?initView=push`, `clips`, `arrangement`, `code`, `devices`, `faders`, `browser` or `files` at the end
// of any address of the editor. push.strdltn.com is the same page as `?initView=push`.

export const INIT_VIEWS = ['push', 'session', 'arrangement', 'code', 'devices', 'mixer', 'browser', 'files'] as const;
export type InitView = (typeof INIT_VIEWS)[number];

/** The names a person uses for views that have another one in the code. */
const ALSO: Readonly<Record<string, InitView>> = { clip: 'session', clips: 'session', arrange: 'arrangement', faders: 'mixer' };

export function initView({ hostname, search }: Pick<Location, 'hostname' | 'search'>): InitView | undefined {
	const asked = new URLSearchParams(search);
	const name = asked.get('initView')?.toLowerCase();
	const view = name === undefined ? undefined : (INIT_VIEWS.find((one) => one === name) ?? ALSO[name]);
	return view ?? (asked.has('push') || hostname.startsWith('push.') ? 'push' : undefined);
}
