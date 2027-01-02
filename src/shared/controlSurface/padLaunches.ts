// The clips under the pads and the scenes beside them, launched in the mode of the settings: Trigger, Gate, Toggle or Repeat.
import { pressCell } from '../sessionGrid.ts';
import { isTaking, recordsInto } from './audioPads.ts';
import type { SurfaceHost } from './controller.ts';
import { columnNow, type SurfaceSession } from './sessionPads.ts';

interface Place {
	column: number;
	row: number;
}

const keyOf = ({ column, row }: Place) => `${column}/${row}`;

export class PadLaunches {
	/** The clips under a finger that Gate stops or Repeat launches again, by pad. */
	private readonly down = new Map<string, Place>();
	private readonly host: SurfaceHost;
	private readonly selects: boolean;

	/** `selects`: the surface has a part in front. */
	constructor(host: SurfaceHost, selects: boolean) {
		this.host = host;
		this.selects = selects;
	}

	private get mode() {
		return this.host.launch?.mode ?? 'toggle';
	}

	press(session: SurfaceSession, pad: Place, place: Place): void {
		const { column, row } = place;
		const section = session.rows[row]?.section;
		if (this.host.recordPart && section !== undefined && (isTaking(session, column, row) || recordsInto(session, column, row))) return this.host.recordPart(column, section);
		const press = pressCell(session.cells[column]?.[row], row, session.playing ? columnNow(session, column) : undefined, this.mode);
		if (press === 'code') return this.host.say(`${session.parts[column]?.name ?? 'this part'} is made by code: its clips cannot be launched`);
		// As in Live, an empty slot stops its part.
		if (press === 'empty' || press === 'stop') return this.stop(session, place);
		this.host.launchPart(column, press, row);
		if (this.mode === 'gate' || this.mode === 'repeat') this.down.set(keyOf(pad), place);
		if (this.selects && this.host.launch?.selectOnLaunch) this.host.selectPart?.(column);
	}

	release(pad: Place): void {
		const place = this.down.get(keyOf(pad));
		this.down.delete(keyOf(pad));
		if (place && this.mode === 'gate') this.host.launchPart(place.column, 'stop', place.row);
	}

	/** A clip that is held in mode Repeat waits for the next step of the quantization as soon as it has started. */
	repeat(session: SurfaceSession): void {
		if (this.mode !== 'repeat' || !session.playing) return;
		for (const { column, row } of this.down.values()) {
			const now = columnNow(session, column);
			const press = pressCell(session.cells[column]?.[row], row, now, this.mode);
			if (now.playing === row && now.queued === undefined && typeof press === 'object') this.host.launchPart(column, press, row);
		}
	}

	stop(session: SurfaceSession, { column, row }: Place): void {
		if (session.playing && session.parts[column]) this.host.launchPart(column, 'stop', row);
	}

	/** In every mode a scene plays from its start: the button of the surface is not one that stops. */
	scene(session: SurfaceSession, row: number): void {
		const section = session.rows[row]?.section;
		if (section !== undefined) this.host.launchScene(section);
	}
}
