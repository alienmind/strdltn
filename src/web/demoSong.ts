/** The song a first visit opens: the first of these that the project has. */
export const DEMO_SONGS = ['demo-on-my-way-to-hell.strudel', 'demo.strudel'];

export const demoSong = (has: (path: string) => boolean): string | undefined => DEMO_SONGS.find(has);
