// Whether this page's notes are heard. Off in a song's webview while the song sounds in the engine page
// (`strdltn.experimental.engineHost` = `browser`): its notes then go nowhere. Always on in the engine page. Its own module, so the
// engine page can share the modules that read it without loading the editor.
export const sound = { here: true };
