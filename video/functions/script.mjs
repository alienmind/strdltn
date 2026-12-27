// The tutorial of Strudel's transformation functions (doc/VIDEO.md, "The functions video"): its chapters, and in each the
// parts it plays one after the other. A part is one line of the song, what the voice says over it, the functions it
// stands for (`@Low-pass` is every function of that device) and the cards the picture points at.
// scripts/functions-build.mjs writes the song and the recording's script from it, and fails when a function is missing.

/**
 * `p(name, code, functions, cards, voice)`, and what it does while the voice speaks: `change`, on some words, pieces of
 * its line for others, so a number is heard and seen as it is named; `turn`, a knob dragged by so many pixels on some
 * words; `editor`, the part's piano roll or step sequencer opened on some words and closed on others, or at the part's
 * end; `listen`, the seconds of music alone after it. `(pause 2)` in the voice is that many seconds of music.
 */
const p = (name, code, functions, cards, voice, options = {}) => ({ name, code, functions: functions.split(' ').filter(Boolean), cards: cards.split('|').filter(Boolean), voice, ...options });

const TUNE = 'note("e5 c5 d5 a4").s("piano")';

export const CHAPTERS = [
	{
		id: '00-start',
		title: 'How to read this',
		parts: [
			p('hello', TUNE, 'note s', 'Notes|s', 'This is [str]dltn Live[code], an editor that shows you what your music code does. In this guide we use it to understand Strudel, a language for making music with code. We go through every function that changes a pattern or a sound: what it does, what its numbers mean, and why it sounds that way.'),
			p('line', `${TUNE}.lpf(800).room(.5)`, '', 'Notes|s|lpf|room', 'A part is one line. It starts with notes and a sound. Then come functions, each after a dot. Each one takes what came before, changes it, and hands it on. In the brackets are its parameters, the numbers you play with. Below the code, the Rack shows the same line as a row of devices, left to right, as the sound goes. (pause 1.5) Change a number in the code, and the knob follows. (pause 1.5) Turn the knob, and the code follows.', { change: [['Change a number in', ['.lpf(800)', '.lpf(3000)']]], turn: ['lpf', -60, 'Turn the knob, and'] }),
			p('cycle', 'note("a4 c5 g4 e5").s("piano")', '', 'Notes', 'Time in Strudel is counted in cycles. A cycle is one turn of a loop, here two seconds. Here are the notes in the piano roll. Time goes from left to right, and pitch goes up. Each block is a note, as long as it sounds. What is between the quotes shares the cycle equally: four notes, a quarter each. (pause 2) Square brackets squeeze two notes into one step. (pause 2) Angle brackets take one per cycle, so the next one has another note. (pause 3) And a star repeats a note inside its step.', { listen: 4, change: [['Square brackets squeeze two', ['a4 c5 g4', 'a4 [c5 e5] g4']], ['Angle brackets take one', [' g4 ', ' <g4 d5> ']], ['And a star repeats', [' e5"', ' e5*2"']]], editor: ['Here are the notes'] }),
			p('drums', 's("bd hh sd hh").bank("RolandTR909")', 'bank', 'Drum Rack|Sequence', 'Drums work the same way. Each name is a short recording, a sample: bd is the bass drum, sd the snare, hh the hi-hat. In the step sequencer, each sound has a row, and a lit step is a hit. Time goes from left to right again. (pause 2) The Drum Rack has a pad for each sound of the machine. Bank picks which machine. This is a Roland TR nine-oh-nine. (pause 2) And this is an eight-oh-eight.', { change: [['And this is an', ['RolandTR909', 'RolandTR808']]], listen: 2.8, editor: ['In the step sequencer,', 'The Drum Rack has'] }),
		],
	},
	{
		id: '01-time',
		title: 'Moving notes in time',
		parts: [
			p('fast', `${TUNE}.fast(2)`, 'fast slow hurry cpm', 'Notes|fast', 'Functions for time. Fast speeds the pattern up. Its number is a factor: two means twice in each cycle. The notes keep their pitch, they only come sooner. (pause 2) At four, it turns into a ripple. (pause 2) Below one, it slows down. (pause 2) Slow is the same, the other way round. (pause 2) Hurry also speeds up the samples, and those do go up in pitch.', { change: [['At four, it turns', ['.fast(2)', '.fast(4)']], ['Below one, it slows', ['.fast(4)', '.fast(.5)']], ['Slow is the same,', ['.fast(.5)', '.slow(2)']], ['Hurry also speeds up', ['.slow(2)', '.hurry(2)']]] }),
			p('rev', `${TUNE}.rev()`, 'rev revv', 'Notes|rev', 'Rev plays the cycle backwards. Each cable in the picture goes from where a note was, to where it plays now. Each note still sounds forwards.'),
			p('palin', `${TUNE}.palindrome()`, 'palindrome', 'Notes|palindrome', 'Palindrome does that every other cycle: there, and back again.', { listen: 4 }),
			p('iter', `${TUNE}.iter(4)`, 'iter iterBack shuffle scramble', 'Notes|iter', 'Iter cuts the cycle in parts, here four, and starts one part later each time. After four cycles you are home. (pause 5) IterBack goes the other way. (pause 4) Shuffle plays the parts in random order, each one once. (pause 3) Scramble picks them at random too, but it may repeat.', { change: [['IterBack goes the other', ['.iter(4)', '.iterBack(4)']], ['Shuffle plays the parts', ['.iterBack(4)', '.shuffle(4)']], ['Scramble picks them at', ['.shuffle(4)', '.scramble(4)']]], listen: 3.2 }),
			p('late', `${TUNE}.late(1/8)`, 'early late', 'Notes|late', 'Late shifts everything by a part of a cycle. An eighth of a cycle is half a beat here. (pause 2) Early shifts it the other way, so it comes sooner. (pause 2) Against the other parts, a tiny shift is what people call feel: a bit late leans back, a bit early pushes.', { change: [['Early shifts it the', ['.late(1/8)', '.early(1/8)']], ['a bit late leans', ['.early(1/8)', '.late(1/32)']], ['a bit early pushes', ['.late(1/32)', '.early(1/32)']]] }),
			p('press', `${TUNE}.press()`, 'press pressBy brak', 'Notes|press', 'Press plays each note in the second half of its step. That is the off beat. (pause 2) PressBy lets you say how far. Here, a quarter of the step. (pause 2) Brak squeezes every other cycle and moves it, for a broken beat.', { change: [['PressBy lets you say', ['.press()', '.pressBy(.25)']], ['Brak squeezes every other', ['.pressBy(.25)', '.brak()']]], listen: 4 }),
			p('zoom', 'note("a4 c5 e5 g5 e5 d5 c5 b4").s("piano").zoom(.25, .75)', 'zoom compress focus fastGap linger ribbon', 'Notes|zoom', 'Zoom plays only a part of the cycle, stretched to fill it. The two numbers are where it begins and ends: a quarter, and three quarters. (pause 2) Compress does the opposite. It squeezes the cycle into that part, and leaves silence around it. (pause 2) Linger repeats the first bit until the cycle is over. Here, the first quarter. (pause 2) Ribbon takes a loop out of a long pattern. You say where it starts, and how long it is.', { change: [['Compress does the opposite', ['.zoom(.25, .75)', '.compress(.25, .75)']], ['Linger repeats the first', ['.compress(.25, .75)', '.linger(.25)']], ['Ribbon takes a loop', ['.linger(.25)', '.ribbon(0, .5)']]], listen: 2.8 }),
			p('inside', `${TUNE}.inside(2, rev)`, 'inside outside within apply', 'Notes|inside', 'Inside runs a function on a shorter cycle. Here, rev works on each half by itself. (pause 2) Outside does the same over several cycles. (pause 2) Within changes only one part of the cycle, between two times you give. Here, the first half plays an octave higher.', { change: [['Outside does the same', ['.inside(2, rev)', '.outside(2, rev)']], ['Within changes only one', ['.outside(2, rev)', '.within(0, .5, x => x.add(note(12)))']]], listen: 2.8 }),
			p('rep', 'note("<[a4 c5 e5 c5] [f4 a4 c5 a4]>").s("piano").repeatCycles(2)', 'repeatCycles', 'Notes|repeatCycles', 'RepeatCycles plays each cycle again before the next one. Here, twice. The melody takes twice as long, but the speed stays.', { listen: 3.2 }),
			p('steps', 's("bd hh sd oh").bank("LinnDrum").take(2).pace(8)', 'take drop shrink grow expand contract extend replicate pace zip tour', 'Sequence|take|pace', 'Some functions count in steps, not in cycles. Take keeps the first ones, here two. (pause 2) Drop leaves them out. (pause 2) Shrink plays it again and again, one step less each time. (pause 2) Grow does it with one step more each time. (pause 2) Pace says how many steps go into a cycle, so they keep an even speed, whatever their number.', { change: [['Drop leaves them out', ['.take(2)', '.drop(2)']], ['Shrink plays it again', ['.drop(2)', '.shrink(1)']], ['Grow does it with', ['.shrink(1)', '.grow(1)']], ['Pace says how many', ['.pace(8)', '.pace(12)']]] }),
		],
	},
	{
		id: '02-rhythm',
		title: 'Rhythm',
		parts: [
			p('euclid', 's("bd").bank("RolandTR808").euclid(3, 8)', 'euclid euclidRot euclidLegato euclidLegatoRot', 'Drum Rack|Sequence|euclid', 'Rhythm. Euclid takes two numbers: how many hits, and over how many steps. Then it spreads them as evenly as it can. Three over eight is the tresillo, the heart of a lot of Latin music. (pause 2) Five over eight, and it gets busier. (pause 2) EuclidRot takes a third number, that turns the clock, so the rhythm starts in another place. (pause 1.5) You can also write it in short, in brackets after the name. In the step sequencer you see which steps it hits.', { change: [['Five over eight, and', ['.euclid(3, 8)', '.euclid(5, 8)']], ['EuclidRot takes a third', ['.euclid(5, 8)', '.euclidRot(5, 8, 2)']], ['You can also write', ['"bd"', '"bd(5,8,2)"'], ['.euclidRot(5, 8, 2)', '']]], editor: ['In the step sequencer'], listen: 3 }),
			p('eish', 's("rim").bank("RolandTR808").euclidish(7, 12, .5)', 'euclidish', 'Drum Rack|Sequence|euclidish', 'Euclidish slides between two ways to place the hits. Its third number is how far. At zero, they sit on the steps, like euclid. (pause 2) At one, they are all equally far apart, and off the steps. (pause 2) Somewhere in between, it grooves.', { change: [['At zero, they sit', ['12, .5)', '12, 0)']], ['At one, they are', ['12, 0)', '12, 1)']], ['Somewhere in between, it', ['12, 1)', '12, .5)']]] }),
			p('beat', 's("cp").bank("RolandTR909").beat("0,7,10", 16)', 'beat morph', 'Drum Rack|Sequence|beat', 'Beat puts a hit on the steps you name, out of sixteen. Steps are counted from zero. (pause 2) Morph moves from one rhythm to another, by a number from zero to one. Here, it is halfway.', { change: [['Morph moves from one', ['.beat("0,7,10", 16)', '.struct(morph([1,0,0,1,0,0,1,0], [1,0,1,0,1,0,1,0], .5))'], 'struct']] }),
			p('struct', 'note("<[a3,c4,e4,g4] [f3,a3,c4,e4]>").s("piano").struct("t ~ t [t t]")', 'struct', 'Notes|struct', 'Struct gives notes a rhythm. A t is a hit, and a tilde is silence. The pitch comes from the left, the timing from the struct.'),
			p('mask', 's("hh*8").bank("RolandTR909").mask("<1 [1 0]>")', 'mask', 'Sequence|mask', 'Mask is a gate. Where it says one, the pattern comes through. Where it says zero, there is silence.'),
			p('swing', 's("hh*8").bank("LinnDrum").swingBy(1/3, 4)', 'swing swingBy', 'Sequence|swingBy', 'SwingBy delays every second hit. The first number says how much. The second, into how many slices the cycle is cut. A third is the classic swing of jazz. (pause 2) At zero, it is straight again. (pause 2) And swing is the short way to write that third.', { change: [['At zero, it is', ['swingBy(1/3, 4)', 'swingBy(0, 4)']], ['And swing is the', ['swingBy(0, 4)', 'swing(4)']]] }),
			p('segm', 'sine.range(0, 9).segment(8).round().n().scale("A4:minor:pentatonic").s("piano")', 'segment', 'segment', 'Segment takes something smooth, and reads it a number of times per cycle. Here, a sine wave becomes eight notes. (pause 2) With sixteen, the curve gets finer.', { change: [['With sixteen, the curve', ['segment(8)', 'segment(16)']]], listen: 2.8 }),
		],
	},
	{
		id: '03-copies',
		title: 'Copies and echoes',
		parts: [
			p('ply', 's("bd sd").bank("LinnDrum").ply(2)', 'ply plyWith plyForEach', 'Drum Rack|Sequence|ply', 'Functions that make copies. Ply repeats each hit inside its own step. Two makes every hit a double. (pause 1.5) Eight makes a roll. The closer the hits, the more they melt into one sound. (pause 1.5) PlyWith changes every repeat a little more. Here, each one is higher.', { change: [['Eight makes a roll', ['.ply(2)', '.ply(8)']], ['PlyWith changes every repeat', ['.ply(8)', '.speed(1).plyWith(4, x => x.mul(speed(1.2)))'], 'plyWith']] }),
			p('off', 'note("e4 c4 d4 a3").s("piano").off(1/8, x => x.add(note(12)))', 'off', 'Notes|off', 'Off takes a time, and a function. It plays a copy that much later, and the function changes the copy. Here, an eighth of a cycle later, and twelve semitones up. That is one octave: double the frequency. The melody answers itself.', { listen: 2.8 }),
			p('super', 'note("a2 a2 c3 g2").s("sawtooth").lpf(900).superimpose(x => x.add(note(7)))', 'superimpose layer', 'Notes|superimpose', 'Superimpose lays a changed copy on top, at the same time. Seven semitones up is a fifth, the sound of a power chord. (pause 2) Layer does the same, but drops the original.', { change: [['Layer does the same', ['.superimpose(', '.layer(']]] }),
			p('echo', 's("cp").bank("RolandTR909").echo(4, 1/8, .6)', 'echo echoWith stut', 'Sequence|echo', 'Echo repeats a sound, softer each time. The first number is how many. The second, the time between them. The third, how much of the volume is left each time: point six is sixty percent. This is not an audio effect, these are real notes. Turn the count, and you see them.', { turn: ['echo#0', 60, 'Turn the count, and'] }),
			p('jux', 's("hh hh*2 rim hh").bank("RolandTR808").jux(rev)', 'jux juxBy', 'Sequence|jux', 'Jux plays the part on the left, and the changed part on the right. Two ears that hear something different: that is what makes a sound wide. (pause 2.5) JuxBy takes a number first, for how wide. One is all the way, and this is a half.', { listen: 2.8, change: [['JuxBy takes a number', ['.jux(rev)', '.juxBy(.5, rev)']]] }),
		],
	},
	{
		id: '04-cycles',
		title: 'Now and then',
		parts: [
			p('every', `${TUNE}.every(4, rev)`, 'every firstOf lastOf', 'Notes|every', 'Every takes a number of cycles, and what to do then. Every four cycles, this one plays backwards. (pause 4) FirstOf is another name for it: it changes the first of the four. (pause 4) LastOf changes the last one.', { listen: 8, change: [['FirstOf is another name', ['.every(4, rev)', '.firstOf(4, rev)']], ['LastOf changes the last', ['.firstOf(4, rev)', '.lastOf(4, rev)']]] }),
			p('when', `${TUNE}.when("<0 0 1>", x => x.fast(2))`, 'when whenKey always never filterWhen', 'Notes|when', 'When takes a pattern of zeros and ones. Where it is one, the change happens. Here, in every third cycle.', { listen: 4 }),
			p('chunk', 's("bd hh sd hh").bank("LinnDrum").chunk(4, x => x.ply(2))', 'chunk chunkBack fastChunk chunkInto chunkBackInto', 'Sequence|chunk', 'Chunk cuts the cycle in parts, and changes one of them at a time. The next cycle, the next part. With four, the doubled hit walks through the beat.', { listen: 4.8 }),
			p('somec', `${TUNE}.someCycles(rev)`, 'someCycles someCyclesBy', 'Notes|someCycles', 'SomeCycles throws a coin for each cycle. (pause 4) SomeCyclesBy takes the chance, from zero to one. Here, eight in ten.', { listen: 4, change: [['SomeCyclesBy takes the chance', ['.someCycles(rev)', '.someCyclesBy(.8, rev)']]] }),
			p('reset', 's("<[bd hh sd hh] [bd cp sd [cp cp]]>").bank("LinnDrum").restart("<1 1 [1 1]>")', 'reset restart', 'Sequence|restart', 'Restart begins the pattern again, whenever another pattern has a hit. It goes back to the very first cycle. (pause 3) Reset goes back to the start of the cycle that is playing.', { listen: 3.2, change: [['Reset goes back to', ['.restart(', '.reset(']]] }),
		],
	},
	{
		id: '05-chance',
		title: 'Chance',
		parts: [
			p('degr', 's("hh*16").bank("RolandTR909").degradeBy(.4)', 'degradeBy degrade undegrade undegradeBy', 'Sequence|degradeBy', 'Chance. DegradeBy throws notes away at random. The number is the chance, from zero to one. At point four, four in ten are gone. (pause 2) At point eight, only a few survive.', { change: [['At point eight, only', ['degradeBy(.4)', 'degradeBy(.8)']]] }),
			p('some', 's("hh*8").bank("RolandTR808").sometimesBy(.3, x => x.speed(2))', 'sometimesBy sometimes often rarely almostNever almostAlways', 'Sequence|sometimesBy', 'SometimesBy changes notes instead of dropping them. First comes the chance, then what to do. Here, three in ten hats play at double speed, so an octave higher. (pause 2) There are names for a fixed chance. Sometimes is half of the time. (pause 2) Often is three times in four. (pause 2) Rarely, one in four. (pause 2) AlmostAlways, nine in ten. (pause 2) And almostNever, one in ten.', { change: [['Sometimes is half of', ['.sometimesBy(.3, ', '.sometimes(']], ['Often is three times', ['.sometimes(', '.often(']], ['Rarely, one in four', ['.often(', '.rarely(']], ['AlmostAlways, nine in ten', ['.rarely(', '.almostAlways(']], ['And almostNever, one in', ['.almostAlways(', '.almostNever(']]] }),
			p('seed', 's("rim*8").bank("RolandTR808").degrade().seed(3)', 'seed withSeed', 'Sequence|degrade|seed', 'The dice are not really random. The same song throws the same numbers every time, so it sounds the same tomorrow. Seed gives you another set of throws. (pause 1.5) Try a few, and keep the one you like.', { change: [['Try a few, and', ['seed(3)', 'seed(7)']]] }),
		],
	},
	{
		id: '06-numbers',
		title: 'Numbers and harmony',
		parts: [
			p('scale', 'n("0 2 4 7 6 4 2 1").scale("C:minor").s("piano")', 'scale', 'Notes|scale', 'Notes can be numbers. Scale gives them a meaning: the root, and the kind of scale. Zero is the root, one the next note up. So any number you write is in key. In the piano roll, the rows are the notes of the scale. (pause 2) The same numbers in C major. (pause 2)', { editor: ['In the piano roll,'], change: [['The same numbers in', ['C:minor', 'C:major']]] }),
			p('add', '"0 4 2 4".add("<0 1 2 3>").n().scale("C:minor").s("piano")', 'add sub mul div round floor ceil ratio invert log withValue', 'Notes|add', 'And with numbers, you can calculate. Add moves the melody up: by nothing, then one step of the scale, then two, then three. The grey line is before, the colored one after. (pause 3) Sub moves it down. (pause 3) Mul multiplies: times two, the jumps are twice as wide. (pause 2) Div divides. (pause 2) That can leave fractions. Round takes the nearest whole number, floor the one below, and ceil the one above.', { listen: 2.8, change: [['Sub moves it down', ['.add("<0 1 2 3>")', '.sub("<0 1 2 3>")']], ['Mul multiplies: times two', ['.sub("<0 1 2 3>")', '.mul(2)']], ['Div divides', ['.mul(2)', '.div(2)']], ['Round takes the nearest', ['.div(2)', '.div(3).round()']], ['floor the one below', ['.round()', '.floor()']], ['ceil the one above', ['.floor()', '.ceil()']]] }),
			p('range', 'sine.segment(8).range(0, 9).round().n().scale("A4:minor:pentatonic").s("piano")', 'range rangex range2 toBipolar fromBipolar', 'range', 'A signal like a sine goes from zero to one. Range stretches it to the numbers you need, from a low one to a high one. Here, they are the steps of a scale, from zero to nine. (pause 2) Rangex does it for frequencies, because our ears hear pitch as times two, not as plus some.', { change: [['Rangex does it for', ['.range(0, 9)', '.rangex(1, 9)']]] }),
			p('trans', 'note("a3 c4 e4 c4").transpose("<0 5 7>").s("piano")', 'transpose scaleTranspose', 'Notes|transpose', 'Transpose moves notes by semitones, the smallest step on a piano. Twelve make an octave. Five and seven are the fourth and the fifth, the closest relatives of a note. (pause 3) ScaleTranspose moves by steps of the scale, so nothing falls out of key.', { listen: 5.6, change: [['ScaleTranspose moves by steps', ['note("a3 c4 e4 c4").transpose("<0 5 7>")', 'n("0 2 4 2").scale("A3:minor").scaleTranspose("<0 3 4>")'], 'Notes|scaleTranspose']] }),
			p('chord', 'chord("<Am7 Dm7 G7 C^7>").voicing().s("gm_epiano1")', 'chord voicing voicings rootNotes', 'chord|voicing', 'Chord takes the names of chords. A chord is a few notes whose frequencies fit together. Voicing decides which octave each note goes in, so the hand moves as little as possible from one chord to the next. (pause 4) RootNotes gives the bass.', { listen: 5.6, change: [['RootNotes gives the bass', ['chord("<Am7 Dm7 G7 C^7>").voicing()', '"<Am7 Dm7 G7 C^7>".rootNotes(2).note()']]] }),
			p('arp', 'note("<[a3,c4,e4,g4] [f3,a3,c4,e4]>").arp("0 1 2 3 2 1").s("piano")', 'arp arpWith', 'Notes|arp', 'Arp plays a chord one note at a time. The numbers say which note, counted from zero, and in what order.', { listen: 3.2 }),
		],
	},
	{
		id: '07-picks',
		title: 'Picking patterns',
		parts: [
			p('pick', '"<0 1 0 2>".pick([note("a4 c5 e5 c5"), note("e5*4"), note("g5 e5 d5 b4")]).s("piano")', 'pick pickmod pickF pickmodF pickOut pickmodOut choose choose2 squeeze tag', 'pick', 'Pick chooses from a list of patterns. The numbers say which one, counted from zero. This is how a song gets its sections: verse, chorus, verse. The top row shows which one plays.', { listen: 4.8 }),
			p('pickr', '"<a@2 b>".pickRestart({ a: note("<a4 c5 e5 g5>*4"), b: note("e5 d5 c5 b4") }).s("piano")', 'pickRestart pickmodRestart pickReset pickmodReset inhabit inhabitmod', 'pickRestart', 'PickRestart starts the picked pattern from its beginning every time. Names work as well as numbers. And the at sign makes a step longer: a gets two cycles, b one. (pause 4) Inhabit squeezes the whole pattern into the step.', { listen: 4.8, change: [['Inhabit squeezes the whole', ['.pickRestart(', '.inhabit(']]] }),
			p('filt', 's("bd hh sd hh").bank("LinnDrum").filter(hap => hap.value.s !== "hh")', 'filter filterHaps filterValues hush', 'Drum Rack|Sequence|filter', 'Filter keeps the events that pass your test. Everything in Strudel is an event: a time, and a handful of values. Here, we keep the ones whose sound is not the hat. (pause 2) Hush silences the part.', { change: [['Hush silences the part', ['!== "hh")', '!== "hh").hush()']]] }),
			p('fade', 'xfade(s("bd*4"), "<0 .25 .5 .75 1>", s("hh*8"))', 'xfade stepcat polymeter as color ref onTriggerTime binary', '', 'Xfade blends from one pattern to another. At zero you hear the first, at one the second, and halfway, both. (pause 5) And as writes several controls from one string. Here, each note, and how long it lasts.', { listen: 3.2, change: [['And as writes several', ['xfade(s("bd*4"), "<0 .25 .5 .75 1>", s("hh*8"))', '"a4:.2 c5:1 e5:.2 g5:1".as("note:clip").s("piano")'], 'as']] }),
		],
	},
	{
		id: '08-synths',
		title: 'Building a sound',
		parts: [
			p('wave', 'note("a2 e3 a3 g3").s("sine")', '', 's', 'Now, the sound itself. Sound is air that moves back and forth. How often per second is its pitch. The shape of that movement is its color. A sine is the simplest: one single frequency. (pause 2) A triangle adds a few more above it, softly. (pause 2) A square has every second one, and sounds hollow. (pause 2) And a sawtooth has them all: bright, and a good start for almost anything. The bars under the wave are those frequencies, the harmonics.', { change: [['A triangle adds a', ['"sine"', '"triangle"']], ['A square has every', ['"triangle"', '"square"']], ['And a sawtooth has', ['"square"', '"sawtooth"']]] }),
			p('env', 'note("a2 e3 c4 g3").s("sawtooth").lpf(1500).attack(.05).decay(.1).sustain(.4).release(.2)', '@Amp_Envelope', 'Amp Envelope', 'A note is not just on or off. It has a shape in time, and your ear knows an instrument by it. That is the envelope. Attack is how many seconds it takes to rise. Decay, to fall to the sustain level, where it stays while the note is held. Release is how long it rings after. (pause 1.5) A long attack, and it sounds like a bow on a string. (pause 3) No sustain, and it is plucked. (pause 2.5) Gain and velocity set how loud it all is.', { change: [['A long attack, and', ['.attack(.05)', '.attack(.3)']], ['No sustain, and it', ['.attack(.3)', '.attack(.01)'], ['.sustain(.4)', '.sustain(0)']]] }),
			p('uni', 'note("a1 a1 c2 g1").s("supersaw").unison(7).detune(.3).spread(.8).lpf(2000)', '@Unison', 'Unison', 'Unison plays several copies of the wave at once. Detune pulls them a tiny bit apart in pitch. They drift in and out of step, and that beating is what sounds big. Spread places them from left to right. (pause 2) One voice alone is thin. (pause 2.5) Seven are a wall.', { change: [['One voice alone is', ['unison(7)', 'unison(1)']], ['Seven are a wall', ['unison(1)', 'unison(7)']]] }),
			p('pw', 'note("a1 a1 e2 g2").s("pulse").pw(.3).pwrate(1).pwsweep(.3)', '@Pulse_Width', 'Pulse Width', 'A pulse wave is up for one part of its turn, and down for the rest. That part is the pulse width. At a half, it is a square. The narrower it gets, the thinner and more nasal it sounds, because the harmonics change. Pwrate and pwsweep move it slowly.', { turn: ['pw', -50, 'The narrower it gets'] }),
			p('vib', 'note("<[a4 e5] [c5 a4] [g4 e5] [d5 b4]>").s("triangle").vib(5).vibmod(.5)', '@Vibrato', 'Vibrato', 'Vibrato bends the pitch up and down, as a singer does. Vib is how often per second, vibmod how far, in semitones. Five times a second, by half a semitone, is natural. (pause 2.5) By twelve, it is a siren.', { change: [['By twelve, it is', ['vibmod(.5)', 'vibmod(12)']]] }),
			p('penv', 'note("c2*4").s("sine").penv(24).pdecay(.08).decay(.2).sustain(0)', '@Pitch_Envelope psustain', 'Pitch Envelope', 'A pitch envelope starts the note somewhere else, and lets it fall to its place. Penv is how far, in semitones. Pdecay, how many seconds it takes. This sine falls two octaves in a blink, and that is all a kick drum is. (pause 2) Make it slower, and it is a laser.', { change: [['Make it slower, and', ['.pdecay(.08)', '.pdecay(.4)'], ['.decay(.2)', '.decay(.45)']]] }),
			p('part', 'note("a2 e3 c3 g3").s("user").partials([1, 0, .5, 0, .3, 0, .2])', '@Harmonics', 'Harmonics', 'Every tone is a stack of sines: one at its pitch, and others at two, three, four times that frequency. Partials says how loud each one is. These are the first, the third, the fifth and the seventh, so it sounds hollow, like a clarinet. (pause 2) Drag the bars, like on an organ. Phases shifts them in time, which you see, but hardly hear.'),
			p('noise', 'note("a2 e3 c3 g3").s("sawtooth").noise(.3).lpf(3000)', '@Noise @Crackle', 'Noise', 'Noise is every frequency at once, so it has no pitch. A little of it adds breath. The number is how much. (pause 2) There is a crackle sound too, like dust on a record, and density sets how many clicks.', { change: [['There is a crackle', ['note("a2 e3 c3 g3").s("sawtooth").noise(.3).lpf(3000)', 's("crackle*4").density(.2)']]], listen: 2.8 }),
			p('fm', 'note("a3 c4 e4 g4").s("sine").fmi(3).fmh(2).fmdecay(.2).fmsustain(.2)', '@FM', 'FM', 'FM: one wave bends the pitch of another, so fast that you do not hear a vibrato, but new harmonics. The index says how much, so how bright it gets. The ratio says where they fall. Whole numbers fit the note, like an electric piano. (pause 2.5) One point four does not fit, and rings like a bell. (pause 2.5) And fmdecay lets the brightness fade, as in anything you strike.', { change: [['One point four does', ['fmh(2)', 'fmh(1.4)']]] }),
			p('ops', 'note("a1 a1 c2 g2").s("sine").fmi(2).fmh(1.5).fmi2(4).fmh2(3).fmi31(1).fmh3(7)', '', 'FM Operators', 'And you have eight of these waves, called operators. They can bend each other, in chains. The picture shows how they are wired. A number after the name says which one.'),
			p('wt', 'note("a1 a1 c2 g1").s("wt_digital").wt(.2).wtenv(.6).wtattack(.3).wtrate(.5).wtdepth(.3)', '@Wavetable', 'Wavetable', 'A wavetable is a stack of many waves. Wt is the position in the stack, from zero to one. Standing still, it is just one more wave. The life comes from moving through it: with an envelope on each note, or with an LFO, all the time.', { turn: ['wt', -30, 'Wt is the position'] }),
			p('warp', 'note("a1 a1 c2 g1").s("wt_digital").wt(.2).warp(.5).warpmode("fold")', '@Warp', 'Warp', 'Warp bends the way the wave is read: some of it goes by faster, some slower. The number is how strong. Warpmode is the way: fold, mirror, sync, quantize, and more. Twenty two in all.', { change: [['The number is how', ['.warp(.5)', '.warp(.9)']]] }),
			p('bytes', `s("bytebeat").byteBeatExpression('t*(t>>11&t>>8&123&t>>3)').gain(.4)`, '@Byte_Beat', 'Byte Beat', 'Byte beat makes sound from a formula. The t counts up, thousands of times a second, and the result is the wave. The picture is its bytes, one dot each.'),
			p('zap', 'note("a4 e5 c5 g5").s("z_sine").slide(-.6).pitchJump(300).pitchJumpTime(.1)', '', 'ZzFX', 'And ZzFX makes the sounds of old games. Slide bends the pitch, pitchJump makes it leap, and pitchJumpTime says when.'),
		],
	},
	{
		id: '09-samples',
		title: 'Playing samples',
		parts: [
			p('samp', 's("sos-vocals:1").begin(0).end(.2).speed(1)', '@Sampler', 'Sampler', 'Samples are recordings. Begin and end say which part you hear, from zero to one. Speed is how fast the tape runs. (pause 3) At double speed, it is an octave higher, and half as long. (pause 3) With a minus, it plays backwards. Begin and end then count from the back, so they move too. (pause 3) Loop repeats it. (pause 3) Clip cuts it to its step. (pause 3) And cut stops the one before, like an open hi-hat that closes.', { change: [['At double speed, it', ['speed(1)', 'speed(2)']], ['With a minus, it', ['speed(2)', 'speed(-1)'], ['begin(0)', 'begin(.8)'], ['end(.2)', 'end(1)']], ['Loop repeats it', ['.begin(.8).end(1).speed(-1)', '.begin(0).end(.2).speed(1).loop(1)']], ['Clip cuts it to', ['.begin(0).end(.2).speed(1).loop(1)', '.begin(0).end(.2).speed(1).clip(.15)']], ['And cut stops the', ['.clip(.15)', '.cut(1)']]] }),
			p('stre', 's("sos-vocals:1").stretch(1.5).end(.25)', '@Stretch', 'Stretch', 'Speed changes pitch and length together. Stretch pulls them apart: it changes the pitch, and keeps the length.', { listen: 3.2 }),
			p('chop', 's("breaks165").loopAt(2).chop(16)', 'chop striate loopAt loopAtCps', 'loopAt|chop', 'LoopAt fits a recording to a number of cycles, here two, so a break plays in time. Chop cuts it into pieces, sixteen here, so each one is a note of its own. The line is where the sample is read, over time. (pause 3) Striate also cuts, but the steps take turns.', { listen: 2.8, change: [['Striate also cuts, but', ['.chop(16)', '.striate(16)']]] }),
			p('slice', 's("breaks165").slice(8, "0 1 <2 4> 3 [6 6] 5 0 7")', 'slice splice fit bite', 'slice', 'Slice cuts it into eight, and a pattern of numbers plays the pieces, in any order. This is how jungle and drum and bass were made. (pause 3) Splice also changes the speed of each piece, so it fills its step. (pause 3) Bite does the same to notes.', { listen: 3.2, change: [['Splice also changes the', ['.slice(', '.splice(']], ['Bite does the same', ['s("breaks165").splice(8, "0 1 <2 4> 3 [6 6] 5 0 7")', 'note("a4 c5 e5 g5 e5 d5 c5 b4").s("piano").bite(4, "0 2 1 3")'], 'Notes|bite']] }),
			p('scrub', 's("breaks165").fit().scrub("{0 .25 .5 .1 .75}%8")', 'scrub', 'scrub', 'Scrub moves through the sample, like a hand on a record. Each number is a place in it, from zero to one.', { listen: 2.8 }),
		],
	},
	{
		id: '10-filters',
		title: 'Filters',
		parts: [
			p('lpf', 'note("a1 a2 a1 c2 a1 g1 a2 e2").s("sawtooth").lpf(600).lpq(2)', 'lpf lpq', 'lpf', 'Filters. Most sounds have too much in them, and a filter takes some away. A low pass lets the lows through, and cuts what is above its frequency, the cutoff. The curve shows what is left. At six hundred hertz, it is dark. (pause 1.5) At three thousand, it opens up. (pause 2) Q, or resonance, makes a peak at the edge. It whistles along with the notes, and you know it from acid.', { change: [['At three thousand, it', ['lpf(600)', 'lpf(3000)']], ['Q, or resonance, makes', ['lpf(3000)', 'lpf(900)'], ['lpq(2)', 'lpq(18)']], ['and you know it from', ['note("a1 a2 a1 c2 a1 g1 a2 e2").s("sawtooth").lpf(900).lpq(18)', 'n(irand(8).seg(16).rib(3, 1)).scale("a1:phrygian").s("sawtooth").lpf(180).lpenv(4).lpd(.14).lpq(11)'], 'lpf']], listen: 4 }),
			p('hpf', 's("bd hh sd hh").bank("LinnDrum").hpf(900)', 'hpf hpq bpf bpq', 'lpf|hpf', 'A high pass does the opposite: it takes away the low end. Do that to everything but the bass and the kick, and a mix gets clear. (pause 2) The band pass keeps only the middle, like a telephone.', { change: [['The band pass keeps', ['.hpf(900)', '.bpf(2500).bpq(2)']]] }),
			p('fenv', 'note("a1 a2 a1 c2 a1 g1 a2 e2").s("sawtooth").lpf(300).lpq(6).lpenv(4).lpdecay(.15).lpsustain(0)', 'lpattack lpdecay lpsustain lprelease lpenv @High-pass @Band-pass', 'lpf', 'Give the filter an envelope, and every note opens it and lets it close. Lpenv is how far it opens, in octaves. Lpdecay, how fast it closes. A plucked string does that too: bright first, then darker. (pause 1.5) With a longer decay, it closes slowly, like a mouth saying wow. (pause 2) High pass and band pass have the same.', { change: [['With a longer decay, it', ['lpdecay(.15)', 'lpdecay(.45)']]] }),
			p('flfo', 'note("a1 a1 a2 a1 c2 a1 g1 e2").s("sawtooth").lpf(700).lpq(6).lprate(2).lpdepth(.7).ftype("ladder").drive(.4)', '@Low-pass @Slope', 'lpf', 'Or an LFO: a wave too slow to hear, that moves something else. Lprate is how fast it swings, lpdepth how far. Ftype picks the kind of filter. Ladder is the one of the old Moog synths, and with drive, it growls.', { listen: 4.4, change: [['and with drive, it', ['note("a1 a1 a2 a1 c2 a1 g1 e2")', 'note("a1 a1 c2 g1")'], ['.lpf(700).lpq(6).lprate(2).lpdepth(.7)', '.lpf(180).lpq(14).lprate(8).lpdepth(7)'], ['.drive(.4)', '.drive(2).gain(2)'], 'lpf']] }),
			p('djf', 's("bd hh [sd,bd] hh").bank("RolandTR909").djf(.5)', 'djf', 'djf', 'The DJ filter has one number. At a half, nothing happens. (pause 2) Below, it is a low pass. (pause 3) Above, a high pass.', { listen: 3.2, change: [['Below, it is a', ['.djf(.5)', '.djf(.3)']], ['Above, a high pass', ['.djf(.3)', '.djf(.7)']]] }),
			p('vowel', 'note("a2 c3 e3 g3").s("supersaw").vowel("<a e i o>")', '@Vowel', 'Vowel', 'A mouth is a filter too. Its shape lets some frequencies through, called formants, and that is how we tell an a from an e. Vowel puts that filter on any sound.', { listen: 4.8 }),
		],
	},
	{
		id: '11-dirt',
		title: 'Drive and dynamics',
		parts: [
			p('dist', 'note("a1 a1 c2 g1").s("sawtooth").lpf(900).distort(2).distortvol(.3)', '@Distort', 'Distort', 'Distortion. Push a wave against a ceiling, and its tops get flat. Those corners are new harmonics, so it sounds louder, and brighter. The curve is what goes in, against what comes out. The number is how hard you push. (pause 2) Distortvol brings the volume down again.', { turn: ['dist', 60, 'The number is how'] }),
			p('fold', 'note("a1 a1 c2 g1").s("sine").soft(3, .15)', 'soft hard cubic diode asym fold sinefold chebyshev', 'fold', 'There are many ways to hit the ceiling, and each is a function too. Soft rounds the tops, like a tube. (pause 2) Hard cuts them. (pause 2) Diode treats up and down differently. (pause 2) So does asym, with another curve. (pause 2) And fold bends the wave back down, again and again, until it rings like metal.', { change: [['Hard cuts them', ['.soft(', '.hard(']], ['Diode treats up and', ['.hard(', '.diode(']], ['So does asym, with', ['.diode(', '.asym(']], ['And fold bends the', ['.asym(', '.fold(']]] }),
			p('shape', 's("bd hh sd hh").bank("LinnDrum").shape(.6)', '@Shape', 'Shape', 'Shape is the simple one. One number, from zero to just under one.'),
			p('crush', 's("bd hh sd hh").bank("LinnDrum").crush(16)', 'crush coarse', 'crush|coarse', 'A computer stores a wave as a row of numbers. Crush uses fewer bits for each, so the wave gets stairs. At sixteen, it is clean. (pause 2) At four, it is rough. (pause 2) Coarse uses fewer numbers per second: at three, it keeps one of three.', { change: [['At four, it is', ['.crush(16)', '.crush(4)']], ['Coarse uses fewer numbers', ['.crush(4)', '.coarse(3)']]] }),
			p('comp', 's("bd*4, hh*8, ~ sd ~ sd").bank("LinnDrum").compressor("-20:8:10:.002:.05")', '@Compressor', 'Compressor', 'A compressor turns down what is louder than the threshold, here minus twenty decibels. The ratio is how much: at eight to one, eight decibels too loud become one. Knee rounds the corner. Attack and release are how fast it grabs, and how fast it lets go. Loud and soft come closer together.'),
			p('trans2', 's("bd sd").bank("LinnDrum").transient(.8)', '@Transient', 'Transient', 'Transient works on the start of each sound. Above zero, the hit gets harder. (pause 2.5) Below, it gets softer.', { listen: 3.2, change: [['Below, it gets softer', ['.transient(.8)', '.transient(-.8)']]] }),
			p('post', 's("bd hh sd hh").bank("LinnDrum").postgain(.7)', 'postgain', 'postgain', 'Gain sets the level before the effects, so it also changes how hard they work. Postgain is the volume after them.'),
			p('trem', 'note("<[a3,c4,e4] [f3,a3,c4]>").s("sawtooth").lpf(1200).tremolosync(4).tremolodepth(.8).tremoloshape("square")', '@Tremolo', 'Tremolo', 'Tremolo moves the volume up and down. Tremolosync is how often in a cycle, tremolodepth how deep. With a square shape, it switches on and off. That is the gate of trance music.', { listen: 6.4, change: [['That is the gate', ['note("<[a3,c4,e4] [f3,a3,c4]>").s("sawtooth").lpf(1200).tremolosync(4).tremolodepth(.8).tremoloshape("square")', 'n("<[0,2,4] [7,9,11] [5,7,9] [6,8,10]>").scale("f3:phrygian").s("supersaw").detune(.6).trancegate(1.5, 45, 1).attack(.01).release(.1).lpf(2400).room(.5)'], 'trancegate']] }),
			p('phas', 'note("<[a3,c4,e4] [f3,a3,c4]>").s("sawtooth").phaser(1).phaserdepth(.8)', '@Phaser', 'Phaser', 'A phaser adds a shifted copy of the sound to itself. Where the two cancel, there are holes in the spectrum, and the holes move. The first number is how fast, the depth how strong.', { listen: 3.2 }),
		],
	},
	{
		id: '12-space',
		title: 'Space and routing',
		parts: [
			p('pan', 's("hh*8").bank("RolandTR808").pan(sine.slow(2))', 'pan', 'pan', 'Space. Pan places a sound between left and right. Zero is left, one is right, a half the middle. With a slow sine, it walks across.', { listen: 3.6 }),
			p('delay', 's("cp ~ ~ ~").bank("RolandTR909").delay(.6).delaytime(3/16).delayfeedback(.5)', '@Delay', 'Delay', 'A delay plays the sound again, later. The first number is how loud the repeats are. Delaytime, how many seconds between them. Delayfeedback, how much of each one goes back in, so how long it goes on. Careful near one: it hardly stops.', { turn: ['delayfeedback', 40, 'Delayfeedback, how much of'], listen: 3.2 }),
			p('room', 'note("a4 ~ e5 ~").s("piano").room(.7).size(6).roomlp(4000)', '@Reverb', 'Reverb', 'Reverb is thousands of echoes, so close together that you hear a room. The first number is how much. Size is how long it rings. (pause 2) Ten is a cathedral. (pause 2.5) Roomlp makes it darker, as curtains do. And ir loads the echo of a real place.', { change: [['Ten is a cathedral', ['size(6)', 'size(10)']]], listen: 3.2 }),
			p('orbit', 's("~ cp ~ cp").bank("RolandTR909").room(.5).orbit(2)', 'orbit', 'orbit', 'Delay and reverb belong to an orbit, and all parts on one orbit share them, as people in one room. Give a part another orbit number, and it gets its own room.'),
			p('duck', 's("bd*4").bank("RolandTR909").duckorbit(1).duckdepth(.8).duckattack(.2)', '@Duck', 'Duck', 'Duck turns another orbit down, whenever this part hits. Duckdepth is how far, and duckattack how many seconds it takes to come back. The kick gets its space, and the chord seems to breathe. That is the pump of dance music.', { listen: 4, with: 'pad' }),
			p('bus', 's("bd*4").bank("RolandTR909").bus(1).dry(.4)', '@Bus @Dry @Outputs', 'Bus|Dry', 'Bus sends the sound to other parts, for them to use. Dry sets how much still goes straight out. Channels picks the outputs of your audio interface.'),
		],
	},
	{
		id: '13-motion',
		title: 'Making it move',
		parts: [
			p('sig', 'note("a1 a1 a2 a1 c2 a1 g1 e2").s("sawtooth").lpf(sine.range(200, 2500).slow(2)).lpq(5)', 'sine cosine saw isaw tri itri square sine2 cosine2 saw2 isaw2 tri2 itri2 square2 perlin berlin rand rand2 randL irand brand brandBy run binaryN binaryL binaryNL time per perx cyclesPer mousex mousey keyDown', 'lpf', 'Almost any number can move. Write a signal in its place. A sine swings smoothly. (pause 3) A saw climbs and drops. (pause 3) A square jumps. (pause 2) Range says between which values, and slow, over how many cycles. The knob shows the range, and a dot that follows it. (pause 1.5) Perlin wanders, like the wind. (pause 3) Even the mouse is a signal.', { change: [['A saw climbs and', ['lpf(sine.', 'lpf(saw.']], ['A square jumps', ['lpf(saw.', 'lpf(square.']], ['Range says between which', ['lpf(square.', 'lpf(sine.']], ['Perlin wanders, like the', ['lpf(sine.', 'lpf(perlin.']], ['Even the mouse is', ['lpf(perlin.', 'lpf(mousex.']]] }),
			p('slid', 'note("a1 a1 a2 a1 c2 a1 g1 e2").s("sawtooth").lpf(slider(800, 100, 4000)).lpq(5)', 'slider', 'lpf', 'Or write a slider, and move it by hand. After its value come the lowest and the highest. It is in the code, on the device, and on your MIDI controller.', { turn: ['lpf', 60, 'It is in the'] }),
			p('lfo', 'note("a1 a1 c2 g1").s("sawtooth").lpf(700).lfo({ c: "lpf", rate: 4, depth: .8 })', 'lfo', 'LFO', 'LFO is a modulator you can put on anything. The c names the control to move, rate is how fast, and depth how far. The device says what it moves, next to its name. A signal gives each note one value. A modulator keeps moving while the note sounds.', { listen: 2.8 }),
			p('envm', 'note("a1 a1 c2 g1").s("sawtooth").lpf(400).env({ c: "lpf", a: .01, d: .2, depth: 3 })', 'env', 'Envelope', 'Env does it with an envelope, once for each note. The a and the d are attack and decay, in seconds. So any effect can have the shape of a note.'),
			p('bmod', 'note("<a2 f2>").s("sawtooth").lpf(600).bmod({ b: 1, c: "lpf", depth: 2 })', 'bmod', 'Bus Mod', 'And bmod moves it with the sound of another part. The b is the bus it listens to. Here, the kick opens the filter of the synth.', { listen: 3.2, with: 'bus' }),
			p('fx', 'note("a1 a1 c2 g1").s("sawtooth").FX(lpf(800), distort("2:.4"))', 'FX K worklet', 'FX', 'Strudel has a fixed order for its effects, and the order matters. Filter a sound and then distort it, and it growls. (pause 3) Distort it first and then filter, and it gets warm. (pause 3) With FX, you write your own order, and the boxes show it. K builds a modular synth, and worklet runs your own code.', { change: [['Distort it first and', ['FX(lpf(800), distort("2:.4"))', 'FX(distort("2:.4"), lpf(800))']], ['With FX, you write', ['FX(distort("2:.4"), lpf(800))', 'FX(coarse(4), lpf(800), distort("2:.4"), delay(.4))']]] }),
			p('dirt', 's("bd*4").squiz(2).leslie(1)', 'squiz leslie accelerate amp channel chorus delayspeed lock lrate lsize octaves', 'squiz|leslie', 'A few functions only work with SuperDirt, outside the browser. The card tells you so.'),
		],
	},
	{
		id: '14-song',
		title: 'All together',
		parts: [
			p('song', 'note("<a1 a1 f1 g1>").struct("t t ~ t ~ t t ~").s("sawtooth").lpf(sine.range(300, 1800).slow(8)).lpq(6).off(1/8, x => x.add(note(12)).gain(.3)).distort(1).distortvol(.15).room(.2)', '', '', 'That was all of them, more than three hundred functions. Now put a few in one line, and read it from left to right. A bass, with a rhythm. A sawtooth, with all its harmonics. A filter that takes some away, and opens slowly. An echo, an octave up. Some drive, and a room.', { listen: 5.6, with: 'groove' }),
			p('groove', 's("bd*4, ~ cp ~ cp, hh*8").bank("RolandTR909").sometimesBy(.2, x => x.ply(2))', '', 'Drum Rack|Sequence|sometimesBy', 'And a beat under it. A comma plays things at the same time, a row for each: the bass drum on every beat, the clap on two and four, the hi-hat on every half beat. One hit in five is doubled, by chance.', { editor: ['A comma plays things', 'One hit in five'], listen: 4.8, with: 'song' }),
			p('bye', 's("bd*4, ~ cp ~ cp, hh*8").bank("RolandTR909")', '', 'Drum Rack|Sequence', 'Everything here is plain Strudel. To learn it, take one line, change one number at a time, and listen to what it does.', { with: 'song' }),
		],
	},
];

