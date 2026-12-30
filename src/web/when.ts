// The `when` clauses of package.json: which buttons, menu entries and keys count now. The part of VS Code's language the
// manifest uses: `!`, `==`, `!=`, `=~ /pattern/`, `&&`, `||` and brackets.
export type Context = (key: string) => unknown;

const TOKENS = /\s*(&&|\|\||==|!=|=~|!|\(|\)|\/(?:\\.|[^/])+\/[a-z]*|'[^']*'|[^\s()!=&|]+)/gy;

class Clause {
	private at = 0;
	private readonly tokens: string[];
	private readonly context: Context;

	constructor(tokens: string[], context: Context) {
		this.tokens = tokens;
		this.context = context;
	}

	either(): boolean {
		let value = this.both();
		while (this.take('||')) value = this.both() || value;
		return value;
	}

	private both(): boolean {
		let value = this.one();
		while (this.take('&&')) value = this.one() && value;
		return value;
	}

	private one(): boolean {
		if (this.take('!')) return !this.one();
		if (this.take('(')) {
			const value = this.either();
			this.take(')');
			return value;
		}
		const key = this.next();
		if (key === 'true' || key === 'false') return key === 'true';
		const value = this.context(key);
		if (this.take('==')) return String(value ?? '') === text(this.next());
		if (this.take('!=')) return String(value ?? '') !== text(this.next());
		if (this.take('=~')) {
			const [, body = '', flags] = /^\/(.*)\/([a-z]*)$/.exec(this.next()) ?? [];
			return new RegExp(body, flags).test(String(value ?? ''));
		}
		return !!value;
	}

	private next(): string {
		return this.tokens[this.at++] ?? '';
	}

	private take(token: string): boolean {
		if (this.tokens[this.at] !== token) return false;
		this.at++;
		return true;
	}
}

const text = (token: string) => token.replace(/^'|'$/g, '');

export function holds(when: string | undefined, context: Context): boolean {
	return !when || new Clause([...when.matchAll(TOKENS)].map((match) => match[1]!), context).either();
}
