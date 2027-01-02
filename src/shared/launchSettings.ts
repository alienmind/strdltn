// What a launch does besides playing the clip, as the Launch section of Live's settings has it. The settings are read by
// src/extension/launchSettings.ts; a Push shows them under Setup.

/**
 * `trigger`: a press plays the clip from its start, also while it plays. `gate`: it plays while the pad is down. `toggle`: a
 * press on the one that plays stops it. `repeat`: as `trigger`, again on every step of the quantization while the pad is down.
 */
export const LAUNCH_MODES = ['trigger', 'gate', 'toggle', 'repeat'] as const;
export type LaunchMode = (typeof LAUNCH_MODES)[number];

/** What New and Duplicate of a Push are for: the clip in front, or a new scene with all that plays. */
export const WORKFLOWS = ['clip', 'scene'] as const;

export interface LaunchSettings {
	workflow: (typeof WORKFLOWS)[number];
	mode: LaunchMode;
	/** The part of a clip launched on a surface is the one in front. */
	selectOnLaunch: boolean;
	selectNextScene: boolean;
	recordOnSceneLaunch: boolean;
	startWithTapTempo: boolean;
}

export const LAUNCH_DEFAULTS: LaunchSettings = { workflow: 'clip', mode: 'toggle', selectOnLaunch: true, selectNextScene: true, recordOnSceneLaunch: false, startWithTapTempo: true };

/** The settings from what `get` finds; what is none of its values is the default. */
export function readLaunchSettings(get: (name: keyof LaunchSettings) => unknown): LaunchSettings {
	const mode = get('mode');
	const flag = (name: Exclude<keyof LaunchSettings, 'mode' | 'workflow'>) => {
		const value = get(name);
		return typeof value === 'boolean' ? value : LAUNCH_DEFAULTS[name];
	};
	const workflow = get('workflow');
	return {
		workflow: WORKFLOWS.find((one) => one === workflow) ?? LAUNCH_DEFAULTS.workflow,
		mode: LAUNCH_MODES.find((one) => one === mode) ?? LAUNCH_DEFAULTS.mode,
		selectOnLaunch: flag('selectOnLaunch'),
		selectNextScene: flag('selectNextScene'),
		recordOnSceneLaunch: flag('recordOnSceneLaunch'),
		startWithTapTempo: flag('startWithTapTempo'),
	};
}
