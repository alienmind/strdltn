// The tutorial of Strudel's transformation functions (doc/VIDEO.md, "The functions video"): its chapters, and in each the
// parts it plays one after the other. A part is one line of the song, what the voice says over it, the functions it
// stands for (`@Low-pass` is every function of that device) and the cards the picture points at.
// scripts/functions-build.mjs writes the song and the recording's script from it, and fails when a function is missing.

/** `p(name, code, functions, cards, voice)` */
const p = (name, code, functions, cards, voice, options = {}) => ({ name, code, functions: functions.split(' ').filter(Boolean), cards: cards.split('|').filter(Boolean), voice, ...options });

const TUNE = 'note("c4 e4 g4 b4").s("piano")';

export const CHAPTERS = [
	{
		id: '00-start',
		title: 'How to read this',
		parts: [
			p('hello', TUNE, 'note s', 'Notes|s', 'This is a visual tour of Strudel, the language for making music with code. Every function that changes a sound or a pattern, and what it does, drawn by [str]dltn Live[code].'),
			p('line', `${TUNE}.lpf(800).room(.5)`, '', 'Notes|s|lpf|room', 'A part is one line. It starts with notes and a sound. Then functions follow, each after a dot. Below the code, the Rack shows the same line as a row of devices. Left to right, in the order of the sound.'),
			p('cycle', 'note("c4 [e4 g4] <b4 d5> c5*2").s("piano")', '', 'Notes', 'Time runs in cycles. What is between the quotes shares one cycle. Square brackets squeeze notes into one step. Angle brackets take one per cycle. A star repeats.'),
			p('drums', 's("bd hh sd hh").bank("RolandTR909")', 'bank', 'Drum Rack|Sequence', 'Drums work the same way. Each name is a sample. The Rack shows them as a step sequencer, and bank picks the drum machine.'),
		],
	},
	{
		id: '01-time',
		title: 'Moving notes in time',
		parts: [
			p('fast', `${TUNE}.fast(2)`, 'fast slow hurry cpm', 'fast', 'Now the functions that move notes in time. Fast plays the pattern twice in a cycle. Slow stretches it over more. Hurry does it to the samples too.'),
			p('rev', `${TUNE}.rev()`, 'rev revv', 'rev', 'Rev plays it backwards. The picture shows the notes before, on top, and after, below. Each cable goes from where a note was, to where it plays now.'),
			p('palin', `${TUNE}.palindrome()`, 'palindrome', 'palindrome', 'Palindrome turns around every other cycle.'),
			p('iter', `${TUNE}.iter(4)`, 'iter iterBack shuffle scramble', 'iter', 'Iter starts one step later each cycle. IterBack goes the other way. Shuffle and scramble cut the cycle in pieces, and mix them.'),
			p('late', `stack(${TUNE}, s("hh*4")).late(1/8)`, 'early late', 'late', 'Early and late shift everything by a part of a cycle.'),
			p('press', `${TUNE}.press()`, 'press pressBy brak', 'press', 'Press moves each note to the second half of its step, for an off beat. Brak breaks up every other cycle.'),
			p('zoom', 'note("c4 e4 g4 b4 c5 b4 g4 e4").s("piano").zoom(.25, .75)', 'zoom compress focus fastGap linger ribbon', 'zoom', 'Zoom plays only a part of the cycle, stretched to fill it. Compress does the opposite, and leaves a gap. Linger repeats the start. Ribbon loops a piece of a long pattern.'),
			p('inside', `${TUNE}.inside(2, rev)`, 'inside outside within apply', 'inside', 'Inside runs a function on half cycles. Outside runs it over several. And within, only in a part of the cycle.'),
			p('rep', 'note("<c4 e4 g4 b4>").s("piano").repeatCycles(2)', 'repeatCycles', 'repeatCycles', 'RepeatCycles plays each cycle twice before the next one.'),
			p('steps', 's("bd sd cp hh").take("1 2 3 4").pace(8)', 'take drop shrink grow expand contract extend replicate pace zip tour', 'take|pace', 'Some functions count in steps. Take keeps the first steps, drop leaves them out, shrink and grow do that a step at a time. Expand and contract change how long a step is. And pace sets how many steps fit in a cycle.'),
		],
	},
	{
		id: '02-rhythm',
		title: 'Rhythm',
		parts: [
			p('euclid', 's("bd").euclid(3, 8)', 'euclid euclidRot euclidLegato euclidLegatoRot', 'euclid', 'Rhythm. Euclid spreads three hits over eight steps, as evenly as it can. The device draws the cycle as a clock. Many rhythms of the world are a euclid. A third number turns the clock.'),
			p('eish', 's("hh").euclidish(7, 12, .5)', 'euclidish', 'euclidish', 'Euclidish pulls the hits toward an even spacing. Somewhere in between, it grooves.'),
			p('beat', 's("cp").beat("0,7,10", 16)', 'beat morph', 'beat', 'Beat puts a hit on the steps you name, out of sixteen. Morph moves from one rhythm to another.'),
			p('struct', `note("<c4 e4>").s("piano").struct("t ~ t [t t]")`, 'struct', 'struct', 'Struct gives notes a rhythm. Every t is a hit.'),
			p('mask', 's("hh*8").mask("<1 [1 0]>")', 'mask', 'mask', 'Mask lets a rhythm through where it says one, and silences it where it says zero.'),
			p('swing', 's("hh*8").swingBy(1/3, 4)', 'swing swingBy', 'swingBy', 'SwingBy delays every second step. More, and it shuffles.'),
			p('segm', 'note(sine.range(48, 72).segment(8)).s("piano")', 'segment', 'segment', 'Segment takes a smooth signal, and reads it as eight notes.'),
		],
	},
	{
		id: '03-copies',
		title: 'Copies and echoes',
		parts: [
			p('ply', 's("bd sd").ply(2)', 'ply plyWith plyForEach', 'ply', 'Functions that make copies. Ply repeats each hit in its own space. PlyWith changes every repeat a bit more.'),
			p('off', 'note("c4 e4 g4").s("piano").off(1/8, x => x.add(note(12)))', 'off', 'off', 'Off plays a copy later, and changes it. Here, an eighth later, and an octave up.'),
			p('super', 'note("c3 e3").s("sawtooth").lpf(900).superimpose(x => x.add(note(7)))', 'superimpose layer', 'superimpose', 'Superimpose lays a changed copy over the part. The outline is what was there. The filled notes are new. Layer plays only the copies.'),
			p('echo', 's("cp").echo(4, 1/8, .6)', 'echo echoWith stut', 'echo', 'Echo repeats a sound, softer each time. Not an audio effect: these are real notes. Turn the count, and you see them.', { turn: ['echo#0', 60] }),
			p('jux', 's("hh hh*2 cp hh").jux(rev)', 'jux juxBy', 'jux', 'Jux plays the part on the left, and the changed part on the right. One word, and you have stereo.'),
		],
	},
	{
		id: '04-cycles',
		title: 'Now and then',
		parts: [
			p('every', `${TUNE}.every(4, rev)`, 'every firstOf lastOf', 'every', 'Music needs change. Every four cycles, this one plays backwards. FirstOf and lastOf say which of the four.'),
			p('when', `${TUNE}.when("<0 0 1>", x => x.fast(2))`, 'when whenKey always never filterWhen', 'when', 'When takes a pattern of zeros and ones. Eight cycles are drawn. The lit ones are changed.'),
			p('chunk', 's("bd hh sd hh").chunk(4, x => x.ply(2))', 'chunk chunkBack fastChunk chunkInto chunkBackInto', 'chunk', 'Chunk changes one quarter at a time, and moves on every cycle.'),
			p('somec', `${TUNE}.someCycles(rev)`, 'someCycles someCyclesBy', 'someCycles', 'SomeCycles rolls a dice for each cycle.'),
			p('reset', 's("bd hh sd cp").restart("<1 1 [1 1]>")', 'reset restart', 'restart', 'Reset and restart start the pattern again, whenever another pattern says so.'),
		],
	},
	{
		id: '05-chance',
		title: 'Chance',
		parts: [
			p('degr', 's("hh*16").degradeBy(.4)', 'degradeBy degrade undegrade undegradeBy', 'degradeBy', 'Chance. DegradeBy throws away notes at random. Point four is forty percent.'),
			p('some', 's("hh*8").sometimesBy(.3, x => x.speed(2))', 'sometimesBy sometimes often rarely almostNever almostAlways', 'sometimesBy', 'SometimesBy changes notes at random. The yellow ones are higher here. Often, rarely, almostNever and almostAlways are the same, with a fixed chance.'),
			p('seed', 's("hh*8").degrade().seed(3)', 'seed withSeed', 'degrade|seed', 'The dice repeat. Seed gives you another set of throws.'),
		],
	},
	{
		id: '06-numbers',
		title: 'Numbers and harmony',
		parts: [
			p('scale', 'n("0 2 4 6 7").scale("C:minor").s("piano")', 'scale', 'scale', 'Notes can be numbers. Scale turns them into the notes of a scale, and the keyboard shows which.'),
			p('add', 'n("0 2 4 6").add("<0 1 2 3>").scale("C:minor").s("piano")', 'add sub mul div round floor ceil ratio invert log withValue', 'add', 'So you can calculate with them. Add moves the melody up a step each cycle. The grey line is before, the colored one after. Sub, mul, div, round, floor and ceil do what they say.'),
			p('range', 'note(sine.segment(8).range(48, 67).round()).s("piano")', 'range rangex range2 toBipolar fromBipolar', 'range', 'Range stretches a signal that goes from zero to one, to the numbers you need. Rangex does it for frequencies.'),
			p('trans', 'note("c4 eb4 g4").transpose("<0 5 7>").s("piano")', 'transpose scaleTranspose', 'transpose', 'Transpose moves by semitones. ScaleTranspose, by steps of the scale.'),
			p('chord', 'chord("<Am7 Dm7 G7 C^7>").voicing().s("piano")', 'chord voicing voicings rootNotes', 'chord|voicing', 'Chord takes chord names, and voicing picks notes that lie well under the hand. RootNotes gives the bass.'),
			p('arp', 'note("<[c4,e4,g4,b4] [a3,c4,e4,g4]>").arp("0 1 2 3 2 1").s("piano")', 'arp arpWith', 'arp', 'Arp plays a chord one note at a time, in the order you write.'),
		],
	},
	{
		id: '07-picks',
		title: 'Picking patterns',
		parts: [
			p('pick', '"<0 1 0 2>".pick([note("c4 e4"), note("g4*4"), note("b4 d5 f5")]).s("piano")', 'pick pickmod pickF pickmodF pickOut pickmodOut choose choose2 squeeze tag', 'pick', 'Pick chooses from a list. This is how a song gets its sections. The top row shows which one plays.'),
			p('pickr', '"<a@2 b>".pickRestart({ a: note("<c4 e4 g4>*2"), b: note("b4*4") }).s("piano")', 'pickRestart pickmodRestart pickReset pickmodReset inhabit inhabitmod', 'pickRestart', 'PickRestart starts the picked pattern from its beginning. Inhabit squeezes it into the step.'),
			p('filt', 's("bd hh sd hh").filter(hap => hap.value.s !== "hh")', 'filter filterHaps filterValues hush', 'filter', 'Filter keeps the notes that pass your test. Here, everything but the hats. Hush silences the part.'),
			p('fade', 'xfade(s("bd*2"), "<0 .25 .5 .75 1>", s("hh*8"))', 'xfade stepcat polymeter as color ref onTriggerTime binary', '', 'Xfade blends from one pattern to another. And as writes several controls from one string.'),
		],
	},
	{
		id: '08-synths',
		title: 'Building a sound',
		parts: [
			p('env', 'note("c3 e3 g3 b3").s("sawtooth").lpf(1500).attack(.05).decay(.1).sustain(.4).release(.2)', '@Amp_Envelope', 'Amp Envelope', 'Now the sound itself. The envelope is how a note comes and goes. Attack is the rise. Decay, the fall to the sustain level. Release, the end. You can drag the corners, and the code follows. Gain and velocity set how loud it is.', { turn: ['attack', 60] }),
			p('uni', 'note("c2 g2").s("supersaw").unison(7).detune(.3).spread(.8).lpf(2000)', '@Unison', 'Unison', 'Unison plays several copies of the wave. Detune pulls them apart in pitch, and spread, in the stereo field.'),
			p('pw', 'note("c2 eb2").s("pulse").pw(.3).pwrate(1).pwsweep(.3)', '@Pulse_Width', 'Pulse Width', 'A pulse wave is up for a part of its cycle. That part is the pulse width. Move it slowly, and the sound breathes.', { turn: ['pw', -50] }),
			p('vib', 'note("c4 g4").s("triangle").vib(5).vibmod(.5)', '@Vibrato', 'Vibrato', 'Vibrato bends the pitch up and down. Vib is how fast. Vibmod, how far.'),
			p('penv', 'note("c2*4").s("sine").penv(24).pdecay(.08).decay(.2).sustain(0)', '@Pitch_Envelope psustain', 'Pitch Envelope', 'A pitch envelope starts high and falls. Fast, it is a kick drum. Slow, a laser.'),
			p('part', 'note("c3 e3").s("user").partials([1, 0, .5, 0, .3, 0, .2])', '@Harmonics', 'Harmonics', 'Partials builds a wave from its harmonics. Every bar is one. Drag them, like an organ. Phases shifts them.'),
			p('noise', 'note("c3 e3").s("sawtooth").noise(.3).lpf(3000)', '@Noise @Crackle', 'Noise', 'Noise mixes noise into the synth. Density sets how many clicks the crackle sound has.'),
			p('fm', 'note("c3 e3 g3").s("sine").fmi(3).fmh(2).fmdecay(.2).fmsustain(.2)', '@FM', 'FM', 'FM: one wave bends another. The index, how much. The ratio, which overtones. Whole numbers sound like a bell or an electric piano. Others, like metal.', { turn: ['fmi', 60] }),
			p('ops', 'note("c2 c2 eb2 g2").s("sine").fmi(2).fmh(1.5).fmi2(4).fmh2(3).fmi31(1).fmh3(7)', '', 'FM Operators', 'And you have eight of them. The picture shows how they are wired. A number after the name says which one.'),
			p('wt', 'note("c2 eb2").s("wt_digital").wt(.2).wtenv(.6).wtattack(.3).wtrate(.5).wtdepth(.3)', '@Wavetable', 'Wavetable', 'A wavetable is many waves in a stack. Wt is the position. An envelope or an LFO moves through it.', { turn: ['wt', 60] }),
			p('warp', 'note("c2 eb2").s("wt_digital").wt(.4).warp(.5).warpmode("fold")', '@Warp', 'Warp', 'Warp bends how the wave is read. There are twenty two ways: fold, mirror, sync, quantize, and more. Pick one from the menu.'),
			p('bytes', `s("bytebeat").byteBeatExpression('t*(t>>11&t>>8&123&t>>3)').gain(.4)`, '@Byte_Beat', 'Byte Beat', 'Byte beat makes sound from a formula. The picture is its bytes, one dot each.'),
			p('zap', 'note("c4 e4").s("z_sine").slide(-.6).pitchJump(300).pitchJumpTime(.1)', '', 'ZzFX', 'And ZzFX makes game sounds. Slides, jumps, and zaps.'),
		],
	},
	{
		id: '09-samples',
		title: 'Playing samples',
		parts: [
			p('samp', 's("sos-vocals:1").begin(.1).end(.6).speed(1)', '@Sampler', 'Sampler', 'Samples. Begin and end say which part you hear. Drag the handles on the wave. Speed plays it faster, or backwards with a minus. Loop repeats it. Clip cuts it to its step. And cut stops the one before.'),
			p('stre', 's("sos-vocals:1").stretch(1.5).end(.6)', '@Stretch', 'Stretch', 'Stretch changes the pitch, and keeps the length.'),
			p('chop', 's("breaks165").loopAt(2).chop(16)', 'chop striate loopAt loopAtCps', 'loopAt|chop', 'LoopAt fits a break to two cycles. Chop cuts it into sixteen pieces. The line is where the sample is read, over time. Striate mixes the pieces of all steps.'),
			p('slice', 's("breaks165").slice(8, "0 1 <2 4> 3 [6 6] 5 0 7")', 'slice splice fit bite', 'slice', 'Slice cuts it into eight, and you play the pieces in any order. Look at the jumps. Splice also changes the speed, so they fit. Bite does it to notes.'),
			p('scrub', 's("breaks165").fit().scrub("{0 .25 .5 .1 .75}%8")', 'scrub', 'scrub', 'Scrub moves through the sample, like a hand on a tape.'),
		],
	},
	{
		id: '10-filters',
		title: 'Filters',
		parts: [
			p('lpf', 'note("c2 c2 eb2 g2").s("sawtooth").lpf(600).lpq(8)', 'lpf lpq', 'lpf', 'Filters. A low pass filter takes away what is above its frequency. The curve shows what is left. Q makes a peak at the edge. Take the dot, and move it.', { turn: ['lpf', 40] }),
			p('hpf', 's("bd hh sd hh").hpf(900).bpf(2500).bpq(2)', 'hpf hpq bpf bpq', 'lpf|hpf|bpf', 'The high pass takes away the low end. The band pass keeps only the middle. All three share one curve.'),
			p('fenv', 'note("c2 c2 eb2 g2").s("sawtooth").lpf(300).lpq(6).lpenv(4).lpdecay(.15).lpsustain(0)', 'lpattack lpdecay lpsustain lprelease lpenv @High-pass @Band-pass', 'lpf', 'Give the filter an envelope, and every note opens it and lets it close. That is the sound of acid. High pass and band pass have the same.'),
			p('flfo', 'note("c2*8").s("sawtooth").lpf(700).lpq(6).lprate(2).lpdepth(.7).ftype("ladder").drive(.4)', '@Low-pass @Slope', 'lpf', 'Or an LFO, that moves it all the time. Ftype picks the kind of filter. Ladder is the classic one, and it has drive.'),
			p('djf', 's("bd hh sd hh").djf("<.3 .5 .7>")', 'djf', 'djf', 'The DJ filter is one knob. Left, the lows stay. Right, the highs.'),
			p('vowel', 'note("c3 eb3 g3 c4").s("supersaw").vowel("<a e i o>")', '@Vowel', 'Vowel', 'And vowel shapes the sound like a mouth.'),
		],
	},
	{
		id: '11-dirt',
		title: 'Drive and dynamics',
		parts: [
			p('dist', 'note("c2 c2 eb2 g2").s("sawtooth").lpf(900).distort(2).distortvol(.5)', '@Distort', 'Distort', 'Distortion. The curve is the sound going in, and coming out. The flatter it gets, the dirtier. Choose the type in the menu.', { turn: ['dist', 60] }),
			p('fold', 'note("c2 c2 eb2 g2").s("sine").fold(3, .5)', 'soft hard cubic diode asym fold sinefold chebyshev', 'fold', 'Every type is a function too. Soft, hard, cubic, diode, asym. And fold, which bends the wave back when it is too loud.'),
			p('shape', 's("bd hh sd hh").shape(.6)', '@Shape', 'Shape', 'Shape is the simple one. One number.'),
			p('crush', 's("bd hh sd hh").crush(4).coarse(3)', 'crush coarse', 'crush|coarse', 'Crush uses fewer bits. Coarse, fewer samples. Together, an old game console.'),
			p('comp', 's("bd*4, hh*8, ~ sd ~ sd").compressor("-20:8:10:.002:.05")', '@Compressor', 'Compressor', 'A compressor turns down what is louder than the threshold. The curve bends there.'),
			p('trans2', 's("bd sd").transient("<.8 -.8>")', '@Transient', 'Transient', 'Transient makes the hit harder, or softer.'),
			p('post', 's("bd hh sd hh").postgain(.7)', 'postgain', 'postgain', 'Postgain is the volume after all the effects.'),
			p('trem', 'note("c3,e3,g3").s("sawtooth").lpf(1200).tremolosync(4).tremolodepth(.8).tremoloshape("square")', '@Tremolo', 'Tremolo', 'Tremolo moves the volume. Four times per cycle, as a square, it is a gate.'),
			p('phas', 'note("c3,e3,g3").s("sawtooth").phaser(1).phaserdepth(.8)', '@Phaser', 'Phaser', 'The phaser sweeps a notch up and down the spectrum.'),
		],
	},
	{
		id: '12-space',
		title: 'Space and routing',
		parts: [
			p('pan', 's("hh*8").pan(sine.slow(2))', 'pan', 'pan', 'Pan places a sound between left and right.'),
			p('delay', 's("cp ~ ~ ~").delay(.6).delaytime(3/16).delayfeedback(.5)', '@Delay', 'Delay', 'Delay repeats the sound. The bars are the repeats. Time is how far apart, feedback, how many.', { turn: ['delayfeedback', 40] }),
			p('room', 'note("c4 ~ g4 ~").s("piano").room(.7).size(6).roomlp(4000)', '@Reverb', 'Reverb', 'Reverb puts it in a room. Size is how long the room rings. Roomlp makes it darker. And ir loads the sound of a real room.'),
			p('orbit', 's("cp*2").room(.5).orbit(2)', 'orbit', 'orbit', 'Parts on the same orbit share one delay and one reverb. Give a part its own number, and it gets its own room.'),
			p('duck', 's("bd*4").duckorbit(1).duckdepth(.8).duckattack(.2)', '@Duck', 'Duck', 'Duck turns another orbit down, whenever this part hits. That is the pump of dance music.', { with: 'pad' }),
			p('bus', 's("bd*4").bus(1).dry(.4)', '@Bus @Dry @Outputs', 'Bus|Dry', 'Bus sends the sound to other parts. Dry sets how much still goes straight out. Channels picks the outputs of your audio interface.'),
		],
	},
	{
		id: '13-motion',
		title: 'Making it move',
		parts: [
			p('sig', 'note("c2*8").s("sawtooth").lpf(sine.range(200, 2500).slow(2)).lpq(5)', 'sine cosine saw isaw tri itri square sine2 cosine2 saw2 isaw2 tri2 itri2 square2 perlin berlin rand rand2 randL irand brand brandBy run binaryN binaryL binaryNL time per perx cyclesPer mousex mousey keyDown', 'lpf', 'Almost any number can move. Write a signal in its place. Sine, saw, triangle, square, or random and perlin. The knob shows the range, and a dot that follows it. Even the mouse is a signal.'),
			p('slid', 'note("c2*8").s("sawtooth").lpf(slider(800, 100, 4000)).lpq(5)', 'slider', 'lpf', 'Or write a slider. It is in the code, on the device, and on your MIDI controller.', { turn: ['lpf', 60] }),
			p('lfo', 'note("c2*4").s("sawtooth").lpf(700).lfo({ c: "lpf", rate: 4, depth: .8 })', 'lfo', 'LFO', 'LFO is a modulator. You tell it which control to move. The device says which, next to its name.'),
			p('envm', 'note("c2*4").s("sawtooth").lpf(400).env({ c: "lpf", a: .01, d: .2, depth: 3 })', 'env', 'Envelope', 'Env moves any control with an envelope, once for each note.'),
			p('bmod', 'note("c3").s("sawtooth").lpf(600).bmod({ b: 1, c: "lpf", depth: 2 })', 'bmod', 'Bus Mod', 'And bmod moves it with the sound of another part. Here, the kick opens the filter.', { with: 'bus' }),
			p('fx', 'note("c2 eb2").s("sawtooth").FX(coarse(4), lpf(800), distort(1), delay(.4))', 'FX K worklet', 'FX', 'Strudel has a fixed order for its effects. With FX, you write your own. The boxes show it. K builds a modular synth, and worklet runs your own code.'),
			p('dirt', 's("bd*4").squiz(2).leslie(1)', 'squiz leslie accelerate amp channel chorus delayspeed lock lrate lsize octaves', 'squiz|leslie', 'A few functions only work with SuperDirt, outside the browser. The card tells you so. No more wondering why you hear nothing.'),
		],
	},
	{
		id: '14-song',
		title: 'All together',
		parts: [
			p('song', 'note("<c2 c2 ab1 bb1>").struct("t t ~ t ~ t t ~").s("sawtooth").lpf(sine.range(300, 1800).slow(8)).lpq(6).off(1/8, x => x.add(note(12)).gain(.3)).distort(1).distortvol(.5).room(.2)', '', '', 'That was all of them. More than three hundred functions, and each one has its picture. Now put a few in one line. A bass, with a rhythm, a moving filter, an echo an octave up, some drive, and a room.', { with: 'groove' }),
			p('groove', 's("bd*4, ~ cp ~ cp, hh*8").bank("RolandTR909").sometimesBy(.2, x => x.ply(2))', '', '', 'The plus button in the Rack lists every function by what it does. Add one, look at what it changes, and turn its knobs. It writes the code for you. And the code plays anywhere Strudel does.', { with: 'song' }),
			p('bye', 's("bd*4, ~ cp ~ cp, hh*8").bank("RolandTR909")', '', '', '[str]dltn Live[code] is free and open source. Have fun.', { with: 'song' }),
		],
	},
];

/** Parts that only play along with another. */
export const HELPERS = {
	pad: 'note("c3,eb3,g3").s("sawtooth").lpf(1200).gain(.5)',
};

/** How the voice says a word that is written as code; one in camelCase is said in its parts. */
export const SAY = { ZzFX: 'Z-Z-F-X', Wt: 'W-T', ir: 'I-R', Roomlp: 'Room-L-P', Ftype: 'F-type', Xfade: 'X-fade', Vibmod: 'Vib-mod', bmod: 'B-mod', Rangex: 'Range-X', Euclidish: 'Euclid-ish', Postgain: 'Post-gain', FX: 'F-X', RepeatCycles: 'Repeat-cycles' };
