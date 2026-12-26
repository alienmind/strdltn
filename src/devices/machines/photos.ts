// The small photos of the machines, from Wikimedia Commons, with who took them. Written by scripts/machine-photos.py;
// the pages and licenses are in CREDITS.txt.
import AkaiMPC60 from './AkaiMPC60.webp';
import AlesisHR16 from './AlesisHR16.webp';
import AlesisSR16 from './AlesisSR16.webp';
import CasioSK1 from './CasioSK1.webp';
import CasioVL1 from './CasioVL1.webp';
import DoepferMS404 from './DoepferMS404.webp';
import EmuDrumulator from './EmuDrumulator.webp';
import EmuModular from './EmuModular.webp';
import KorgM1 from './KorgM1.webp';
import KorgMinipops from './KorgMinipops.webp';
import KorgPoly800 from './KorgPoly800.webp';
import Linn9000 from './Linn9000.webp';
import LinnDrum from './LinnDrum.webp';
import LinnLM1 from './LinnLM1.webp';
import LinnLM2 from './LinnLM2.webp';
import MPC1000 from './MPC1000.webp';
import MoogConcertMateMG1 from './MoogConcertMateMG1.webp';
import OberheimDMX from './OberheimDMX.webp';
import RhythmAce from './RhythmAce.webp';
import RolandCompurhythm8000 from './RolandCompurhythm8000.webp';
import RolandJD990 from './RolandJD990.webp';
import RolandMC202 from './RolandMC202.webp';
import RolandMC303 from './RolandMC303.webp';
import RolandMT32 from './RolandMT32.webp';
import RolandR8 from './RolandR8.webp';
import RolandS50 from './RolandS50.webp';
import RolandSystem100 from './RolandSystem100.webp';
import RolandTR505 from './RolandTR505.webp';
import RolandTR606 from './RolandTR606.webp';
import RolandTR707 from './RolandTR707.webp';
import RolandTR727 from './RolandTR727.webp';
import RolandTR808 from './RolandTR808.webp';
import RolandTR909 from './RolandTR909.webp';
import SergeModular from './SergeModular.webp';
import YamahaRY30 from './YamahaRY30.webp';

export const MACHINE_PHOTOS: Readonly<Record<string, { readonly file: string; readonly credit: string }>> = {
	AkaiMPC60: { file: AkaiMPC60, credit: 'Kimi95, CC BY 3.0, Wikimedia Commons' },
	AlesisHR16: { file: AlesisHR16, credit: 'Shawns_Studio.jpg: Angie Schwendemann derivative work: Shoulder-synth (talk), CC BY 2.0, Wikimedia Commons' },
	AlesisSR16: { file: AlesisSR16, credit: 'David McMahon, CC BY-SA 2.0, Wikimedia Commons' },
	CasioSK1: { file: CasioSK1, credit: 'Vlad Spears, CC BY-SA 2.0, Wikimedia Commons' },
	CasioVL1: { file: CasioVL1, credit: 'Dontpanic, CC BY-SA 3.0, Wikimedia Commons' },
	DoepferMS404: { file: DoepferMS404, credit: 'deepsonic, CC BY-SA 2.0, Wikimedia Commons' },
	EmuDrumulator: { file: EmuDrumulator, credit: 'Andreas Gortan, CC BY-SA 4.0, Wikimedia Commons' },
	EmuModular: { file: EmuModular, credit: 'E-mu Modular System @ Cantos.jpg]: Flickr: .guilty derivative work: clusternote (talk), CC BY 2.0, Wikimedia Commons' },
	KorgM1: { file: KorgM1, credit: 'Gustavo.paiva, CC BY-SA 4.0, Wikimedia Commons' },
	KorgMinipops: { file: KorgMinipops, credit: 'Alison Cassidy, CC BY-SA 4.0, Wikimedia Commons' },
	KorgPoly800: { file: KorgPoly800, credit: 'Fataltourist, Public domain, Wikimedia Commons' },
	Linn9000: { file: Linn9000, credit: 'Linn Electronics. Successor: Forat Electronics - Bruce Forat, president, CC BY-SA 3.0, Wikimedia Commons' },
	LinnDrum: { file: LinnDrum, credit: 'Linn Electronics. Successor: Forat Electronics - Bruce Forat, president, CC BY-SA 3.0, Wikimedia Commons' },
	LinnLM1: { file: LinnLM1, credit: 'Ekwatts at English Wikipedia, Public domain, Wikimedia Commons' },
	LinnLM2: { file: LinnLM2, credit: 'Linn Electronics. Successor: Forat Electronics - Bruce Forat, president, CC BY-SA 3.0, Wikimedia Commons' },
	MPC1000: { file: MPC1000, credit: 'paulkhor, CC BY 2.0, Wikimedia Commons' },
	MoogConcertMateMG1: { file: MoogConcertMateMG1, credit: 'Realistic_Concertmate_MG-1_(with_cable).jpg: glacial23 derivative work: Shoulder-synth (talk), CC BY-SA 2.0, Wikimedia Commons' },
	OberheimDMX: { file: OberheimDMX, credit: 'Alison, CC BY-SA 4.0, Wikimedia Commons' },
	RhythmAce: { file: RhythmAce, credit: 'Kazuhisa OTSUBO from Tokyo, Japan, CC BY 2.0, Wikimedia Commons' },
	RolandCompurhythm8000: { file: RolandCompurhythm8000, credit: 'Blair Rideout, CC BY 2.0, Wikimedia Commons' },
	RolandJD990: { file: RolandJD990, credit: 'Matt Perry, CC BY-SA 3.0, Wikimedia Commons' },
	RolandMC202: { file: RolandMC202, credit: 'Leftblank at English Wikipedia, CC BY 3.0, Wikimedia Commons' },
	RolandMC303: { file: RolandMC303, credit: 'Nina Richards (who can be contacted via ZoeB), Public domain, Wikimedia Commons' },
	RolandMT32: { file: RolandMT32, credit: 'en:User:Cloudschatze, Public domain, Wikimedia Commons' },
	RolandR8: { file: RolandR8, credit: 'Candyman777, CC BY-SA 3.0, Wikimedia Commons' },
	RolandS50: { file: RolandS50, credit: 'Gansweith, CC BY-SA 3.0, Wikimedia Commons' },
	RolandSystem100: { file: RolandSystem100, credit: 'Notreshuggie, CC BY 2.0, Wikimedia Commons' },
	RolandTR505: { file: RolandTR505, credit: 'EternityofNight, CC BY-SA 4.0, Wikimedia Commons' },
	RolandTR606: { file: RolandTR606, credit: 'Midas Wouters, CC BY-SA 3.0, Wikimedia Commons' },
	RolandTR707: { file: RolandTR707, credit: 'Speculos, CC BY-SA 3.0, Wikimedia Commons' },
	RolandTR727: { file: RolandTR727, credit: 'byCharly, CC BY 2.0, Wikimedia Commons' },
	RolandTR808: { file: RolandTR808, credit: 'Bryan Pocius from New York, USA, CC BY 2.0, Wikimedia Commons' },
	RolandTR909: { file: RolandTR909, credit: 'Roland_TR-808_&_909.jpg: Brandon Daniel derivative work: Clusternote (talk), CC BY-SA 2.0, Wikimedia Commons' },
	SergeModular: { file: SergeModular, credit: 'mikael altemark, CC BY 2.0, Wikimedia Commons' },
	YamahaRY30: { file: YamahaRY30, credit: 'Matt Perry, CC BY-SA 3.0, Wikimedia Commons' },
};
