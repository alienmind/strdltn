// The control surfaces that are connected: found by their ports as they come and go, opened, and kept up to date. A
// device another program holds is tried again, so it works as soon as that program lets it go.
import { SurfaceController, type SurfaceHost } from './controller.ts';
import { type FoundSurface, findSurfaces } from './detect.ts';
import type { SurfaceMidi, SurfacePort } from './midiPort.ts';
import type { RingView } from './ring.ts';

/** How often the lights follow the song. A pad blinks at most 4 times a second, so this looks steady. */
export const REFRESH_MS = 50;
const RETRY_MS = 5000;

interface Connected {
	found: FoundSurface;
	controller: SurfaceController;
	port?: SurfacePort;
}

export interface SurfacesOptions {
	midi: SurfaceMidi;
	host: SurfaceHost;
	log(message: string): void;
	/** A surface came or went. */
	changed?(names: string[]): void;
}

export class Surfaces {
	private readonly open = new Map<string, Connected>();
	private readonly busy = new Set<string>();
	private readonly stopListening: () => void;
	private timer: ReturnType<typeof setInterval> | undefined;
	private retry: ReturnType<typeof setTimeout> | undefined;
	private readonly options: SurfacesOptions;

	constructor(options: SurfacesOptions) {
		this.options = options;
		this.stopListening = options.midi.onNames(() => this.look());
		this.look();
	}

	/** The connected surfaces, in the order they came. */
	get names(): string[] {
		return this.connected.map((c) => c.found.profile.name);
	}

	private get connected(): Connected[] {
		return [...this.open.values()].filter((c) => c.port);
	}

	rings(): RingView[] {
		return this.connected.map((c, color) => ({ ...c.controller.ring, name: c.found.profile.name, color }));
	}

	/** Opens the surfaces that came and drops those that went. */
	private look(): void {
		const found = new Map(findSurfaces(this.options.midi.names()).map((f) => [f.input, f]));
		for (const [input, surface] of this.open) {
			if (found.has(input)) continue;
			this.open.delete(input);
			// The page lets a device go by taking its input away first: then it can still be told.
			surface.port?.close(this.options.midi.names().outputs.includes(surface.found.output) ? surface.controller.farewell() : []);
			this.options.log(`${surface.found.profile.name} is gone`);
			this.changed();
		}
		for (const surface of found.values()) if (!this.open.has(surface.input)) void this.connect(surface);
	}

	private async connect(found: FoundSurface): Promise<void> {
		const { midi, host, log } = this.options;
		const surface: Connected = { found, controller: new SurfaceController(found.profile, (messages) => surface.port?.send(messages), host) };
		this.open.set(found.input, surface);
		try {
			const port = await midi.open(found.input, found.output, (bytes) => surface.controller.receive(bytes), () => surface.controller.farewell());
			// Unplugged or turned off while it opened.
			if (this.open.get(found.input) !== surface) return port.close(surface.controller.farewell());
			surface.port = port;
		} catch (error) {
			return this.failed(surface, (error as Error).message);
		}
		this.busy.delete(found.input);
		surface.controller.start();
		log(`${found.profile.name} connected (${found.input})`);
		this.changed();
	}

	private failed({ found }: Connected, reason: string): void {
		this.open.delete(found.input);
		if (!this.busy.has(found.input)) {
			this.busy.add(found.input);
			this.options.log(`${found.profile.name} does not open: ${reason}`);
			this.options.host.say(`${found.profile.name} is held by another program`);
		}
		clearTimeout(this.retry);
		this.retry = setTimeout(() => this.look(), RETRY_MS);
	}

	private changed(): void {
		const any = this.connected.length > 0;
		if (any && !this.timer) this.timer = setInterval(() => this.refresh(), REFRESH_MS);
		if (!any && this.timer) {
			clearInterval(this.timer);
			this.timer = undefined;
		}
		this.options.changed?.(this.names);
		this.options.host.ringMoved();
	}

	private refresh(): void {
		for (const { controller } of this.connected) controller.refresh();
	}

	/** Gives every surface back to the player and stops looking for more. */
	dispose(): void {
		this.stopListening();
		clearInterval(this.timer);
		clearTimeout(this.retry);
		const surfaces = this.connected;
		this.open.clear();
		for (const { port, controller } of surfaces) port?.close(controller.farewell());
		if (surfaces.length) this.options.host.ringMoved();
	}
}
