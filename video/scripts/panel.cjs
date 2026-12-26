/**
 * The bottom panel at least `height` pixels of the zoomed window high. Run from an extension, the size commands change the
 * editor also when the panel has the focus: a lower editor is a higher panel.
 */
exports.tallPanel = async (ctx, height) => {
	const now = async () => Math.round((await ctx.find({ css: '.part.panel', in: 'workbench' }))?.h ?? 0);
	const heights = [await now()];
	while (heights.at(-1) < height && heights.length < 10) {
		await ctx.cmd('workbench.action.decreaseViewHeight');
		await ctx.sleep(150);
		heights.push(await now());
	}
	ctx.say(`${heights.at(-1) < height ? 'WARNING: ' : ''}panel ${heights.join(', ')} px high of ${height}`);
	await ctx.cmd('workbench.action.focusActiveEditorGroup');
};
