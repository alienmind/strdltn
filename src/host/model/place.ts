// Where a file or a folder is. A place is only a name: the host's `project` reads and writes what is there.

const normal = (path: string): string => {
	const out: string[] = [];
	for (const part of path.split('/')) {
		if (part === '..') out.pop();
		else if (part && part !== '.') out.push(part);
	}
	// VS Code and Windows write the letter of a drive in either case: one of them, so that one file is one place.
	if (/^[A-Z]:$/.test(out[0] ?? '')) out[0] = out[0]!.toLowerCase();
	// Without one at its start for what is not a file yet, as `untitled:Untitled-1`.
	return `${path.startsWith('/') ? '/' : ''}${out.join('/')}`;
};

/** As VS Code writes an address, which escapes more than the browser does: the keys that songs were kept by stay the same. */
const encoded = (text: string): string => text.split('/').map((part) => encodeURIComponent(part).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join('/');

export class Place {
	/** The start of its address, up to the path: `file://` on this computer, `vscode-remote://ssh-remote+pc` on another one. */
	readonly realm: string;
	/** With `/` between its parts on every system, and one at its start for a file. */
	readonly path: string;

	private constructor(realm: string, path: string) {
		this.realm = realm;
		this.path = path;
	}

	static in(realm: string, path: string): Place {
		return new Place(realm, normal(path));
	}

	/** A path of this computer, as the user writes it: `C:\songs`, `/home/me/songs`. */
	static onDisk(path: string): Place {
		const share = /^[\\/]{2}([^\\/]+)(.*)$/.exec(path);
		if (share) return Place.in(`file://${share[1]}`, share[2]!.replace(/\\/g, '/'));
		return /^[a-z]:/i.test(path) ? Place.in('file://', `/${path.replace(/\\/g, '/')}`) : Place.in('file://', path);
	}

	/** Back from its `key`. */
	static read(key: string): Place {
		const [, realm = 'file://', path = key] = /^([a-z][\w+.-]*:(?:\/\/[^/]*)?)(.*)$/is.exec(key) ?? [];
		return Place.in(decodeURIComponent(realm), decodeURIComponent(path));
	}

	/** By its shape: the tests load a copy of this class of their own. */
	static is(value: unknown): value is Place {
		return typeof value === 'object' && value !== null && 'realm' in value && 'below' in value && 'path' in value;
	}

	/** Below it, or above it with `..`. */
	at(...parts: string[]): Place {
		return Place.in(this.realm, [this.path === '/' ? '' : this.path, ...parts].join('/'));
	}

	/** The last part of the path. */
	get name(): string {
		return this.path.slice(this.path.lastIndexOf('/') + 1);
	}

	get folder(): Place {
		return this.at('..');
	}

	/** One text for one place: to compare, to keep, to send to a page. */
	get key(): string {
		const at = this.realm.indexOf(':') + 1;
		return this.realm.slice(0, at) + encoded(this.realm.slice(at)) + encoded(this.path);
	}

	/** On the disk of the computer the tool runs on, so another program can open its `disk`. */
	get onThisDisk(): boolean {
		return this.realm.startsWith('file:');
	}

	/** The path as this computer writes it. */
	get disk(): string {
		const server = this.realm.slice('file://'.length);
		if (this.onThisDisk && server) return `//${server}${this.path}`.replace(/\//g, '\\');
		return /^\/[a-z]:/i.test(this.path) ? this.path.slice(1).replace(/\//g, '\\') : this.path;
	}

	same(other: Place | undefined): boolean {
		return this.key === other?.key;
	}

	/** The parts of `other` below this place, or undefined when it is not in it. */
	below(other: Place): string[] | undefined {
		const start = this.path === '/' ? '/' : `${this.path}/`;
		return this.realm === other.realm && other.path.startsWith(start) ? other.path.slice(start.length).split('/') : undefined;
	}

	toString(): string {
		return this.key;
	}

	toJSON(): string {
		return this.key;
	}
}
