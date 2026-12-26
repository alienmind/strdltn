// A small photo, put into the page as a data address by the build (scripts/build.mjs).
declare module '*.webp' {
	const address: string;
	export default address;
}
