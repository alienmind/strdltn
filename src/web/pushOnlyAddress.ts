/** The page is a Push and nothing else: at push.strdltn.com, or with ?push at the end of any address of the editor. */
export const isPushOnly = ({ hostname, search }: Pick<Location, 'hostname' | 'search'>): boolean => hostname.startsWith('push.') || new URLSearchParams(search).has('push');
