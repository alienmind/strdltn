// Files dropped on an element of a page, as a script to run in it: DevTools has no input for files from outside. Shift is
// held, as VS Code wants it: without it the webview takes no mouse until the mouse moves over the window, and the next click is lost.

/** `page` is the expression of the document; `files` are `{ name, base64 }`. The event goes to element `nth` of `selector`. */
export const dropScript = (page, selector, nth, files) => `(() => {
	const page = ${page}, target = page?.querySelectorAll(${JSON.stringify(selector)})[${nth}], view = page?.defaultView;
	if (!target) return;
	const dataTransfer = new view.DataTransfer();
	for (const { name, base64 } of ${JSON.stringify(files)}) dataTransfer.items.add(new view.File([view.Uint8Array.from(atob(base64), (one) => one.charCodeAt(0))], name, { type: 'audio/wav' }));
	for (const type of ['dragover', 'drop']) target.dispatchEvent(new view.DragEvent(type, { bubbles: true, cancelable: true, shiftKey: true, dataTransfer }));
})()`;
