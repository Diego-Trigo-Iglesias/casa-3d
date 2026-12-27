/** Milliseconds per frame that feel smooth while moving. */
const SMOOTH_FRAME = 22;
const MIN_PREVIEW_SCALE = 0.4;
/** Longest wait for the final image, in milliseconds. Slower graphics cards draw it with fewer pixels. */
const STILL_BUDGET = 4000;
const MIN_STILL_SCALE = 0.6;
/** Samples per frame at most. */
const MAX_BATCH = 8;
/** Longer pauses come from the page or from a hidden tab, not from drawing. */
const LONGEST_FRAME = 1000;

/**
 * Decides how much to draw in each frame from how long the previous ones took,
 * because browsers do not say how fast the screen and the graphics card are.
 */
export class Pace {
  /** Milliseconds between two images of the screen. No drawing can be faster than that. */
  private refresh = 1000 / 60;
  /** Previews in a row that took too long. */
  private slowFrames = 0;
  private batch = 1;
  private measuredFrom = 0;

  /** Nothing was drawn, so the time between frames is the one of the screen. */
  rest(elapsed: number) {
    if (elapsed < 60) this.refresh += (elapsed - this.refresh) * 0.1;
  }

  /** Resolution for the next image while something moves. It only goes down, until it is smooth. */
  previewScale(scale: number, elapsed: number) {
    const smooth = Math.max(SMOOTH_FRAME, this.refresh);
    const isSlow = elapsed > smooth * 1.4 && elapsed < LONGEST_FRAME;
    this.slowFrames = isSlow ? this.slowFrames + 1 : 0;
    // A single slow frame must not blur the image for good.
    if (this.slowFrames < 3) return scale;
    this.slowFrames = 0;
    // The cost grows with the area. Half steps, because not all of it does.
    const step = Math.max(0.7, Math.sqrt(smooth / elapsed));
    return Math.min(scale, Math.max(MIN_PREVIEW_SCALE, scale * ((1 + step) / 2)));
  }

  /** The graphics card is late: it gets less work from now on. */
  slowDown() {
    this.batch = Math.max(1, this.batch * 0.8);
  }

  /** Samples to draw in this frame. `isIdle`: the graphics card had already finished everything. */
  samples(isIdle: boolean) {
    if (isIdle) this.batch = Math.min(MAX_BATCH, this.batch + 0.5);
    return Math.floor(this.batch);
  }

  /**
   * Resolution of the still image that keeps the wait short. `done` of `total` samples are drawn, and
   * the ones between `cycle` and its double are timed: the first ones also wait for the shaders.
   */
  stillScale(scale: number, done: number, total: number, cycle: number, time: number, elapsed: number) {
    if (done === cycle || elapsed > LONGEST_FRAME) this.measuredFrom = done === cycle ? time : Infinity;
    if (done !== cycle * 2 || this.batch >= 2 || this.measuredFrom > time) return scale;
    const expected = ((time - this.measuredFrom) / cycle) * total;
    const next = Math.max(MIN_STILL_SCALE, scale * Math.sqrt(STILL_BUDGET / expected));
    // Starting again is only worth it for a clear gain.
    return next < scale * 0.85 ? next : scale;
  }
}