/** Parts that only play along with another. */
export const HELPERS = {
	pad: 'note("<[a2,e3,g3,c4] [f2,c3,e3,a3]>").s("supersaw").lpf(1400).gain(.6)',
	keys: 'chord("<Am7 F^7 C^7 G7>").voicing().s("gm_epiano1").gain(.35).room(.3)',
	bass: 'note("<a1 f1 c2 g1>").struct("t ~ ~ t ~ ~ t ~").s("gm_acoustic_bass").gain(.6)',
	sub: 'note("<a1 a1 f1 g1>").s("triangle").gain(.6)',
	kick: 's("bd*4").bank("RolandTR909").gain(.6)',
	kit: 's("bd ~ ~ bd ~ bd ~ ~, ~ sd ~ sd").bank("LinnDrum").gain(.55)',
	hats: 's("hh*8").bank("RolandTR808").gain(.5)',
};

/** Who plays along with which parts, so an example sounds like music. A part that explains a sound is alone where the others would hide it. */
export const BAND = {
	'keys bass': 'hello fast rev palin iter press zoom inside every when somec pick pickr',
	'kit bass keys': 'late',
	'kit bass': 'struct trans chord arp mask degr some',
	'keys kit': 'swing seed',
	keys: 'vib',
	kick: 'lpf eish beat echo jux delay orbit super flfo fenv trem phas pan sig slid lfo envm',
	kit: 'uni pw wt warp dist fold vowel ops fx',
	hats: 'euclid ply penv',
	sub: 'chop slice scrub',
	bass: 'steps chunk reset filt',
};

