# Strudel functions in the Rack

Written by `pnpm devices` from `src/shared/rack/coverage.ts`; do not edit. It lists the 518 functions of
`@strudel/reference` and where the Devices view shows each. Synonyms are in brackets.

| Shown as | Functions |
|---|---|
| A device with knobs and a picture | 187 |
| A picture of what the function did to the notes | 138 |
| The source of the part | 28 |
| A signal on the knob it moves | 34 |
| A card that says "SuperDirt only" | 11 |
| Not shown: no transformation of a part | 120 |

## Devices

| Device | Functions |
|---|---|
| Amp Envelope | `adsr`, `attack` (att), `decay` (dec), `gain`, `release` (rel), `sustain` (sus), `velocity` (vel) |
| arp | `arp` |
| asym | `asym` |
| Band-pass | `bpattack` (bpa), `bpdc`, `bpdecay` (bpd), `bpdepth`, `bpdepthfrequency` (bpdepthfreq), `bpenv` (bpe), `bpf` (bandf, bp), `bpq` (bandq), `bprate`, `bprelease` (bpr), `bpshape`, `bpskew`, `bpsustain` (bps), `bpsync` |
| Bus | `bus`, `busgain` (bgain) |
| Bus Mod | `bmod` |
| Byte Beat | `byteBeatExpression` (bbexpr), `byteBeatStartTime` (bbst) |
| chebyshev | `chebyshev` |
| chord | `chord` |
| coarse | `coarse` |
| Compressor | `compressor` |
| Crackle | `density` |
| crush | `crush` |
| cubic | `cubic` |
| degradeBy | `degradeBy` |
| Delay | `delay`, `delayfeedback` (delayfb, dfb), `delaysync` (delayt, dt) |
| diode | `diode` |
| Distort | `distort` (dist), `distorttype` (disttype), `distortvol` (distvol) |
| djf | `djf` |
| Dry | `dry` |
| Duck | `duckattack` (duckatt), `duckdepth`, `duckonset` (duckons), `duckorbit` (duck) |
| Envelope | `env` |
| every | `every` |
| fast | `fast` (density) |
| firstOf | `firstOf` |
| FM | `fmattack` (fmatt), `fmdecay` (fmdec), `fmenv`, `fmh`, `fmi` (fm), `fmrelease` (fmrel), `fmsustain` (fmsus), `fmwave` |
| fold | `fold` |
| FX | `FX` |
| hard | `hard` |
| Harmonics | `partials`, `phases` |
| High-pass | `hpattack` (hpa), `hpdc`, `hpdecay` (hpd), `hpdepth`, `hpdepthfrequency` (hpdepthfreq), `hpenv` (hpe), `hpf` (hp, hcutoff), `hpq` (hresonance), `hprate`, `hprelease` (hpr), `hpshape`, `hpskew`, `hpsustain` (hps), `hpsync` |
| K | `K` |
| lastOf | `lastOf` |
| LFO | `lfo` |
| Low-pass | `lpattack` (lpa), `lpdc`, `lpdecay` (lpd), `lpdepth`, `lpdepthfrequency` (lpdepthfreq), `lpenv` (lpe), `lpf` (cutoff, ctf, lp), `lpq` (resonance), `lprate`, `lprelease` (lpr), `lpshape`, `lpskew`, `lpsustain` (lps), `lpsync` |
| mask | `mask` |
| Noise | `noise` |
| off | `off` |
| orbit | `orbit` (o) |
| Outputs | `channels` (ch) |
| pan | `pan` |
| Phaser | `phaser` (ph), `phasercenter` (phc), `phaserdepth` (phd, phasdp), `phasersweep` (phs) |
| Pitch Envelope | `panchor`, `pattack` (patt), `pcurve`, `pdecay` (pdec), `penv`, `prelease` (prel) |
| postgain | `postgain` |
| Pulse Width | `pw`, `pwrate`, `pwsweep` |
| Reverb | `irbegin` (ir), `iresponse` (ir), `irspeed`, `room`, `roomdim` (rdim), `roomfade` (rfade), `roomlp` (rlp), `roomsize` (rsize, sz, size) |
| Sampler | `begin`, `clip` (legato), `cut`, `duration` (dur), `end`, `loop`, `loopBegin` (loopb), `loopEnd` (loope), `speed`, `unit` |
| scale | `scale` |
| Shape | `shape` |
| sinefold | `sinefold` |
| Slope | `drive`, `fanchor`, `ftype` |
| slow | `slow` (sparsity) |
| soft | `soft` |
| Stretch | `stretch` |
| struct | `struct` |
| swing | `swing` |
| swingBy | `swingBy` |
| Transient | `transient` |
| Tremolo | `tremolo` (trem), `tremolodepth` (tremdepth), `tremolophase` (tremphase), `tremoloshape` (tremshape), `tremoloskew` (tremskew), `tremolosync` (tremsync) |
| Unison | `detune` (det), `spread`, `unison` |
| Vibrato | `vib` (vibrato, v), `vibmod` (vmod) |
| Vowel | `vowel` |
| Warp | `warp` (wavetableWarp), `warpattack` (warpatt), `warpdc`, `warpdecay` (warpdec), `warpdepth`, `warpenv`, `warpmode` (wavetableWarpMode), `warprate`, `warprelease` (warprel), `warpshape`, `warpskew`, `warpsustain` (warpsus), `warpsync` |
| Wavetable | `wt` (wavetablePosition), `wtattack` (wtatt), `wtdc`, `wtdecay` (wtdec), `wtdepth`, `wtenv`, `wtphaserand` (wavetablePhaseRand), `wtrate`, `wtrelease` (wtrel), `wtshape`, `wtskew`, `wtsustain` (wtsus), `wtsync` |
| worklet | `worklet` |

