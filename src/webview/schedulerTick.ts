// Upstream's scheduler (Cyclist with zyklus, @strudel/core 1.2.6) asks for a wake-up every 100 ms and fills a
// lookahead of 200 ms in 50 ms slots; a wake-up more than about 100 ms late drops a slot. Woken every 25 ms instead,
// it refills the same window more often: nothing is heard earlier or later (the latency of 0.1 s is unchanged), and a
// stall of about 175 ms passes before a slot is lost. Measured: 35-60 ms more lead per note. Passed to StrudelMirror,
// which hands `setInterval` and `clearInterval` to the Cyclist; the period the clock asks for is ignored.

export const SCHEDULER_TICK_MS = 25;

export const schedulerTimers = {
	setInterval: (tick: () => void) => setInterval(tick, SCHEDULER_TICK_MS),
	clearInterval: (id: ReturnType<typeof setInterval>) => clearInterval(id),
};
