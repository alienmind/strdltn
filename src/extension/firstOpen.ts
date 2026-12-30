// The first time a music folder opens (a `strdltn.code-profile` or a .strudel file in it), the strdltn side bar is put in
// front instead of the Explorer, so a new user lands on the Browser. Once per workspace: after that VS Code keeps the
// side bar the user left. A profile cannot do this: VS Code keeps the active side bar per workspace, not per profile.
import { project, stores, views } from '#host';

const SHOWN_KEY = 'strdltn.sideBarShown';

export async function showSideBarOnFirstOpen(): Promise<void> {
	if (stores.project.get<boolean>(SHOWN_KEY) || !project.folders.length) return;
	const found = await project.find('{strdltn.code-profile,*.strudel,*/*.strudel}', { without: '**/node_modules/**', most: 1 });
	if (!found.length) return;
	await stores.project.set(SHOWN_KEY, true);
	await views.reveal('strdltn.browser', { quietly: true });
}
