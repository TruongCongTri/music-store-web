/*
 * Turns a wheel into steps: one disc at a time. A mouse wheel sends a tick per notch, a trackpad a long tail of
 * ever smaller ones after the fingers have lifted, and both should move the shelf by one disc per gesture, with
 * another for a second flick or for a scroll that is kept up. So the stream is read as a loudness that decays
 * (`envelope`): a step is taken once enough has come in, and the next only after a pause, a fresh notch, a new
 * surge above the tail, or a sustained push.
 */

const WHEEL = {
  /** Below this an event is noise. */
  noiseFloor: 0.3,
  /** How much must come in before a step. */
  stepThreshold: 6,
  eventCap: 24,
  /** How fast the remembered loudness dies away, in ms. */
  envelopeTau: 550,
  riseFactor: 1.2,
  /** A notch of a mouse wheel: an event on its own, this long after the last. */
  tickGap: 34,
  tickRatio: 1,
  pauseGap: 130,
  /** Silence for this long ends the gesture. */
  idleReset: 150,
  minStepTick: 90,
  minStepFlick: 190,
  /** A scroll held this long takes another step. */
  sustainDelay: 480,
  sustainRatio: 0.8,
} as const;

export interface WheelSteps {
  /** Feed it every wheel event's distance (pixels, signed). */
  onWheel(delta: number): void;
  reset(): void;
  dispose(): void;
}

/** `step` is called with 1 or -1 for each step taken. */
export function wheelSteps(step: (way: 1 | -1) => void): WheelSteps {
  let open = true;
  let surging = false;
  let sum = 0;
  let way = 0;
  let envelope = 0;
  let peak = 0;
  let events = 0;
  let steppedAt = 0;
  let lastAt = -1;
  let timer = 0;

  const clear = () => {
    open = true;
    surging = false;
    sum = 0;
    way = 0;
    envelope = 0;
    peak = 0;
    events = 0;
    steppedAt = 0;
    lastAt = -1;
  };

  return {
    onWheel(delta) {
      const size = Math.abs(delta);
      const now = performance.now();
      const gap = lastAt < 0 ? Infinity : now - lastAt;
      lastAt = now;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = 0;
        clear();
      }, WHEEL.idleReset);

      const faded = gap === Infinity ? 0 : envelope * Math.exp(-gap / WHEEL.envelopeTau);
      if (size < WHEEL.noiseFloor) {
        envelope = faded;
        return;
      }
      const rising = size > faded * WHEEL.riseFactor;
      envelope = Math.max(size, faded);

      if (!open) {
        // A step was just taken: is this the same gesture's tail, or reason for another?
        events += 1;
        peak = Math.max(peak, size);
        const since = now - steppedAt;
        const paused = gap >= WHEEL.pauseGap;
        const notch = gap >= WHEEL.tickGap && events <= 2 && since >= WHEEL.minStepTick && size >= peak * WHEEL.tickRatio;
        const flick = rising && since >= WHEEL.minStepFlick;
        const sustained = since >= WHEEL.sustainDelay && envelope >= peak * WHEEL.sustainRatio;
        if (!(paused || notch || flick || sustained)) return;
        open = true;
        sum = 0;
        way = 0;
        // A flick over a tail counts only by what it adds to the tail.
        surging = !(paused || notch || sustained);
      }

      const direction = delta > 0 ? 1 : -1;
      if (direction !== way) {
        sum = 0;
        way = direction;
      }
      sum += Math.min(surging ? Math.max(0, size - faded) : size, WHEEL.eventCap);
      if (sum < WHEEL.stepThreshold) return;
      open = false;
      surging = false;
      sum = 0;
      steppedAt = now;
      events = 0;
      peak = size;
      step(direction);
    },
    reset() {
      window.clearTimeout(timer);
      timer = 0;
      clear();
    },
    dispose() {
      window.clearTimeout(timer);
    },
  };
}

/** A wheel event's distance in pixels along whichever way it mostly goes: sideways counts when it clearly leads. */
export function wheelDistance(e: WheelEvent): { delta: number; sideways: boolean } {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? null : 1;
  const x = e.deltaX * (unit ?? window.innerWidth);
  const y = e.deltaY * (unit ?? window.innerHeight);
  const sideways = Math.abs(x) > Math.abs(y) * 1.25;
  return { delta: sideways ? x : y, sideways };
}
