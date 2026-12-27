// The functions video in Spanish: the words of each part of script.mjs, which keeps the code, the devices and the gestures.
//
// `voice`: what is said, with its own `(pause 2)`. `change`, `turn`, `editor`: the Spanish words the gestures of the same
// name in script.mjs wait for, in the same order. scripts/functions-build.mjs fails when a part or a word is missing.

export const TITLE = 'Aprende con [str]dltn Live[code]';
export const SUBTITLE = 'Una introducción visual al lenguaje Strudel';

export const TITLES = {
	'00-start': 'Cómo se lee esto',
	'01-time': 'Mover notas en el tiempo',
	'02-rhythm': 'Ritmo',
	'03-copies': 'Copias y ecos',
	'04-cycles': 'De vez en cuando',
	'05-chance': 'Azar',
	'06-numbers': 'Números y armonía',
	'07-picks': 'Elegir patrones',
	'08-synths': 'Construir un sonido',
	'09-samples': 'Tocar samples',
	'10-filters': 'Filtros',
	'11-dirt': 'Distorsión y dinámica',
	'12-space': 'Espacio y rutas',
	'13-motion': 'Movimiento',
	'14-song': 'Todo junto',
};

export const PARTS = {
	hello: { voice: 'Esto es [str]dltn Live[code], un editor que te enseña lo que hace tu código musical. En esta guía lo usamos para entender Strudel, un lenguaje para hacer música con código. Vamos a recorrer todas las funciones que cambian un patrón o un sonido: qué hacen, qué significan sus números, y por qué suena así.' },
	line: {
		voice: 'Una parte es una línea. Empieza con unas notas y un sonido. Luego vienen funciones, cada una después de un punto. Cada una coge lo que tiene delante, lo cambia y lo pasa a la siguiente. Entre paréntesis van sus parámetros, los números con los que juegas. Debajo del código, el Rack enseña la misma línea como una fila de aparatos, de izquierda a derecha, igual que viaja el sonido. (pause 1.5) Cambia un número en el código, y el mando lo sigue. (pause 1.5) Gira el mando, y el código lo sigue.',
		change: ['Cambia un número en'],
		turn: 'Gira el mando, y',
	},
	cycle: {
		voice: 'En Strudel el tiempo se cuenta en ciclos. Un ciclo es una vuelta de un bucle, aquí dos segundos. Aquí están las notas en el piano roll. El tiempo va de izquierda a derecha, y cuanto más arriba, más agudo. Cada bloque es una nota, tan larga como suena. Lo que hay entre las comillas se reparte el ciclo a partes iguales: cuatro notas, un cuarto cada una. (pause 2) Los corchetes meten dos notas en un paso. (pause 2) Los ángulos cogen una por ciclo, así que en el siguiente hay otra nota. (pause 3) Y un asterisco repite una nota dentro de su paso.',
		change: ['Los corchetes meten dos', 'Los ángulos cogen una', 'Y un asterisco repite'],
		editor: ['Aquí están las notas'],
	},
	drums: {
		voice: 'La batería funciona igual. Cada nombre es una grabación corta, un sample: bd es el bombo, sd la caja, hh el charles. En el secuenciador de pasos cada sonido tiene una fila, y un paso encendido es un golpe. El tiempo va otra vez de izquierda a derecha. (pause 2) El Drum Rack tiene un pad para cada sonido de la máquina. Bank elige qué máquina. Esta es una Roland TR nueve cero nueve. (pause 2) Y esta es una ocho cero ocho.',
		change: ['Y esta es una'],
		editor: ['En el secuenciador de', 'El Drum Rack tiene'],
	},

	fast: {
		voice: 'Funciones para el tiempo. Fast acelera el patrón. Su número es un factor: dos significa dos veces en cada ciclo. Las notas mantienen su altura, solo llegan antes. (pause 2) Con cuatro se convierte en una cascada. (pause 2) Por debajo de uno, va más lento. (pause 2) Slow es lo mismo, pero al revés. (pause 2) Hurry también acelera los samples, y esos sí que suenan más agudos.',
		change: ['Con cuatro se convierte', 'Por debajo de uno', 'Slow es lo mismo', 'Hurry también acelera los'],
	},
	rev: { voice: 'Rev toca el ciclo del revés. Cada cable del dibujo va desde donde estaba una nota hasta donde suena ahora. La nota en sí sigue sonando hacia delante.' },
	palin: { voice: 'Palindrome lo hace un ciclo sí y otro no: de ida, y de vuelta.' },
	iter: {
		voice: 'Iter corta el ciclo en partes, aquí cuatro, y cada vez empieza una parte más tarde. Después de cuatro ciclos estás otra vez en casa. (pause 5) IterBack va en la otra dirección. (pause 4) Shuffle toca las partes en orden aleatorio, cada una una sola vez. (pause 3) Scramble también las elige al azar, pero puede repetir.',
		change: ['IterBack va en la', 'Shuffle toca las partes', 'Scramble también las elige'],
	},
	late: {
		voice: 'Late lo retrasa todo una parte del ciclo. Un octavo de ciclo es aquí medio pulso. (pause 2) Early lo mueve hacia el otro lado, así que llega antes. (pause 2) Contra las otras partes, un desplazamiento minúsculo es lo que llamamos feeling: un poco tarde se recuesta, un poco pronto empuja.',
		change: ['Early lo mueve hacia', 'un poco tarde se', 'un poco pronto empuja'],
	},
	press: {
		voice: 'Press toca cada nota en la segunda mitad de su paso. Eso es el contratiempo. (pause 2) Con pressBy dices cuánto. Aquí, un cuarto del paso. (pause 2) Brak comprime un ciclo de cada dos y lo mueve, y sale un ritmo roto.',
		change: ['Con pressBy dices cuánto', 'Brak comprime un ciclo'],
	},
	zoom: {
		voice: 'Zoom toca solo una parte del ciclo, estirada hasta llenarlo. Los dos números son dónde empieza y dónde acaba: un cuarto, y tres cuartos. (pause 2) Compress hace lo contrario. Mete el ciclo entero en esa parte, y deja silencio alrededor. (pause 2) Linger repite el primer trozo hasta que se acaba el ciclo. Aquí, el primer cuarto. (pause 2) Ribbon saca un bucle de un patrón largo. Le dices dónde empieza, y cuánto dura.',
		change: ['Compress hace lo contrario', 'Linger repite el primer', 'Ribbon saca un bucle'],
	},
	inside: {
		voice: 'Inside aplica una función sobre un ciclo más corto. Aquí, rev le da la vuelta a cada mitad por separado. (pause 2) Outside hace lo mismo sobre varios ciclos. (pause 2) Within cambia solo una parte del ciclo, entre dos momentos que tú le das. Aquí, la primera mitad suena una octava más arriba.',
		change: ['Outside hace lo mismo', 'Within cambia solo una'],
	},
	rep: { voice: 'RepeatCycles toca cada ciclo otra vez antes del siguiente. Aquí, dos veces. La melodía dura el doble, pero la velocidad no cambia.' },
	steps: {
		voice: 'Algunas funciones cuentan en pasos, no en ciclos. Take se queda con los primeros, aquí dos. (pause 2) Drop los quita. (pause 2) Shrink lo repite una y otra vez, cada vez con un paso menos. (pause 2) Grow lo hace con un paso más cada vez. (pause 2) Pace dice cuántos pasos entran en un ciclo, así la velocidad es siempre la misma, sean los que sean.',
		change: ['Drop los quita', 'Shrink lo repite una', 'Grow lo hace con', 'Pace dice cuántos pasos'],
	},

	euclid: {
		voice: 'Ritmo. Euclid recibe dos números: cuántos golpes, y en cuántos pasos. Luego los reparte de la forma más igual que puede. Tres en ocho es el tresillo, el corazón de mucha música latina. (pause 2) Cinco en ocho, y se vuelve más denso. (pause 2) EuclidRot recibe un tercer número, que gira el reloj, así que el ritmo empieza en otro sitio. (pause 1.5) También se puede escribir en corto, entre paréntesis detrás del nombre. En el secuenciador de pasos ves en qué pasos cae.',
		change: ['Cinco en ocho, y', 'EuclidRot recibe un tercer', 'También se puede escribir'],
		editor: ['En el secuenciador de'],
	},
	eish: {
		voice: 'Euclidish se desliza entre dos formas de colocar los golpes. Su tercer número es cuánto. En cero, caen en los pasos, como en euclid. (pause 2) En uno, están todos a la misma distancia, y fuera de los pasos. (pause 2) En algún punto intermedio, tiene groove.',
		change: ['En cero, caen en', 'En uno, están todos', 'En algún punto intermedio'],
	},
	beat: {
		voice: 'Beat pone un golpe en los pasos que le dices, de dieciséis. Se cuenta desde cero. (pause 2) Morph pasa de un ritmo a otro, con un número de cero a uno. Aquí está justo a la mitad.',
		change: ['Morph pasa de un'],
	},
	struct: { voice: 'Struct le da un ritmo a las notas. Una te es un golpe, y una virgulilla es silencio. La altura viene de la izquierda, el tiempo viene de struct.' },
	mask: { voice: 'Mask es una puerta. Donde hay un uno, el patrón pasa. Donde hay un cero, hay silencio.' },
	swing: {
		voice: 'SwingBy retrasa un golpe de cada dos. El primer número dice cuánto. El segundo, en cuántas rodajas se corta el ciclo. Un tercio es el swing clásico del jazz. (pause 2) Con cero, vuelve a ser recto. (pause 2) Y swing es la forma corta de escribir ese tercio.',
		change: ['Con cero, vuelve a', 'Y swing es la'],
	},
	segm: {
		voice: 'Segment coge algo continuo, y lo lee unas cuantas veces por ciclo. Aquí, una onda senoidal se convierte en ocho notas. (pause 2) Con dieciséis, la curva se vuelve más fina.',
		change: ['Con dieciséis, la curva'],
	},

	ply: {
		voice: 'Funciones que hacen copias. Ply repite cada golpe dentro de su propio paso. Dos convierte cada golpe en uno doble. (pause 1.5) Ocho hace un redoble. Cuanto más juntos están los golpes, más se funden en un solo sonido. (pause 1.5) PlyWith cambia cada repetición un poco más. Aquí, cada una es más aguda.',
		change: ['Ocho hace un redoble', 'PlyWith cambia cada repetición'],
	},
	off: { voice: 'Off recibe un tiempo y una función. Toca una copia ese tiempo más tarde, y la función cambia la copia. Aquí, un octavo de ciclo más tarde, y doce semitonos más arriba. Eso es una octava: el doble de frecuencia. La melodía se responde a sí misma.' },
	super: {
		voice: 'Superimpose pone una copia cambiada encima, al mismo tiempo. Siete semitonos más arriba es una quinta, el sonido de un power chord. (pause 2) Layer hace lo mismo, pero quita el original.',
		change: ['Layer hace lo mismo'],
	},
	echo: {
		voice: 'Echo repite un sonido, cada vez más flojo. El primer número es cuántas veces. El segundo, el tiempo entre ellas. El tercero, cuánto volumen queda cada vez: cero coma seis es el sesenta por ciento. Esto no es un efecto de audio, son notas de verdad. Sube la cantidad, y las ves.',
		turn: 'Sube la cantidad, y',
	},
	jux: {
		voice: 'Jux toca la parte a la izquierda, y la parte cambiada a la derecha. Dos oídos que oyen algo distinto: eso es lo que hace que un sonido sea ancho. (pause 2.5) JuxBy recibe antes un número, que es lo ancho que suena. Uno es del todo, y esto es la mitad.',
		change: ['JuxBy recibe antes un'],
	},

	every: {
		voice: 'Every recibe un número de ciclos, y qué hacer entonces. Cada cuatro ciclos, este va al revés. (pause 4) FirstOf es otro nombre para lo mismo: cambia el primero de los cuatro. (pause 4) LastOf cambia el último.',
		change: ['FirstOf es otro nombre', 'LastOf cambia el último'],
	},
	when: { voice: 'When recibe un patrón de ceros y unos. Donde hay un uno, se hace el cambio. Aquí, en uno de cada tres ciclos.' },
	chunk: { voice: 'Chunk corta el ciclo en partes, y cambia una cada vez. En el siguiente ciclo, la siguiente parte. Con cuatro, el golpe doble se pasea por el ritmo.' },
	somec: {
		voice: 'SomeCycles tira una moneda en cada ciclo. (pause 4) SomeCyclesBy recibe la probabilidad, de cero a uno. Aquí, ocho de cada diez.',
		change: ['SomeCyclesBy recibe la probabilidad'],
	},
	reset: {
		voice: 'Restart empieza el patrón de nuevo, cada vez que otro patrón da un golpe. Vuelve al primer ciclo de todos. (pause 3) Reset vuelve al principio del ciclo que está sonando.',
		change: ['Reset vuelve al principio'],
	},

	degr: {
		voice: 'Azar. DegradeBy tira notas al azar. El número es la probabilidad, de cero a uno. Con cero coma cuatro, faltan cuatro de cada diez. (pause 2) Con cero coma ocho, solo sobreviven unas pocas.',
		change: ['Con cero coma ocho'],
	},
	some: {
		voice: 'SometimesBy cambia notas en vez de quitarlas. Primero va la probabilidad, luego qué hacer. Aquí, tres de cada diez charles suenan al doble de velocidad, o sea, una octava más arriba. (pause 2) Hay nombres para probabilidades fijas. Sometimes es la mitad de las veces. (pause 2) Often es tres de cada cuatro. (pause 2) Rarely, una de cada cuatro. (pause 2) AlmostAlways, nueve de cada diez. (pause 2) Y almostNever, una de cada diez.',
		change: ['Sometimes es la mitad', 'Often es tres de', 'Rarely, una de cada', 'AlmostAlways, nueve de cada', 'Y almostNever, una de'],
	},
	seed: {
		voice: 'Los dados no son aleatorios de verdad. La misma canción saca siempre los mismos números, así que mañana suena igual. Seed te da otra serie de tiradas. (pause 1.5) Prueba unas cuantas, y quédate con la que te guste.',
		change: ['Prueba unas cuantas, y'],
	},

	scale: {
		voice: 'Las notas pueden ser números. Scale les da un significado: la tónica, y el tipo de escala. Cero es la tónica, uno la siguiente nota hacia arriba. Así, cualquier número que escribas está en la tonalidad. En el piano roll, las filas son las notas de la escala. (pause 2) Los mismos números en do mayor. (pause 2)',
		change: ['Los mismos números en'],
		editor: ['En el piano roll,'],
	},
	add: {
		voice: 'Y con números se puede calcular. Add sube la melodía: primero nada, luego un grado de la escala, luego dos, luego tres. La línea gris es antes, la de color es después. (pause 3) Sub la baja. (pause 3) Mul multiplica: por dos, los saltos son el doble de grandes. (pause 2) Div divide. (pause 2) Eso puede dejar decimales. Round coge el entero más cercano, floor el de abajo, y ceil el de arriba.',
		change: ['Sub la baja', 'Mul multiplica: por dos', 'Div divide', 'Round coge el entero', 'floor el de abajo', 'ceil el de arriba'],
	},
	range: {
		voice: 'Una señal como un seno va de cero a uno. Range la estira hasta los números que necesitas, desde uno bajo hasta uno alto. Aquí son los grados de una escala, de cero a nueve. (pause 2) Rangex lo hace para frecuencias, porque nuestros oídos oyen la altura como por dos, y no como más algo.',
		change: ['Rangex lo hace para'],
	},
	trans: {
		voice: 'Transpose mueve las notas por semitonos, el paso más pequeño de un piano. Doce son una octava. Cinco y siete son la cuarta y la quinta, los parientes más cercanos de una nota. (pause 3) ScaleTranspose se mueve por los grados de la escala, así que nada se sale de la tonalidad.',
		change: ['ScaleTranspose se mueve por'],
	},
	chord: {
		voice: 'Chord recibe nombres de acordes. Un acorde son unas cuantas notas cuyas frecuencias encajan. Voicing decide en qué octava va cada nota, para que la mano se mueva lo menos posible de un acorde al siguiente. (pause 4) RootNotes te da el bajo.',
		change: ['RootNotes te da el'],
	},
	arp: { voice: 'Arp toca un acorde nota a nota. Los números dicen qué nota, contando desde cero, y en qué orden.' },

	pick: { voice: 'Pick elige de una lista de patrones. Los números dicen cuál, contando desde cero. Así es como una canción tiene sus secciones: estrofa, estribillo, estrofa. La fila de arriba enseña cuál está sonando.' },
	pickr: {
		voice: 'PickRestart empieza el patrón elegido desde el principio cada vez. Los nombres sirven igual que los números. Y la arroba hace un paso más largo: la a dura dos ciclos, la b uno. (pause 4) Inhabit mete el patrón entero en el paso.',
		change: ['Inhabit mete el patrón'],
	},
	filt: {
		voice: 'Filter se queda con los eventos que pasan tu prueba. En Strudel todo es un evento: un momento, y un puñado de valores. Aquí nos quedamos con los que no suenan a charles. (pause 2) Hush silencia la parte.',
		change: ['Hush silencia la parte'],
	},
	fade: {
		voice: 'Xfade mezcla de un patrón a otro. En cero oyes el primero, en uno el segundo, y a la mitad, los dos. (pause 5) Y as escribe varios controles desde un solo texto. Aquí, cada nota, y cuánto dura.',
		change: ['Y as escribe varios'],
	},

	wave: {
		voice: 'Ahora, el sonido en sí. El sonido es aire que se mueve de un lado a otro. Cuántas veces por segundo es su altura. La forma de ese movimiento es su timbre. Un seno es el más simple: una sola frecuencia. (pause 2) Un triángulo añade unas cuantas por encima, flojitas. (pause 2) Una onda cuadrada tiene una de cada dos, y suena hueca. (pause 2) Y un diente de sierra las tiene todas: brillante, y un buen comienzo para casi todo. Las barras debajo de la onda son esas frecuencias, los armónicos.',
		change: ['Un triángulo añade unas', 'Una onda cuadrada tiene', 'Y un diente de'],
	},
	env: {
		voice: 'Una nota no está solo encendida o apagada. Tiene una forma en el tiempo, y tu oído reconoce un instrumento por ella. Eso es la envolvente. Attack es cuántos segundos tarda en subir. Decay, en bajar hasta el nivel de sustain, donde se queda mientras se mantiene la nota. Release es cuánto sigue sonando después. (pause 1.5) Un ataque largo, y suena como un arco sobre una cuerda. (pause 3) Sin sustain, es una cuerda pulsada. (pause 2.5) Gain y velocity dicen lo fuerte que suena todo.',
		change: ['Un ataque largo, y', 'Sin sustain, es una'],
	},
	uni: {
		voice: 'Unison toca varias copias de la onda a la vez. Detune las desafina un poquito entre ellas. Se van y vuelven a juntarse, y ese batido es lo que suena grande. Spread las reparte de izquierda a derecha. (pause 2) Una sola voz es delgada. (pause 2.5) Siete son una pared.',
		change: ['Una sola voz es', 'Siete son una pared'],
	},
	pw: {
		voice: 'Una onda de pulso está arriba una parte de su vuelta, y abajo el resto. Esa parte es el ancho del pulso. A la mitad, es una onda cuadrada. Cuanto más estrecho, más fino y nasal suena, porque cambian los armónicos. Pwrate y pwsweep lo mueven despacio.',
		turn: 'Cuanto más estrecho, más',
	},
	vib: {
		voice: 'Vibrato dobla la altura arriba y abajo, como hace un cantante. Vib es cuántas veces por segundo, vibmod cuánto, en semitonos. Cinco veces por segundo, medio semitono, suena natural. (pause 2.5) Con doce, es una sirena.',
		change: ['Con doce, es una'],
	},
	penv: {
		voice: 'Una envolvente de altura empieza la nota en otro sitio, y la deja caer hasta el suyo. Penv es cuánto, en semitonos. Pdecay, cuántos segundos tarda. Este seno cae dos octavas en un parpadeo, y un bombo no es más que eso. (pause 2) Hazlo más lento, y es un láser.',
		change: ['Hazlo más lento, y'],
	},
	part: { voice: 'Todo tono es una pila de senos: uno en su altura, y otros al doble, al triple y al cuádruple de esa frecuencia. Partials dice lo fuerte que suena cada uno. Estos son el primero, el tercero, el quinto y el séptimo, por eso suena hueco, como un clarinete. (pause 2) Arrastra las barras, como en un órgano. Phases los desplaza en el tiempo, y eso se ve, pero casi no se oye.' },
	noise: {
		voice: 'El ruido son todas las frecuencias a la vez, por eso no tiene altura. Un poco de ruido añade aire. El número es cuánto. (pause 2) También hay un crepitar, como el polvo en un vinilo, y density dice cuántos chasquidos.',
		change: ['También hay un crepitar'],
	},
	fm: {
		voice: 'FM: una onda dobla la altura de otra, tan rápido que no oyes un vibrato, sino armónicos nuevos. El índice dice cuánto, o sea, lo brillante que se vuelve. La proporción dice dónde caen. Los números enteros encajan con la nota, como en un piano eléctrico. (pause 2.5) Uno coma cuatro no encaja, y suena como una campana. (pause 2.5) Y fmdecay deja que el brillo se apague, como en todo lo que se golpea.',
		change: ['Uno coma cuatro no'],
	},
	ops: { voice: 'Y tienes ocho de estas ondas, que se llaman operadores. Pueden doblarse entre ellas, en cadena. El dibujo enseña cómo están conectadas. Un número detrás del nombre dice cuál es.' },
	wt: {
		voice: 'Una tabla de ondas es una pila de muchas ondas. Wt es la posición en la pila, de cero a uno. Si se queda quieta, es una onda más. La vida viene de moverse por ella: con una envolvente en cada nota, o con un LFO, todo el tiempo.',
		turn: 'Wt es la posición',
	},
	warp: {
		voice: 'Warp deforma la manera de leer la onda: una parte pasa más rápido, otra más despacio. El número es con cuánta fuerza. Warpmode es la manera: fold, mirror, sync, quantize, y más. Veintidós en total.',
		change: ['El número es con'],
	},
	bytes: { voice: 'Byte beat hace sonido con una fórmula. La te va contando, miles de veces por segundo, y el resultado es la onda. El dibujo son sus bytes, un punto cada uno.' },
	zap: { voice: 'Y ZzFX hace los sonidos de los juegos antiguos. Slide dobla la altura, pitchJump la hace saltar, y pitchJumpTime dice cuándo.' },

	samp: {
		voice: 'Los samples son grabaciones. Begin y end dicen qué trozo oyes, de cero a uno. Speed es lo rápido que va la cinta. (pause 3) Al doble de velocidad, suena una octava más arriba, y dura la mitad. (pause 3) Con un menos, va al revés. Begin y end cuentan entonces desde el final, así que también se mueven. (pause 3) Loop lo repite. (pause 3) Clip lo recorta a su paso. (pause 3) Y cut corta el anterior, como un charles abierto que se cierra.',
		change: ['Al doble de velocidad', 'Con un menos, va', 'Loop lo repite', 'Clip lo recorta a', 'Y cut corta el'],
	},
	stre: { voice: 'Speed cambia la altura y la duración a la vez. Stretch las separa: cambia la altura, y mantiene la duración.' },
	chop: {
		voice: 'LoopAt ajusta una grabación a un número de ciclos, aquí dos, para que un break vaya a tiempo. Chop lo corta en trozos, aquí dieciséis, y cada uno es una nota propia. La línea es por dónde se lee el sample a lo largo del tiempo. (pause 3) Striate también corta, pero los pasos se turnan.',
		change: ['Striate también corta, pero'],
	},
	slice: {
		voice: 'Slice lo corta en ocho, y un patrón de números toca los trozos, en cualquier orden. Así se hicieron el jungle y el drum and bass. (pause 3) Splice cambia además la velocidad de cada trozo, para que llene su paso. (pause 3) Bite hace lo mismo con notas.',
		change: ['Splice cambia además la', 'Bite hace lo mismo'],
	},
	scrub: { voice: 'Scrub se mueve por el sample, como una mano sobre un vinilo. Cada número es un punto de la grabación, de cero a uno.' },

	lpf: {
		voice: 'Filtros. A la mayoría de los sonidos les sobra algo, y un filtro se lo quita. Un paso bajo deja pasar los graves, y corta lo que está por encima de su frecuencia, la frecuencia de corte. La curva enseña lo que queda. A seiscientos hercios es oscuro. (pause 1.5) A tres mil, se abre. (pause 2) La Q, o resonancia, hace un pico en el borde. Silba con las notas, y la conoces del acid.',
		change: ['A tres mil, se', 'La Q, o resonancia,', 'y la conoces del'],
	},
	hpf: {
		voice: 'Un paso alto hace lo contrario: quita los graves. Hazlo con todo menos el bajo y el bombo, y la mezcla se aclara. (pause 2) El paso banda deja solo el centro, como un teléfono.',
		change: ['El paso banda deja'],
	},
	fenv: {
		voice: 'Dale una envolvente al filtro, y cada nota lo abre y deja que se cierre. Lpenv es cuánto se abre, en octavas. Lpdecay, lo rápido que se cierra. Una cuerda pulsada también lo hace: primero brillante, luego más oscura. (pause 1.5) Con un decay más largo, se cierra despacio, como una boca que dice guau. (pause 2) El paso alto y el paso banda tienen lo mismo.',
		change: ['Con un decay más largo,'],
	},
	flfo: { voice: 'O un LFO: una onda demasiado lenta para oírla, que mueve otra cosa. Lprate es lo rápido que oscila, lpdepth, cuánto. Ftype elige el tipo de filtro. Ladder es el de los viejos sintetizadores Moog, y con drive, gruñe.', change: ['y con drive, gruñe'] },
	djf: {
		voice: 'El filtro de DJ tiene un solo número. A la mitad, no pasa nada. (pause 2) Por debajo, es un paso bajo. (pause 3) Por encima, un paso alto.',
		change: ['Por debajo, es un', 'Por encima, un paso'],
	},
	vowel: { voice: 'Una boca también es un filtro. Su forma deja pasar algunas frecuencias, los formantes, y así distinguimos una a de una e. Vowel le pone ese filtro a cualquier sonido.' },

	dist: {
		voice: 'Distorsión. Empuja una onda contra un techo, y sus picos se aplanan. Esas esquinas son armónicos nuevos, por eso suena más fuerte, y más brillante. La curva es lo que entra, frente a lo que sale. El número es cuánto empujas. (pause 2) Distortvol vuelve a bajar el volumen.',
		turn: 'El número es cuánto',
	},
	fold: {
		voice: 'Hay muchas formas de chocar con el techo, y cada una es también una función. Soft redondea los picos, como una válvula. (pause 2) Hard los corta. (pause 2) Diode trata distinto lo de arriba y lo de abajo. (pause 2) Asym también, con otra curva. (pause 2) Y fold dobla la onda hacia dentro, una y otra vez, hasta que suena a metal.',
		change: ['Hard los corta', 'Diode trata distinto lo', 'Asym también, con otra', 'Y fold dobla la'],
	},
	shape: { voice: 'Shape es la sencilla. Un número, de cero a casi uno.' },
	crush: {
		voice: 'Un ordenador guarda una onda como una fila de números. Crush usa menos bits para cada uno, y a la onda le salen escalones. Con dieciséis, es limpio. (pause 2) Con cuatro, es áspero. (pause 2) Coarse usa menos números por segundo: con tres, se queda con uno de cada tres.',
		change: ['Con cuatro, es áspero', 'Coarse usa menos números'],
	},
	comp: { voice: 'Un compresor baja lo que pasa del umbral, aquí menos veinte decibelios. La ratio es cuánto: con ocho a uno, ocho decibelios de más se quedan en uno. Knee redondea la esquina. Attack y release son lo rápido que agarra, y lo rápido que suelta. Lo fuerte y lo flojo se acercan.' },
	trans2: {
		voice: 'Transient trabaja en el principio de cada sonido. Por encima de cero, el golpe es más duro. (pause 2.5) Por debajo, es más blando.',
		change: ['Por debajo, es más'],
	},
	post: { voice: 'Gain pone el nivel antes de los efectos, así que también cambia lo fuerte que trabajan. Postgain es el volumen después.' },
	trem: { voice: 'Tremolo mueve el volumen arriba y abajo. Tremolosync es cuántas veces por ciclo, tremolodepth, con qué profundidad. Con una forma cuadrada, se enciende y se apaga. Ese es el gate de la música trance.', change: ['Ese es el gate'] },
	phas: { voice: 'Un phaser le suma al sonido una copia desplazada de sí mismo. Donde las dos se anulan, hay agujeros en el espectro, y los agujeros se mueven. El primer número es la velocidad, depth, la fuerza.' },

	pan: { voice: 'Espacio. Pan coloca un sonido entre la izquierda y la derecha. Cero es izquierda, uno es derecha, un medio es el centro. Con un seno lento, va caminando de un lado a otro.' },
	delay: {
		voice: 'Un delay toca el sonido otra vez, más tarde. El primer número es lo fuerte que suenan las repeticiones. Delaytime, cuántos segundos hay entre ellas. Delayfeedback, cuánto de cada una vuelve a entrar, o sea, cuánto sigue. Cuidado cerca de uno: casi no para.',
		turn: 'Delayfeedback, cuánto de cada',
	},
	room: {
		voice: 'La reverberación son miles de ecos, tan juntos que oyes una habitación. El primer número es cuánta. Size es cuánto tiempo resuena. (pause 2) Diez es una catedral. (pause 2.5) Roomlp la hace más oscura, como hacen las cortinas. Con ir cargas el eco de un lugar real.',
		change: ['Diez es una catedral'],
	},
	orbit: { voice: 'El delay y la reverberación pertenecen a una órbita, y todas las partes de una órbita los comparten, como gente en una misma habitación. Dale a una parte otro número de órbita, y tiene su propia habitación.' },
	duck: { voice: 'Duck baja otra órbita cada vez que esta parte golpea. Duckdepth es cuánto, y duckattack cuántos segundos tarda en volver. El bombo tiene su espacio, y el acorde parece respirar. Ese es el bombeo de la música de baile.' },
	bus: { voice: 'Bus manda el sonido a otras partes, para que lo usen. Dry dice cuánto sale directo de todas formas. Channels elige las salidas de tu interfaz de audio.' },

	sig: {
		voice: 'Casi cualquier número puede moverse. Escribe una señal en su lugar. Un seno oscila suavemente. (pause 3) Un diente de sierra sube y cae. (pause 3) Una onda cuadrada salta. (pause 2) Range dice entre qué valores, y slow, en cuántos ciclos. El mando enseña el rango, y un punto que lo sigue. (pause 1.5) Perlin pasea, como el viento. (pause 3) Hasta el ratón es una señal.',
		change: ['Un diente de sierra', 'Una onda cuadrada salta', 'Range dice entre qué', 'Perlin pasea, como el', 'Hasta el ratón es'],
	},
	slid: {
		voice: 'O escribe un slider, y muévelo a mano. Después de su valor van el más bajo y el más alto. Está en el código, en el aparato, y en tu controlador MIDI.',
		turn: 'Está en el código',
	},
	lfo: { voice: 'LFO es un modulador que puedes poner en cualquier cosa. La ce dice qué control mueve, rate es la velocidad, y depth, cuánto. El aparato dice lo que mueve, al lado de su nombre. Una señal le da un valor a cada nota. Un modulador sigue moviéndose mientras suena la nota.' },
	envm: { voice: 'Env lo hace con una envolvente, una vez por nota. La a y la de son attack y decay, en segundos. Así, cualquier efecto puede tener la forma de una nota.' },
	bmod: { voice: 'Y bmod lo mueve con el sonido de otra parte. La be es el bus que escucha. Aquí, el bombo abre el filtro del sintetizador.' },
	fx: {
		voice: 'Strudel tiene un orden fijo para sus efectos, y el orden importa. Filtra un sonido y luego distorsiónalo, y gruñe. (pause 3) Distorsiónalo primero y filtra después, y se vuelve cálido. (pause 3) Con FX escribes tu propio orden, y las cajas lo enseñan. K construye un sintetizador modular, y worklet ejecuta tu propio código.',
		change: ['Distorsiónalo primero y filtra', 'Con FX escribes tu'],
	},
	dirt: { voice: 'Unas pocas funciones solo van con SuperDirt, fuera del navegador. El aparato te lo dice.' },

	song: { voice: 'Esas eran todas, más de trescientas funciones. Ahora pon unas pocas en una línea, y léela de izquierda a derecha. Un bajo, con un ritmo. Un diente de sierra, con todos sus armónicos. Un filtro que quita unos cuantos, y se abre despacio. Un eco, una octava más arriba. Un poco de distorsión, y una habitación.' },
	groove: {
		voice: 'Y un ritmo debajo. Una coma toca cosas al mismo tiempo, una fila para cada una: el bombo en cada pulso, la palmada en el dos y el cuatro, el charles cada medio pulso. Uno de cada cinco golpes se dobla, al azar.',
		editor: ['Una coma toca cosas', 'Uno de cada cinco'],
	},
	bye: { voice: 'Todo lo que hay aquí es Strudel normal y corriente. Para aprenderlo, coge una línea, cambia un número cada vez, y escucha lo que hace.' },
};

