// VS Code's Uri, as far as the extension uses it. The files of the web editor have the scheme `file`.
interface Parts {
	scheme: string;
	authority: string;
	path: string;
	query: string;
	fragment: string;
}

/** As VS Code writes it, and as the `key` of a Place is written. */
const encodePath = (path: string) => path.split('/').map((part) => encodeURIComponent(part).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join('/');

function normal(path: string): string {
	const out: string[] = [];
	for (const part of path.split('/')) {
		if (part === '..') out.pop();
		else if (part && part !== '.') out.push(part);
	}
	return `/${out.join('/')}`;
}

export class Uri {
	readonly scheme: string;
	readonly authority: string;
	readonly path: string;
	readonly query: string;
	readonly fragment: string;

	protected constructor(parts: Parts) {
		this.scheme = parts.scheme;
		this.authority = parts.authority;
		this.path = parts.path;
		this.query = parts.query;
		this.fragment = parts.fragment;
	}

	static file(path: string): Uri {
		return new Uri({ scheme: 'file', authority: '', path: normal(path.replace(/\\/g, '/')), query: '', fragment: '' });
	}

	static parse(text: string): Uri {
		const [, scheme = 'file', authority = '', path = '', query = '', fragment = ''] = /^(?:([^:/?#]+):)?(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/s.exec(text) ?? [];
		return new Uri({ scheme, authority, path: decodeURIComponent(path), query, fragment });
	}

	static from(parts: Partial<Parts> & { scheme: string }): Uri {
		return new Uri({ authority: '', path: '', query: '', fragment: '', ...parts });
	}

	static joinPath(base: Uri, ...parts: string[]): Uri {
		return base.with({ path: normal([base.path, ...parts].join('/')) });
	}

	get fsPath(): string {
		return this.path;
	}

	with(change: Partial<Parts>): Uri {
		const { scheme, authority, path, query, fragment } = this;
		return new Uri({ scheme, authority, path, query, fragment, ...change });
	}

	toString(): string {
		const authority = this.authority || this.scheme === 'file' ? `//${this.authority}` : '';
		return `${this.scheme}:${authority}${encodePath(this.path)}${this.query && `?${this.query}`}${this.fragment && `#${this.fragment}`}`;
	}

	toJSON(): string {
		return this.toString();
	}
}

/** An address the page loads as it is, such as `blob:https://...`. */
export class PageUri extends Uri {
	private readonly address: string;

	constructor(address: string) {
		super({ scheme: address.slice(0, address.indexOf(':')), authority: '', path: address, query: '', fragment: '' });
		this.address = address;
	}

	override toString(): string {
		return this.address;
	}
}
