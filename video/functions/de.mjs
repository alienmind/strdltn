// The functions video in German: the words of each part of script.mjs, which keeps the code, the devices and the gestures.
//
// `voice`: what is said, with its own `(pause 2)`. `change`, `turn`, `editor`: the German words the gestures of the same
// name in script.mjs wait for, in the same order. scripts/functions-build.mjs fails when a part or a word is missing.

export const TITLE = 'Lernen mit [str]dltn Live[code]';
export const SUBTITLE = 'Eine visuelle Einführung in die Sprache Strudel';

export const TITLES = {
	'00-start': 'Wie man das liest',
	'01-time': 'Noten in der Zeit bewegen',
	'02-rhythm': 'Rhythmus',
	'03-copies': 'Kopien und Echos',
	'04-cycles': 'Hin und wieder',
	'05-chance': 'Zufall',
	'06-numbers': 'Zahlen und Harmonie',
	'07-picks': 'Patterns auswählen',
	'08-synths': 'Einen Klang bauen',
	'09-samples': 'Samples spielen',
	'10-filters': 'Filter',
	'11-dirt': 'Verzerrung und Dynamik',
	'12-space': 'Raum und Wege',
	'13-motion': 'Bewegung',
	'14-song': 'Alles zusammen',
};

export const PARTS = {
	hello: { voice: 'Das ist [str]dltn Live[code], ein Editor, der dir zeigt, was dein Musikcode macht. In dieser Einführung lernen wir damit Strudel verstehen, eine Sprache, in der man Musik mit Code macht. Wir gehen alle Funktionen durch, die ein Pattern oder einen Klang verändern: was sie tun, was ihre Zahlen bedeuten, und warum es dann so klingt.' },
	line: {
		voice: 'Ein Part ist eine Zeile. Am Anfang stehen Noten und ein Klang. Dann kommen Funktionen, jede nach einem Punkt. Jede nimmt, was vor ihr steht, verändert es und gibt es weiter. In den Klammern stehen die Parameter, also die Zahlen, mit denen du spielst. Unter dem Code zeigt das Rack dieselbe Zeile als Reihe von Geräten, von links nach rechts, so wie der Klang läuft. (pause 1.5) Ändere eine Zahl im Code, und der Regler folgt. (pause 1.5) Dreh am Regler, und der Code folgt.',
		change: ['Ändere eine Zahl im'],
		turn: 'Dreh am Regler, und',
	},
	cycle: {
		voice: 'Zeit zählt Strudel in Zyklen. Ein Zyklus ist eine Runde einer Schleife, hier zwei Sekunden. Hier sind die Noten in der Piano Roll. Die Zeit läuft von links nach rechts, und nach oben wird es höher. Jeder Block ist eine Note, so lang, wie sie klingt. Was zwischen den Anführungszeichen steht, teilt sich den Zyklus gleichmäßig: vier Noten, je ein Viertel. (pause 2) Eckige Klammern drücken zwei Noten in einen Schritt. (pause 2) Spitze Klammern nehmen eine pro Zyklus, also kommt beim nächsten Mal eine andere Note. (pause 3) Und ein Stern wiederholt eine Note in ihrem Schritt.',
		change: ['Eckige Klammern drücken zwei', 'Spitze Klammern nehmen eine', 'Und ein Stern wiederholt'],
		editor: ['Hier sind die Noten'],
	},
	drums: {
		voice: 'Drums funktionieren genauso. Jeder Name ist eine kurze Aufnahme, ein Sample: bd ist die Bassdrum, sd die Snare, hh die Hi-Hat. Im Step-Sequencer hat jeder Klang eine Reihe, und ein heller Schritt ist ein Schlag. Auch hier läuft die Zeit von links nach rechts. (pause 2) Das Drum Rack hat ein Pad für jeden Klang der Maschine. Bank wählt aus, welche Maschine das ist. Das hier ist eine Roland TR neun-null-neun. (pause 2) Und das ist eine acht-null-acht.',
		change: ['Und das ist eine'],
		editor: ['Im Step-Sequencer hat jeder', 'Das Drum Rack hat'],
	},

	fast: {
		voice: 'Jetzt Funktionen für die Zeit. Mit fast läuft das Pattern schneller. Die Zahl ist ein Faktor: zwei heißt zweimal in jedem Zyklus. Die Noten behalten ihre Tonhöhe, sie kommen nur früher. (pause 2) Bei vier wird daraus ein Perlen. (pause 2) Unter eins wird es langsamer. Slow ist dasselbe, nur umgekehrt. Hurry macht auch die Samples schneller, und die klingen dann wirklich höher.',
		change: ['Bei vier wird daraus', 'Unter eins wird es'],
	},
	rev: { voice: 'Rev spielt den Zyklus rückwärts. Jedes Kabel im Bild führt von der Stelle, wo eine Note war, dorthin, wo sie jetzt spielt. Die Note selbst klingt weiter vorwärts.' },
	palin: { voice: 'Palindrome macht das in jedem zweiten Zyklus: einmal hin, einmal zurück.' },
	iter: { voice: 'Iter teilt den Zyklus in Teile, hier vier, und fängt jedes Mal einen Teil später an. Nach vier Zyklen bist du wieder am Anfang. (pause 5) IterBack geht in die andere Richtung. Shuffle und scramble spielen die Teile in zufälliger Reihenfolge. Bei shuffle kommt jeder genau einmal, bei scramble darf sich einer wiederholen.' },
	late: { voice: 'Early und late verschieben alles um einen Teil des Zyklus. Ein Achtel vom Zyklus ist hier ein halber Schlag. Neben den anderen Parts macht schon eine winzige Verschiebung das Feeling aus: etwas zu spät lehnt sich zurück, etwas zu früh treibt an.' },
	press: { voice: 'Press spielt jede Note erst in der zweiten Hälfte ihres Schritts. Das ist der Offbeat. Mit pressBy sagst du, wie weit. Brak staucht jeden zweiten Zyklus und verschiebt ihn, das gibt einen gebrochenen Beat.' },
	zoom: { voice: 'Zoom spielt nur einen Teil des Zyklus und dehnt ihn auf die ganze Länge. Die zwei Zahlen sind Anfang und Ende: ein Viertel und drei Viertel. Compress macht das Gegenteil. Es drückt den Zyklus in diesen Teil und lässt ringsum Stille. Linger wiederholt das erste Stück, bis der Zyklus um ist. Ribbon schneidet eine Schleife aus einem langen Pattern.' },
	inside: { voice: 'Inside lässt eine Funktion in einem kürzeren Zyklus arbeiten. Hier dreht rev jede Hälfte für sich um. Outside macht dasselbe über mehrere Zyklen. Within verändert nur einen Teil des Zyklus, zwischen zwei Zeiten, die du angibst.' },
	rep: { voice: 'RepeatCycles spielt jeden Zyklus noch einmal, bevor der nächste kommt. Hier zweimal. Die Melodie dauert doppelt so lang, aber das Tempo bleibt.' },
	steps: { voice: 'Manche Funktionen zählen in Schritten, nicht in Zyklen. Take behält die ersten, drop lässt sie weg. Shrink und grow machen das immer wieder, mit jedem Mal einem Schritt weniger oder mehr. Pace sagt, wie viele Schritte in einen Zyklus passen. So bleibt das Tempo gleich, egal wie viele es sind.' },

	euclid: {
		voice: 'Rhythmus. Euclid nimmt zwei Zahlen: wie viele Schläge, und auf wie viele Schritte. Dann verteilt es sie so gleichmäßig wie möglich. Drei auf acht ist der Tresillo, das Herz von viel lateinamerikanischer Musik. (pause 2) Fünf auf acht, und es wird dichter. (pause 2) EuclidRot nimmt eine dritte Zahl, die das Rad weiterdreht. So fängt der Rhythmus an einer anderen Stelle an. (pause 1.5) Es geht auch kurz, in Klammern hinter dem Namen. Im Step-Sequencer siehst du, welche Schritte es trifft.',
		change: ['Fünf auf acht, und', 'EuclidRot nimmt eine dritte', 'Es geht auch kurz'],
		editor: ['Im Step-Sequencer siehst du'],
	},
	eish: { voice: 'Euclidish gleitet zwischen zwei Arten, die Schläge zu setzen. Die dritte Zahl sagt, wie weit. Bei null sitzen sie auf den Schritten, wie bei euclid. Bei eins sind alle gleich weit auseinander und liegen neben den Schritten. Irgendwo dazwischen groovt es.' },
	beat: { voice: 'Beat setzt einen Schlag auf die Schritte, die du nennst, hier von sechzehn. Gezählt wird ab null. Morph geht von einem Rhythmus in einen anderen über, mit einer Zahl von null bis eins.' },
	struct: { voice: 'Struct gibt Noten einen Rhythmus. Ein t ist ein Schlag, eine Tilde ist Stille. Die Tonhöhe kommt von links, die Zeit kommt aus struct.' },
	mask: { voice: 'Mask ist ein Tor. Steht da eine Eins, kommt das Pattern durch. Steht da eine Null, ist es still.' },
	swing: {
		voice: 'SwingBy verzögert jeden zweiten Schlag. Die erste Zahl sagt, wie stark. Die zweite, in wie viele Scheiben der Zyklus geschnitten wird. Ein Drittel ist der klassische Swing aus dem Jazz. (pause 2) Bei null ist es wieder gerade.',
		change: ['Bei null ist es'],
	},
	segm: {
		voice: 'Segment nimmt etwas Fließendes und liest es ein paar Mal pro Zyklus ab. Hier werden aus einer Sinuswelle acht Noten. (pause 2) Mit sechzehn wird die Kurve feiner.',
		change: ['Mit sechzehn wird die'],
	},

	ply: {
		voice: 'Funktionen, die Kopien machen. Ply wiederholt jeden Schlag in seinem eigenen Schritt. Zwei macht aus jedem Schlag einen doppelten. (pause 1.5) Acht macht einen Wirbel. Je dichter die Schläge, desto mehr verschmelzen sie zu einem Klang. PlyWith verändert jede Wiederholung ein bisschen mehr.',
		change: ['Acht macht einen Wirbel'],
	},
	off: { voice: 'Off nimmt eine Zeit und eine Funktion. Es spielt eine Kopie um so viel später, und die Funktion verändert diese Kopie. Hier ein Achtel vom Zyklus später und zwölf Halbtöne höher. Das ist eine Oktave: die doppelte Frequenz. Die Melodie antwortet sich selbst.' },
	super: { voice: 'Superimpose legt eine veränderte Kopie darüber, zur selben Zeit. Sieben Halbtöne höher ist eine Quinte, der Klang eines Powerchords. Layer macht dasselbe, lässt aber das Original weg.' },
	echo: {
		voice: 'Echo wiederholt einen Klang, jedes Mal leiser. Die erste Zahl sagt, wie oft. Die zweite ist die Zeit dazwischen. Die dritte sagt, wie viel Lautstärke jedes Mal übrig bleibt: null Komma sechs sind sechzig Prozent. Das ist kein Audioeffekt, das sind echte Noten. Dreh die Anzahl hoch, und du siehst sie.',
		turn: 'Dreh die Anzahl hoch',
	},
	jux: { voice: 'Jux spielt den Part links und den veränderten Part rechts. Zwei Ohren, die Verschiedenes hören: das macht einen Klang breit. JuxBy nimmt vorher eine Zahl für die Breite. Eins ist ganz außen.' },

	every: { voice: 'Every nimmt eine Anzahl von Zyklen, und was dann passieren soll. Alle vier Zyklen läuft das hier rückwärts. FirstOf und lastOf sagen, welcher von den vieren es ist.' },
	when: { voice: 'When nimmt ein Pattern aus Nullen und Einsen. Bei einer Eins passiert die Änderung. Hier in jedem dritten Zyklus.' },
	chunk: { voice: 'Chunk teilt den Zyklus in Teile und verändert immer nur einen davon. Im nächsten Zyklus den nächsten. Bei vier wandert der doppelte Schlag durch den Beat.' },
	somec: { voice: 'SomeCycles wirft für jeden Zyklus eine Münze. SomeCyclesBy nimmt die Wahrscheinlichkeit, von null bis eins.' },
	reset: { voice: 'Reset und restart fangen das Pattern neu an, sobald ein anderes Pattern einen Schlag hat. Reset springt an den Anfang des Zyklus. Restart springt zurück zum allerersten.' },

	degr: {
		voice: 'Zufall. DegradeBy wirft zufällig Noten weg. Die Zahl ist die Wahrscheinlichkeit, von null bis eins. Bei null Komma vier fehlen vier von zehn. (pause 2) Bei null Komma acht bleiben nur ein paar übrig.',
		change: ['Bei null Komma acht'],
	},
	some: { voice: 'SometimesBy lässt keine Noten weg, sondern verändert sie. Erst kommt die Wahrscheinlichkeit, dann, was passieren soll. Hier spielen drei von zehn Hi-Hats doppelt so schnell, also eine Oktave höher. Often, rarely, almostNever und almostAlways sind dasselbe mit fester Wahrscheinlichkeit.' },
	seed: {
		voice: 'Der Würfel ist nicht wirklich zufällig. Derselbe Song würfelt jedes Mal dieselben Zahlen und klingt also morgen genauso. Mit seed bekommst du andere Würfe. (pause 1.5) Probier ein paar aus, und behalte, was dir gefällt.',
		change: ['Probier ein paar aus'],
	},

	scale: {
		voice: 'Noten können auch Zahlen sein. Scale gibt ihnen eine Bedeutung: den Grundton und die Art der Tonleiter. Null ist der Grundton, eins die nächste Note darüber. So passt jede Zahl zur Tonart. In der Piano Roll sind die Reihen die Noten der Tonleiter. (pause 2) Dieselben Zahlen in C-Dur. (pause 2)',
		change: ['Dieselben Zahlen in C-Dur'],
		editor: ['In der Piano Roll'],
	},
	add: { voice: 'Und mit Zahlen kann man rechnen. Add schiebt die Melodie nach oben: erst gar nicht, dann um eine Stufe der Tonleiter, dann um zwei, dann um drei. Die graue Linie ist vorher, die farbige nachher. Sub, mul, div, round, floor und ceil rechnen minus, mal, geteilt und runden.' },
	range: { voice: 'Ein Signal wie ein Sinus geht von null bis eins. Range dehnt es auf die Zahlen, die du brauchst, von einer tiefen bis zu einer hohen. Hier sind es die Stufen einer Tonleiter, von null bis neun. Rangex macht das für Frequenzen, denn unsere Ohren hören Tonhöhe als mal zwei, nicht als plus etwas.' },
	trans: { voice: 'Transpose verschiebt Noten um Halbtöne, den kleinsten Schritt auf dem Klavier. Zwölf sind eine Oktave. Fünf und sieben sind die Quarte und die Quinte, die nächsten Verwandten einer Note. ScaleTranspose geht in Stufen der Tonleiter, so fällt nichts aus der Tonart.' },
	chord: { voice: 'Chord nimmt die Namen von Akkorden. Ein Akkord sind ein paar Noten, deren Frequenzen zusammenpassen. Voicing entscheidet, in welcher Oktave jede Note liegt, damit sich die Hand von Akkord zu Akkord so wenig wie möglich bewegt. RootNotes gibt dir den Bass.' },
	arp: { voice: 'Arp spielt einen Akkord Note für Note. Die Zahlen sagen, welche Note, gezählt ab null, und in welcher Reihenfolge.' },

	pick: { voice: 'Pick wählt aus einer Liste von Patterns. Die Zahlen sagen, welches, gezählt ab null. So bekommt ein Song seine Teile: Strophe, Refrain, Strophe. Die oberste Reihe zeigt, welches gerade spielt.' },
	pickr: { voice: 'PickRestart fängt das gewählte Pattern jedes Mal von vorn an. Namen gehen genauso gut wie Zahlen. Und das At-Zeichen macht einen Schritt länger: a bekommt zwei Zyklen, b einen. Inhabit drückt das ganze Pattern in den Schritt.' },
	filt: { voice: 'Filter behält die Events, die deinen Test bestehen. Alles in Strudel ist ein Event: eine Zeit und eine Handvoll Werte. Hier behalten wir alle, deren Klang nicht die Hi-Hat ist. Hush macht den Part stumm.' },
	fade: { voice: 'Xfade blendet von einem Pattern in ein anderes. Bei null hörst du das erste, bei eins das zweite, und in der Mitte beide. Und as schreibt mehrere Werte aus einem einzigen String.' },

	wave: {
		voice: 'Jetzt zum Klang selbst. Klang ist Luft, die sich hin und her bewegt. Wie oft pro Sekunde, das ist die Tonhöhe. Die Form der Bewegung ist die Klangfarbe. Ein Sinus ist die einfachste: eine einzige Frequenz. (pause 2) Ein Dreieck legt leise ein paar darüber. (pause 2) Ein Rechteck hat nur jede zweite und klingt hohl. (pause 2) Und ein Sägezahn hat sie alle: hell, und ein guter Anfang für beinahe alles. Die Balken unter der Welle sind diese Frequenzen, die Obertöne.',
		change: ['Ein Dreieck legt leise', 'Ein Rechteck hat nur', 'Und ein Sägezahn hat'],
	},
	env: {
		voice: 'Eine Note ist nicht einfach an oder aus. Sie hat eine Form in der Zeit, und daran erkennt dein Ohr ein Instrument. Das ist die Hüllkurve. Attack ist, wie viele Sekunden der Ton zum Ansteigen braucht. Decay, wie lange er bis zum Sustain-Pegel fällt, auf dem er bleibt, solange die Note gehalten wird. Release ist, wie lange er danach ausklingt. (pause 1.5) Ein langer Attack, und es klingt wie ein Bogen auf einer Saite. (pause 3) Ohne Sustain ist es gezupft. (pause 2.5) Gain und velocity bestimmen, wie laut das Ganze ist.',
		change: ['Ein langer Attack, und', 'Ohne Sustain ist es'],
	},
	uni: {
		voice: 'Unison spielt mehrere Kopien der Welle zugleich. Detune verstimmt sie ganz leicht gegeneinander. Sie laufen auseinander und wieder zusammen, und diese Schwebung klingt so groß. Spread verteilt sie von links nach rechts. (pause 2) Eine Stimme allein ist dünn. (pause 2.5) Sieben sind eine Wand.',
		change: ['Eine Stimme allein ist', 'Sieben sind eine Wand'],
	},
	pw: {
		voice: 'Eine Pulswelle ist für einen Teil ihrer Runde oben und für den Rest unten. Dieser Teil ist die Pulsbreite. Bei der Hälfte ist es ein Rechteck. Je schmaler er wird, desto dünner und nasaler klingt es, weil sich die Obertöne ändern. Pwrate und pwsweep bewegen sie langsam.',
		turn: 'Je schmaler er wird',
	},
	vib: {
		voice: 'Vibrato biegt die Tonhöhe auf und ab, wie beim Singen. Vib ist, wie oft pro Sekunde, vibmod, wie weit, in Halbtönen. Fünfmal pro Sekunde um einen halben Halbton klingt natürlich. (pause 2.5) Um zwölf ist es eine Sirene.',
		change: ['Um zwölf ist es'],
	},
	penv: {
		voice: 'Eine Tonhöhen-Hüllkurve fängt die Note woanders an und lässt sie an ihren Platz fallen. Penv sagt, wie weit, in Halbtönen. Pdecay, wie viele Sekunden das dauert. Dieser Sinus fällt blitzschnell um zwei Oktaven, und mehr ist eine Kickdrum nicht. (pause 2) Mach es langsamer, und es ist ein Laser.',
		change: ['Mach es langsamer, und'],
	},
	part: { voice: 'Jeder Ton ist ein Stapel aus Sinuswellen: eine auf seiner Tonhöhe, und weitere bei der doppelten, dreifachen, vierfachen Frequenz. Partials sagt, wie laut jede davon ist. Das hier sind die erste, die dritte, die fünfte und die siebte, darum klingt es hohl, wie eine Klarinette. (pause 2) Zieh an den Balken, wie an einer Orgel. Phases verschiebt sie in der Zeit. Das sieht man, aber man hört es kaum.' },
	noise: { voice: 'Rauschen ist jede Frequenz auf einmal, darum hat es keine Tonhöhe. Ein wenig davon klingt nach Atem. Die Zahl sagt, wie viel. (pause 2) Es gibt auch ein Knistern, wie Staub auf einer Schallplatte, und density bestimmt, wie viele Knackser.' },
	fm: {
		voice: 'FM: eine Welle verbiegt die Tonhöhe einer anderen, so schnell, dass du kein Vibrato hörst, sondern neue Obertöne. Der Index sagt, wie stark, also wie hell es wird. Das Verhältnis sagt, wo sie liegen. Ganze Zahlen passen zur Note, wie bei einem E-Piano. (pause 2.5) Eins Komma vier passt nicht und klingt wie eine Glocke. (pause 2.5) Und fmdecay lässt die Helligkeit verschwinden, wie bei allem, was man anschlägt.',
		change: ['Eins Komma vier passt'],
	},
	ops: { voice: 'Und du hast acht von diesen Wellen, sie heißen Operatoren. Sie können sich gegenseitig verbiegen, in Ketten. Das Bild zeigt, wie sie verdrahtet sind. Eine Zahl hinter dem Namen sagt, welcher gemeint ist.' },
	wt: {
		voice: 'Eine Wavetable ist ein Stapel aus vielen Wellen. Wt ist die Stelle im Stapel, von null bis eins. Bleibt sie stehen, ist es nur eine Welle mehr. Lebendig wird es, wenn du dich hindurchbewegst: mit einer Hüllkurve bei jeder Note, oder mit einem LFO, die ganze Zeit.',
		turn: 'Wt ist die Stelle',
	},
	warp: {
		voice: 'Warp verbiegt, wie die Welle gelesen wird: manches geht schneller vorbei, manches langsamer. Die Zahl sagt, wie stark. Warpmode ist die Art: fold, mirror, sync, quantize und mehr. Zweiundzwanzig insgesamt.',
		change: ['Die Zahl sagt, wie'],
	},
	bytes: { voice: 'Byte Beat macht Klang aus einer Formel. Das t zählt hoch, tausende Male pro Sekunde, und das Ergebnis ist die Welle. Das Bild sind ihre Bytes, ein Punkt für jedes.' },
	zap: { voice: 'Und ZzFX macht Klänge wie in alten Spielen. Slide biegt die Tonhöhe, pitchJump lässt sie springen, und pitchJumpTime sagt, wann.' },

	samp: {
		voice: 'Samples sind Aufnahmen. Begin und end sagen, welchen Teil du hörst, von null bis eins. Speed ist, wie schnell das Band läuft. (pause 3) Bei doppeltem Tempo ist es eine Oktave höher und halb so lang. (pause 3) Mit einem Minus läuft es rückwärts. Begin und end zählen dann von hinten, also rücken sie mit. (pause 3) Loop wiederholt es. Clip schneidet es auf seinen Schritt zu. Und cut stoppt das vorherige, wie eine offene Hi-Hat, die sich schließt.',
		change: ['Bei doppeltem Tempo ist', 'Mit einem Minus läuft'],
	},
	stre: { voice: 'Speed ändert Tonhöhe und Länge zusammen. Stretch trennt die beiden: es ändert die Tonhöhe und behält die Länge.' },
	chop: { voice: 'LoopAt passt eine Aufnahme an eine Anzahl von Zyklen an, hier zwei, damit ein Break im Takt läuft. Chop schneidet sie in Stücke, hier sechzehn, und jedes ist eine eigene Note. Die Linie zeigt, wo das Sample gerade gelesen wird. Striate schneidet auch, aber die Schritte wechseln sich ab.' },
	slice: { voice: 'Slice schneidet in acht Stücke, und ein Pattern aus Zahlen spielt sie, in jeder Reihenfolge. So sind Jungle und Drum and Bass entstanden. Splice ändert auch das Tempo jedes Stücks, damit es seinen Schritt füllt. Bite macht dasselbe mit Noten.' },
	scrub: { voice: 'Scrub fährt durch das Sample, wie eine Hand auf einer Schallplatte. Jede Zahl ist eine Stelle darin, von null bis eins.' },

	lpf: {
		voice: 'Filter. Die meisten Klänge haben zu viel in sich, und ein Filter nimmt etwas weg. Ein Tiefpass lässt die Tiefen durch und schneidet ab, was über seiner Frequenz liegt, dem Cutoff. Die Kurve zeigt, was übrig bleibt. Bei sechshundert Hertz ist es dunkel. (pause 1.5) Bei dreitausend geht es auf. (pause 2) Q, oder Resonanz, macht eine Spitze an der Kante. Sie pfeift mit den Noten mit, und du kennst sie aus Acid.',
		change: ['Bei dreitausend geht es', 'Q, oder Resonanz, macht'],
	},
	hpf: { voice: 'Ein Hochpass macht das Gegenteil: er nimmt die Tiefen weg. Mach das bei allem außer Bass und Kick, und ein Mix wird klar. Der Bandpass behält nur die Mitte, wie ein Telefon.' },
	fenv: {
		voice: 'Gib dem Filter eine Hüllkurve, und jede Note öffnet ihn und lässt ihn wieder zugehen. Lpenv sagt, wie weit er aufgeht, in Oktaven. Lpdecay, wie schnell er schließt. Eine gezupfte Saite macht das auch: erst hell, dann dunkler. (pause 1.5) Langsamer, und es macht wau. (pause 2) Hochpass und Bandpass haben dasselbe.',
		change: ['Langsamer, und es macht'],
	},
	flfo: { voice: 'Oder ein LFO: eine Welle, zu langsam zum Hören, die etwas anderes bewegt. Lprate sagt, wie schnell sie schwingt, lpdepth, wie weit. Ftype wählt die Art des Filters. Ladder ist der aus den alten Moog-Synthesizern, und mit drive knurrt er.' },
	djf: { voice: 'Der DJ-Filter hat eine Zahl. Bei der Hälfte passiert nichts. Darunter ist er ein Tiefpass. Darüber ein Hochpass.' },
	vowel: { voice: 'Auch ein Mund ist ein Filter. Seine Form lässt manche Frequenzen durch, die Formanten, und daran unterscheiden wir ein A von einem E. Vowel setzt diesen Filter auf jeden Klang.' },

	dist: {
		voice: 'Verzerrung. Drück eine Welle gegen eine Decke, und ihre Spitzen werden flach. Diese Ecken sind neue Obertöne, darum klingt es lauter und heller. Die Kurve zeigt, was hineingeht, gegen das, was herauskommt. Die Zahl sagt, wie fest du drückst. (pause 2) Distortvol holt die Lautstärke wieder herunter.',
		turn: 'Die Zahl sagt, wie',
	},
	fold: { voice: 'Es gibt viele Arten, an die Decke zu stoßen, und jede ist auch eine Funktion. Soft rundet die Spitzen, wie eine Röhre. Hard schneidet sie ab. Diode und asym behandeln oben und unten verschieden. Und fold faltet die Welle zurück, immer wieder, bis sie klingt wie Metall.' },
	shape: { voice: 'Shape ist die einfache Variante. Eine Zahl, von null bis knapp unter eins.' },
	crush: { voice: 'Ein Computer speichert eine Welle als Reihe von Zahlen. Crush nimmt für jede weniger Bits, so bekommt die Welle Treppen. Sechzehn ist sauber, vier ist rau. Coarse nimmt weniger Zahlen pro Sekunde: bei drei behält es eine von dreien.' },
	comp: { voice: 'Ein Kompressor macht leiser, was lauter ist als der Threshold, hier minus zwanzig Dezibel. Die Ratio sagt, wie stark: bei acht zu eins wird aus acht Dezibel zu viel nur eins. Knee rundet die Ecke. Attack und release sagen, wie schnell er zupackt und wie schnell er loslässt. Laut und leise rücken näher zusammen.' },
	trans2: { voice: 'Transient arbeitet am Anfang jedes Klangs. Über null wird der Schlag härter. Unter null wird er weicher.' },
	post: { voice: 'Gain bestimmt den Pegel vor den Effekten, also auch, wie hart sie arbeiten. Postgain ist die Lautstärke danach.' },
	trem: { voice: 'Tremolo bewegt die Lautstärke auf und ab. Tremolosync sagt, wie oft pro Zyklus, tremolodepth, wie tief. Mit einer Rechteckform schaltet es an und aus. Das ist das Gate aus der Trance-Musik.' },
	phas: { voice: 'Ein Phaser mischt eine verschobene Kopie des Klangs dazu. Wo sich die beiden auslöschen, entstehen Löcher im Spektrum, und die Löcher wandern. Die erste Zahl sagt, wie schnell, depth, wie stark.' },

	pan: { voice: 'Raum. Pan setzt einen Klang zwischen links und rechts. Null ist links, eins ist rechts, ein halb ist die Mitte. Mit einem langsamen Sinus wandert er hinüber.' },
	delay: {
		voice: 'Ein Delay spielt den Klang noch einmal, später. Die erste Zahl sagt, wie laut die Wiederholungen sind. Delaytime, wie viele Sekunden dazwischen liegen. Delayfeedback, wie viel davon wieder hineingeht, also wie lange es weitergeht. Vorsicht nahe bei eins: dann hört es kaum noch auf.',
		turn: 'Delayfeedback, wie viel davon',
	},
	room: {
		voice: 'Hall sind tausende Echos, so dicht beieinander, dass du einen Raum hörst. Die erste Zahl sagt, wie viel. Size ist, wie lange er nachklingt. (pause 2) Zehn ist eine Kathedrale. (pause 2.5) Roomlp macht ihn dunkler, wie Vorhänge. Und ir lädt das Echo eines echten Ortes.',
		change: ['Zehn ist eine Kathedrale'],
	},
	orbit: { voice: 'Delay und Hall gehören zu einem Orbit, und alle Parts auf einem Orbit teilen sie sich, wie Leute in einem Raum. Gib einem Part eine andere Orbit-Nummer, und er bekommt seinen eigenen Raum.' },
	duck: { voice: 'Duck macht einen anderen Orbit leiser, sobald dieser Part schlägt. Duckdepth sagt, wie weit, und duckattack, wie viele Sekunden er braucht, um zurückzukommen. Die Kick bekommt ihren Platz, und der Akkord scheint zu atmen. Das ist das Pumpen der Tanzmusik.' },
	bus: { voice: 'Bus schickt den Klang an andere Parts, die ihn benutzen können. Dry bestimmt, wie viel trotzdem direkt hinausgeht. Channels wählt die Ausgänge deines Audio-Interfaces.' },

	sig: {
		voice: 'Fast jede Zahl kann sich bewegen. Schreib ein Signal an ihre Stelle. Ein Sinus schwingt weich, ein Sägezahn steigt und fällt ab, ein Rechteck springt. Range sagt, zwischen welchen Werten, und slow, über wie viele Zyklen. Der Regler zeigt den Bereich und einen Punkt, der mitläuft. (pause 1.5) Perlin schlendert, wie der Wind. (pause 3) Sogar die Maus ist ein Signal.',
		change: ['Perlin schlendert, wie der'],
	},
	slid: {
		voice: 'Oder schreib einen Slider und beweg ihn mit der Hand. Nach seinem Wert kommen der kleinste und der größte. Er ist im Code, auf dem Gerät und auf deinem MIDI-Controller.',
		turn: 'Er ist im Code',
	},
	lfo: { voice: 'LFO ist ein Modulator, den du auf alles setzen kannst. Das c nennt den Wert, den er bewegt, rate ist, wie schnell, und depth, wie weit. Das Gerät zeigt neben seinem Namen, was es bewegt. Ein Signal gibt jeder Note einen Wert. Ein Modulator bewegt sich weiter, während die Note klingt.' },
	envm: { voice: 'Env macht das mit einer Hüllkurve, einmal für jede Note. Das a und das d sind Attack und Decay, in Sekunden. So kann jeder Effekt die Form einer Note haben.' },
	bmod: { voice: 'Und bmod bewegt ihn mit dem Klang eines anderen Parts. Das b ist der Bus, auf den es hört. Hier öffnet die Kick den Filter des Synthesizers.' },
	fx: { voice: 'Strudel hat eine feste Reihenfolge für seine Effekte, und die Reihenfolge zählt. Filter einen Klang und verzerre ihn danach, und er knurrt. Verzerre ihn erst und filter danach, und er wird warm. Mit FX schreibst du deine eigene Reihenfolge, und die Kästen zeigen sie. K baut einen modularen Synthesizer, und worklet führt deinen eigenen Code aus.' },
	dirt: { voice: 'Ein paar Funktionen gehen nur mit SuperDirt, außerhalb des Browsers. Das Gerät sagt es dir.' },

	song: { voice: 'Das waren alle, mehr als dreihundert Funktionen. Jetzt nimm ein paar davon in eine Zeile und lies sie von links nach rechts. Ein Bass, mit einem Rhythmus. Ein Sägezahn, mit all seinen Obertönen. Ein Filter, der einige wegnimmt und langsam aufgeht. Ein Echo, eine Oktave höher. Etwas Verzerrung, und ein Raum.' },
	groove: {
		voice: 'Und ein Beat darunter. Ein Komma spielt Dinge gleichzeitig, jedes in seiner Reihe: die Bassdrum auf jedem Schlag, die Clap auf zwei und vier, die Hi-Hat auf jedem halben Schlag. Einer von fünf Schlägen wird verdoppelt, per Zufall.',
		editor: ['Ein Komma spielt Dinge', 'Einer von fünf Schlägen'],
	},
	bye: { voice: 'Alles hier ist ganz normales Strudel. Zum Lernen nimm eine Zeile, ändere immer nur eine Zahl, und hör hin, was sie macht.' },
};

/** How the German voice says a word that is written as code. English names that are a German word too are written as they sound. */
export const SAY = { as: 'äs', fast: 'fäst', late: 'leyt', ZzFX: 'Z-Z-F-X', Wt: 'W-T', wt: 'W-T', ir: 'I-R', Roomlp: 'Room-L-P', Ftype: 'F-type', Xfade: 'X-fade', bmod: 'B-mod', Rangex: 'Range-X', Euclidish: 'Euclid-ish', FX: 'F-X', bd: 'B-D', sd: 'S-D', hh: 'H-H', Lpenv: 'L-P-env', Lpdecay: 'L-P-decay', Lprate: 'L-P-rate', lpdepth: 'L-P-depth', Pwrate: 'P-W-rate', pwsweep: 'P-W-sweep', Penv: 'P-env', Pdecay: 'P-decay', fmdecay: 'F-M-decay', vibmod: 'vib-mod', Distortvol: 'Distort-vol', Warpmode: 'Warp-mode', Tremolosync: 'Tremolo-sync', tremolodepth: 'tremolo-depth', Delaytime: 'Delay-time', Delayfeedback: 'Delay-feedback', Duckdepth: 'Duck-depth', duckattack: 'duck-attack' };