/** How the Spanish voice says a word that is written as code. English names that read as a Spanish word are written as they sound; the voice reads some hyphens out loud, "guion". */
export const SAY = { DegradeBy: 'Degreid bai', EuclidRot: 'Euclid rot', PickRestart: 'Pick restart', SomeCyclesBy: 'Some cycles bai', Jux: 'Yaks', JuxBy: 'Yaks bai', late: 'leit', Late: 'Leit', Take: 'Teik', Pace: 'Peis', Size: 'Sais', Range: 'Reinch', Rangex: 'Reinch equis', Slide: 'Slaid', Slice: 'Slais', Splice: 'Splais', Bite: 'Bait', Ply: 'Plai', PlyWith: 'Plai with', Seed: 'Sid', Shape: 'Sheip', Coarse: 'Cors', Dry: 'Drai', drive: 'draiv', rate: 'reit', Scale: 'Skeil', Spread: 'Spred', Release: 'Rilís', release: 'rilís', Decay: 'Dikéi', decay: 'dikéi', bd: 'be de', sd: 'ese de', hh: 'hache hache', ZzFX: 'zeta zeta efe equis', Wt: 'Uve doble te', FX: 'efe equis', ir: 'i erre', Roomlp: 'Room ele pe', Ftype: 'Efe type', Xfade: 'Cross fade', bmod: 'be mod', Euclidish: 'Euclid-ish', Lpenv: 'Ele pe env', Lpdecay: 'Ele pe dikéi', Lprate: 'Ele pe reit', lpdepth: 'ele pe depth', Pwrate: 'Pe uve doble reit', pwsweep: 'pe uve doble sweep', Penv: 'Pe env', Pdecay: 'Pe dikéi', fmdecay: 'efe eme dikéi', vibmod: 'vib mod', Distortvol: 'Distort vol', Warpmode: 'Warp mode', Tremolosync: 'Trémolo sync', tremolodepth: 'trémolo depth', Tremolo: 'Trémolo', Delaytime: 'Delay time', Delayfeedback: 'Delay feedback', Duckdepth: 'Duck depth', duckattack: 'duck attack', Postgain: 'Post gain', LFO: 'ele efe o', FM: 'efe eme' };