## Pictures of the notes

The engine plays the part up to the call and with the call, and the card draws the difference.

| Family | What the picture shows | Functions |
|---|---|---|
| Chance | What the dice did in four cycles: a filled note plays as it was, a hollow one is gone, a marked one was changed | `almostAlways`, `almostNever`, `degrade`, `often`, `rarely`, `seed`, `sometimes`, `sometimesBy`, `undegrade`, `undegradeBy`, `withSeed` |
| Copies and echoes | The notes before stand in outline; what the function lays over them is filled, as high as it is loud | `echo`, `echoWith` (echowith, stutWith, stutwith), `layer` (apply), `ply`, `plyForEach` (plyforeach), `plyWith` (plywith), `stut`, `superimpose` |
| Cut the sample | The sample from start to end on the left, the time from left to right: a line for each piece, where it reads the sample | `bite`, `chop`, `fit`, `loopAt`, `loopAtCps`, `scrub`, `slice`, `splice`, `striate` |
| Harmony | The keys the part plays: faint before, lit after | `arpWith`, `rootNotes`, `scaleTranspose` (scaleTrans, strans), `transpose` (trans), `voicing`, `voicings` |
| Left and right | The notes by their place in the stereo: left above the line, right under it | `jux`, `juxBy` (juxby) |
| Move in time | Notes before (top) and after (bottom): a cable goes from where each note was to where it plays now | `apply`, `brak`, `compress`, `contract`, `cpm`, `drop`, `early`, `expand`, `extend`, `fastGap` (fastgap), `focus`, `grow`, `hurry`, `inside`, `iter`, `iterBack` (iterback), `late`, `linger`, `outside`, `pace`, `palindrome`, `press`, `pressBy`, `repeatCycles`, `replicate`, `rev`, `revv`, `ribbon` (rib), `scramble`, `shrink`, `shuffle`, `take`, `tour`, `within`, `zip`, `zoom` |
| Numbers | The number each note carries, over the time: dashed before, solid after | `add`, `binary`, `ceil`, `div`, `floor`, `fromBipolar`, `invert` (inv), `log`, `mul`, `range`, `range2`, `rangex`, `ratio`, `round`, `segment` (seg), `sub`, `toBipolar`, `withValue` (fmap) |
| Pick a pattern | What was picked, over the time: a color for each pick above, the notes it plays under it | `choose`, `choose2`, `inhabit` (pickSqueeze), `inhabitmod` (pickmodSqueeze), `pick`, `pickF`, `pickmod`, `pickmodF`, `pickmodOut`, `pickmodReset`, `pickmodRestart`, `pickOut`, `pickReset`, `pickRestart`, `squeeze`, `tag` |
| Rhythm on a ring | One cycle as a clock: the notes before on the inner ring, after on the outer one | `beat`, `euclid`, `euclidish` (eish), `euclidLegato`, `euclidLegatoRot`, `euclidRot`, `morph` |
| Shape the pattern | The notes before (top) and after (bottom) | `as`, `color` (colour), `filter`, `filterHaps`, `filterValues`, `hush`, `onTriggerTime`, `polymeter` (pm), `ref`, `stepcat` (timeCat, timecat), `xfade` |
| Which cycles | Eight cycles, a cell each: lit where the function changed the notes, with the notes it plays there | `always`, `chunk` (slowChunk, slowchunk), `chunkBack` (chunkback), `chunkBackInto` (chunkbackinto), `chunkInto` (chunkinto), `fastChunk` (fastchunk), `filterWhen`, `never`, `reset`, `restart`, `someCycles`, `someCyclesBy`, `when`, `whenKey` |

