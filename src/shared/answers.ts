// Questions sent to a webview that come back as a message with the same id. A question without an answer resolves
// undefined after its wait, so a page that went away or never got the question does not hold its caller.
export class Answers<T> {
	private next = 0;
	private readonly waiting = new Map<number, (value: T | undefined) => void>();

	/** `send` posts the question with its id and says whether it could; one that could not resolves undefined at once. */
	ask(send: (id: number) => boolean, ms: number): Promise<T | undefined> {
		const id = ++this.next;
		return new Promise((resolve) => {
			const timer = setTimeout(() => this.answer(id, undefined), ms);
			this.waiting.set(id, (value) => {
				clearTimeout(timer);
				resolve(value);
			});
			if (!send(id)) this.answer(id, undefined);
		});
	}

	/** The answer to question `id`; an answer that comes after the wait, or twice, is dropped. */
	answer(id: number, value: T | undefined): void {
		const waiter = this.waiting.get(id);
		if (!waiter) return;
		this.waiting.delete(id);
		waiter(value);
	}
}
