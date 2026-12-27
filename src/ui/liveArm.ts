// L (Live) and A (Arm) of a part, beside its M and S: in each Rack of the Devices view and on each strip of the Faders
// view. L is lit while the part has `.midiin` (a MIDI input plays it in place of its own notes, nothing is written); A
// arms the part's recording with no editor open, red while armed and blinking during the count-in. The host writes the
// code and keeps the take; these only draw what it says and send the click. See "Live and Arm" in doc/ARCHITECTURE.md.
import { el } from './dom.ts';
import './liveArm.css';

export type ArmPhase = 'waiting' | 'countIn' | 'recording';

const ARM_TITLES: Record<ArmPhase, string> = {
	waiting: 'Armed: the take starts after a bar of count-in once the song plays. Click to call it off',
	countIn: 'Counting in: the take starts on the next bar. Click to call it off',
	recording: 'Recording: what you play is written into the part at the end of the take. Click to end it now and write it',
};

/**
 * The two buttons, in the look of the view's M and S (`base`: their class). `live`: the part has `.midiin`; `armed`:
 * how far its take is, undefined when it is not armed.
 */
export function liveArmButtons(base: string, live: boolean, armed: ArmPhase | undefined, press: (which: 'live' | 'arm') => void): HTMLElement[] {
	const l = el('button', `${base} part-live${live ? ' on' : ''}`, 'L');
	l.title = live
		? 'Live: a MIDI input plays this part (.midiin), its own notes are kept in a comment. Click to give the part its notes back'
		: 'Live: the MIDI input of REC IN in Music Controls plays this part in place of its notes. Nothing you play is written';
	const a = el('button', `${base} part-arm${armed ? ' on' : ''}${armed === 'waiting' || armed === 'countIn' ? ' counting' : ''}`, 'A');
	a.title = armed ? ARM_TITLES[armed] : 'Arm: record from REC IN into this part (count-in, one take, OVR of Music Controls), heard as you play. Stop ends the take';
	l.addEventListener('click', () => press('live'));
	a.addEventListener('click', () => press('arm'));
	return [l, a];
}