## Source

What a part plays: a card before the effects, or the song's own text.

`arrange`, `bank`, `cat` (slowcat), `chooseCycles` (randcat), `chooseInWith`, `chooseWith`, `freq`, `gap`, `into`, `n`, `note`, `octave` (oct), `parray`, `pure`, `s` (sound), `seq` (sequence, fastcat), `seqPLoop`, `sequence`, `sequenceP`, `silence`, `slowcat` (cat), `slowcatPrime`, `source` (src), `stack` (polyrhythm, pr), `stepalt`, `timecat`, `wchoose`, `wchooseCycles` (wrandcat)

## Signals

A signal in a knob's argument draws its range on the knob, with a dot that moves with it.

`berlin`, `binaryL`, `binaryN`, `binaryNL`, `brand`, `brandBy`, `cosine`, `cosine2`, `cyclesPer`, `irand`, `isaw`, `isaw2`, `itri`, `itri2`, `keyDown`, `mousex`, `mousey`, `per` (perCycle), `perlin`, `perx`, `rand`, `rand2`, `randL`, `run`, `saw`, `saw2`, `sine`, `sine2`, `slider`, `square`, `square2`, `time`, `tri`, `tri2`

## SuperDirt only

Strudel in the browser does not read these. The card keeps the knob and says so.

`accelerate`, `amp`, `channel`, `chorus`, `delayspeed` (delayt, dt), `leslie`, `lock`, `lrate`, `lsize`, `octaves`, `squiz`

## Not shown

| Why | Functions |
|---|---|
| decides how a chord is voiced: read by the voicing card | `anchor`, `dictionary`, `mode`, `offset` |
| draws the notes; it has its own picture on the stage | `drawLine`, `fscope`, `label`, `markcss`, `pianoroll` (punchcard), `pitchwheel`, `scope` (tscope), `spectrum`, `spiral`, `wordfall` |
| for writing functions, not for a part | `appBoth`, `appLeft`, `appRight`, `appWhole`, `defragmentHaps`, `discreteOnly`, `firstCycle`, `firstCycleValues`, `fmap`, `getFreq`, `logValues`, `midi2note`, `onsetsOnly`, `Pattern`, `pickAndRename`, `queryArc`, `register`, `removeUndefineds`, `setContext`, `showFirstCycle`, `sortHapsByPart`, `splitQueries`, `stripContext`, `withContext`, `withHap`, `withHaps`, `withHapSpan`, `withHapTime`, `withLoc`, `withQuerySpan`, `withQueryTime` |
| goes out by MIDI, OSC or Csound: the MIDI button of the Rack | `ccn`, `ccv`, `control`, `csoundm`, `midi`, `midibend`, `midichan`, `midicmd`, `midikeys`, `midin`, `midiport`, `miditouch`, `nrpnn`, `nrpv`, `osc`, `oschost`, `oscport`, `progNum`, `sysex`, `sysexdata`, `sysexid` |
| inside the audio engine | `applyGradualLowpass`, `applyHannWindow`, `bandf`, `chyx`, `computeMagnitudes`, `crossfade`, `cutoff`, `DoughVoice`, `findPeaks`, `generateGraph`, `generateReverb`, `getAllChannelData`, `handleOutputBuffersToRetrieve`, `hcutoff`, `id`, `OLAProcessor`, `out`, `prepareInputBuffersToSend`, `psustain`, `randomSample`, `readInputs`, `reallocateChannelsIfNeeded`, `shiftInputBuffers`, `shiftOutputBuffers`, `shiftPeaks`, `writeOutputs` |
| reads the motion of a phone: a signal | `absoluteOrientationAlpha` (absOriA, absOriZ, absoluteOrientationZ), `absoluteOrientationBeta` (absOriB, absOriX, absoluteOrientationX), `absoluteOrientationGamma` (absOriG, absOriY, absoluteOrientationY), `accelerationX` (accX), `accelerationY` (accY), `accelerationZ` (accZ), `gravityX` (gravX), `gravityY` (gravY), `gravityZ` (gravZ), `orientationAlpha` (oriA, oriZ, orientationZ), `orientationBeta` (oriB, oriX, orientationX), `orientationGamma` (oriG, oriY, orientationY), `rotationAlpha` (rotA, rotZ, rotationZ), `rotationBeta` (rotB, rotX, rotationX), `rotationGamma` (rotG, rotY, rotationY) |
| sets up the whole song | `addVoicings`, `aliasBank`, `allTransforms`, `defaultmidimap`, `each`, `midimaps`, `samples`, `setcpm`, `setGainCurve`, `setMaxPolyphony`, `soundAlias`, `tables`, `useRNG` |