/** How the voice says a word that is written as code; one in camelCase is said in its parts. */
export const SAY = { LFO: 'Ellefoe', ZzFX: 'zeezee effex', Wt: 'WT', ir: 'I-R', Roomlp: 'Room-L-P', Ftype: 'F-type', Xfade: 'X-fade', bmod: 'B-mod', Rangex: 'Range-X', Euclidish: 'Euclid-ish', Postgain: 'Post-gain', FX: 'F-X', RepeatCycles: 'Repeat-cycles', bd: 'B-D', sd: 'S-D', hh: 'H-H', Lpenv: 'LP env', Lpdecay: 'LP decay', Lprate: 'LP rate', lpdepth: 'LP depth', Pwrate: 'PW rate', pwsweep: 'PW sweep', Penv: 'P-env', Pdecay: 'P-decay', fmdecay: 'F-M-decay', Vib: 'Vibb', vibmod: 'vibbmod', Distortvol: 'Distort-vol', Warpmode: 'Warp-mode', Tremolosync: 'Tremolo-sync', tremolodepth: 'tremolo-depth', Delaytime: 'Delay-time', Delayfeedback: 'Delay-feedback', Duckdepth: 'Duck-depth', duckattack: 'duck-attack' };

/**
 * Sentences the voice reads on their own, and how they are said where that differs from the text. The voice is a clone with a
 * Spanish accent: after other text it says "el pay", "veeb" and "tay" in these, and alone it does not.
 */
export const ALONE = {
	'A t is a hit, and a tilde is silence.': 'A tee is a hit, and a tilde is silence.',
	'Vibrato bends the pitch up and down, as a singer does.': '',
	'Vib is how often per second, vibmod how far, in semitones.': '',
	'FM: one wave bends the pitch of another, so fast that you do not hear a vibrato, but new harmonics.': '',
	'Lpenv is how far it opens, in octaves.': '',
	'Lpdecay, how fast it closes.': '',
	'Lprate is how fast it swings, lpdepth how far.': '',
	'Its shape lets some frequencies through, called formants, and that is how we tell an a from an e.':
		'Its shape lets some frequencies through, called formants, and that is how we tell an ay from an ee.',
};
