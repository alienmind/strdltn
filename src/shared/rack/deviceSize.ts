// How wide a device is: one of three sizes, the smallest that holds what it shows, so the Rack reads as a set and no
// device squeezes its picture or stands half empty. One that needs more than the largest is as wide as it needs.
//
// To change the behavior, add a case to deviceSize.test.ts first.

export const DEVICE_WIDTHS = { s: 150, m: 264, l: 372 } as const;
export type DeviceSize = keyof typeof DEVICE_WIDTHS;

/** The size of a device whose content needs `width` pixels; undefined when no size holds it. */
export function deviceSize(width: number): DeviceSize | undefined {
	return (Object.keys(DEVICE_WIDTHS) as DeviceSize[]).find((size) => width <= DEVICE_WIDTHS[size]);
}
