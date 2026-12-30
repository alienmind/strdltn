// The views of the tool, by their id in package.json, and the pages in them.

export interface Views {
	/** Opens a view, also one that was never open. With `quietly` the user keeps typing where they are. */
	reveal(view: string, options?: { quietly?: boolean }): Promise<void>;
}
