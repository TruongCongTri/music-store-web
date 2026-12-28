/**
 * The site's motion profile: every ease and duration in one place, so the CSS (app/globals.css mirrors the
 * `--ease-*` and `--duration-*` tokens) and the scripted motion (GSAP, the 3D shelf) move alike.
 *
 * `gsap` is the name the ease is registered under (lib/gsap.ts makes a CustomEase of each curve).
 */

const bezier = (gsap: string, a: number, b: number, c: number, d: number) => ({ gsap, curve: `${a}, ${b}, ${c}, ${d}` }) as const;

export const EASE = {
  ui: bezier("ui", 0.625, 0.05, 0, 1),
  /** The house ease: fast out of the gate, long settle. Flights, panels, snaps. */
  energy: bezier("energy", 0.32, 0.72, 0, 1),
  text: bezier("text", 0.77, 0, 0.18, 1),
  turn: bezier("turn", 0.65, 0, 0, 1),
} as const;

export const MOTION = {
  duration: { fast: 0.15, ui: 0.3, hover: 0.45, slow: 0.6 },
  stagger: 0.05,
  lenis: { lerp: 0.165, wheelMultiplier: 1.25 },

  /**
   * The button, under a pointer: its label rolls over to a copy of itself (its mask opens in `clip`, it settles
   * in `shift` and `scale`, the copy `delay` behind), and for as long as it is held its two rules shudder out of
   * step (`jitter`, `shudder`) and its label rocks (`wiggle`), a frame at a time.
   */
  button: { clip: 0.4, shift: 0.35, scale: 0.3, delay: 0.075, jitter: 0.4, shudder: 0.35, wiggle: 0.45 },

  /** The disc itself: a snap to the next one, a flip back to its face, a press. */
  disc: { snap: 0.46, reset: 1.2, press: 0.12, spring: 0.16, land: 1.05, flip: 0.75 },

  /** The shelf's panel of copy, rewritten as the disc in front changes. */
  panel: { out: 0.4, outStagger: 0.016, in: 0.7, inLineStagger: 0.05, inItemStagger: 0.035, settleMs: 100, dragWaitMs: 500 },

  /**
   * A shelf's first load (components/home/Preloader.tsx). A count comes up as a nought at the screen's foot
   * (`openAt`, `open`), shows the shop's mark on its first beat, and climbs to 100 over the next three as it goes
   * round the first disc, which rises and turns to face meanwhile. Then the disc grows, pushing the count out of
   * its masks, and the shelf fans out behind it.
   *
   * The count follows what has loaded, `chase` of the way a second: it creeps for `sceneCreep` until the stage is
   * ready, never runs ahead of `minDuration`, and gives the disc at least `rise` to come up. A beat (`beats`)
   * waits for its share of the load and for `after` seconds; its figures roll for `roll`, each `rollStagger`
   * behind the one on its right, a letter and its cell take `letter`, and the count moves on round the disc over
   * `travel`. It keeps `discGap` of its own height from the disc and `navGap` from the header.
   *
   * `setOff` after the last beat the shelf fans out (`fan`): the count's cells leave `pushStagger` apart, what
   * stands at the screen's sides goes in `exit` and drifts up by `lift`, the header follows `navAfter` later and
   * the shelf's copy `copyAfter` later.
   */
  preloader: {
    minDuration: 2.85,
    roll: 0.6,
    rollStagger: 0.05,
    letter: 0.6,
    travel: 0.7,
    navGap: 0.35,
    discGap: 0.35,
    lift: 0.3,
    pushStagger: 0.14,
    yearRoll: 0.4,
    openAt: 0.3,
    open: 0.38,
    setOff: 0.45,
    exit: 0.5,
    fan: 1.15,
    navAfter: 0.15,
    copyAfter: 0.3,
    rise: 1.77,
    sceneCreep: 0.6,
    chase: 8,
    beats: [
      { after: 0.8, roll: 0.7, travel: 0.85 },
      { after: 1.9, roll: 0.55, travel: 0.75 },
      { after: 2.35, roll: 0.55, travel: 0.75 },
      { after: 2.8, roll: 0.6, travel: 0.8 },
    ],
    /** The line at each side of a wide screen. */
    side: { in: 0.7, inStagger: 0.07, outStagger: 0.04, drift: 0.7 },
    ease: { roll: "power3.out", unfold: "power3.out", fold: "power3.inOut", letterOut: "power3.in", open: "power4.out", travel: "power2.inOut", drift: "power2.out" },
  },

  /**
   * The header. Its Index opens and closes; a row of it takes a plate, and its tag slides in; a dot marks the
   * shelf the page is on. While a page loads, its links slide out of their masks and a word and a spinner
   * stand in for them: for at least `loadingMinShownMs`, and `loadingRevealLagMs` past the page's arrival.
   */
  nav: {
    open: 0.62,
    close: 0.46,
    label: 0.55,
    row: 0.34,
    rowTag: 0.26,
    rowTagFade: 0.18,
    rowColor: 0.14,
    marker: 0.3,
    loadingSpin: 0.8,
    loadingRevealLagMs: 600,
    loadingMinShownMs: 1600,
    maskOut: 0.4,
    revealPlate: 0.9,
    revealItems: 0.7,
    revealStagger: 0.05,
    dotOut: 0.24,
    dotIn: 0.32,
    dotTravel: 0.5,
    dotFade: 0.2,
    /** How long the dot is kept under its label after the header has changed, while it settles. */
    dotGlueMs: 1400,
    scrollbarDelay: 0.12,
    overlayDelay: 0.04,
    jitterPlate: 0.55,
    jitterText: 0.45,
  },

  /**
   * A release's page. Its head writes itself in (lib/reveal.ts, `headIn`): the title's lines lead,
   * `titleLineStagger` apart; every other line follows from `textStart`, `textStagger` apart; the rules draw from
   * `ruleStart`, `ruleStagger` apart; the corner marks pop from `ctaStart`; and from `buttonAt` after that the
   * buttons, `buttonStagger` apart, each draw their two rules and, `labelAt` later, raise their label.
   */
  detail: {
    in: 0.7,
    titleLineStagger: 0.08,
    textStart: 0.12,
    textStagger: 0.03,
    ruleStart: 0.08,
    ruleStagger: 0.06,
    rule: 0.9,
    ctaStart: 0.38,
    pop: 0.5,
    popStagger: 0.05,
    popEase: "back.out(1.7)",
    buttonAt: 0.1,
    labelAt: 0.04,
    buttonStagger: 0.09,
    out: 0.45,
  },

  /**
   * The foot of a release's page, where its paper gives way to the picture under it
   * (components/detail/dissolve.ts). The line takes `intro` to find its shape and turns over `lifeSpeed` times a
   * second; it follows the scroll's speed by `velocityEase` a frame; where a pointer sweeps through, the paper
   * gives within `cursorRise` and closes again over `cursorRelax`.
   */
  dissolve: { intro: 1.5, lifeSpeed: 0.15, velocityEase: 0.13, cursorRise: 0.05, cursorRelax: 1.1 },

  /**
   * A frame ruled across, with words standing on its rules (components/detail/ruled.ts): each rule is drawn out
   * from its middle as it comes onto the screen, the lines on it rise by `rise` of their size, `lineStart` after
   * it and `lineStagger` apart, and a button hanging from it draws its own rules and then raises its label.
   */
  ruled: { rule: 0.9, lineStart: 0.16, lineStagger: 0.09, line: 0.8, rise: 0.5, buttonStart: 0.26, labelAt: 0.05, button: 0.7 },

  /**
   * The end of a release's page: the next release waits there, and a push past the end opens it. A push only
   * counts once the page has been at its end for `pushSettleMs` and the wheel has paused for `pushGapMs` (the
   * scroll that got there is not a push); let go for `pushHoldMs`, it runs out. A title of more than one word
   * starts in the frame's middle and comes out to both sides: `travelRest` of the way by the page's end, the
   * rest as the page is pushed on.
   */
  scrollNext: {
    popIn: 1.05,
    rule: 0.9,
    reveal: 0.8,
    revealStagger: 0.09,
    exit: 0.7,
    exitCopy: 0.45,
    exitRule: 0.5,
    exitGo: 0.48,
    pushHoldMs: 180,
    pushSettleMs: 350,
    pushGapMs: 140,
    travelRest: 0.6,
  },

  /** Between pages. */
  transitions: {
    fade: 0.4,
    /** Albums to songs and back: the disc in front turns edge-on, the other shelf's turns in. */
    flip: { out: 0.5, in: 1.05, boost: 1.45 },
    /** Shelf to a release's page and back: the disc flies to its place there. */
    flight: { out: 0.55, travel: 1.05, others: 0.55 },
    /**
     * A release picked from a row that shows its sleeve: its disc comes out of the sleeve edge-on, turns to face
     * (`turn`) and flies to the page's head as any disc flies (`flight.travel`) while the page round it dims. A
     * page that hasn't come after `giveUp` gets no disc from the row.
     */
    pick: { turn: 0.6, giveUp: 15 },
    /** A release's page opened by its address: its disc comes up from under the screen's foot to its place. */
    rise: 1.35,
    /**
     * A shelf narrowed, or widened again (lib/music/filter.ts): the discs it no longer holds step back (`out`),
     * and the ones it gains come out (`in`) after a moment (`wait`), each a little after the one nearer the front.
     */
    redeal: { out: 0.32, in: 0.6, wait: 0.12, stagger: 0.05, ease: { out: "power2.in", in: "power3.out" } },
  },

  /**
   * The player's sheet. `pane`: its panes (what is playing, what is to come, a song's words) changing places.
   * `lyric`: the words moving on to the line being sung. `chosen`: how long a row pressed in the queue stays lit.
   * `drift`: one round of the colours behind the player, the slowest of the three pools; `tint`: one cover's
   * colours giving way to the next's.
   */
  player: { strip: 0.45, open: 1.05, close: 0.85, stageScaleFrom: 0.94, uiAt: 0.55, uiFade: 0.6, pane: 0.35, lyric: 0.6, chosen: 1.5, drift: 38, tint: 1.2 },

  /**
   * The player itself (components/three/DeckScene.ts). In the sheet it is there already, flown up from the plate
   * of what is playing as the sheet opens (`sheet`). With the sheet shut it comes up from that plate for as long
   * as a disc is changed (`rise`), waits a moment (`rest`) and goes back (`sink`). Its lid opens and shuts; a disc
   * leaves by rising off the spindle (`lift`) and flying off (`out`); one arrives by flying in (`in`) and dropping
   * on (`seat`), and is turning at its pace `spinUp` later. A change asked for while another is still going on
   * hurries that one (`hurry` times as fast). A button gives for `press`. A disc leaves its place slowly, is
   * quickest over the lid and slow again over the spindle (`ease.in`), by which time the player is up and open,
   * and is set down softly (`ease.seat`). One that goes back to its place on the page settles there (`ease.back`);
   * one that leaves the screen is carried off at an even pace, which the way itself quickens (`ease.out`). With
   * one going and one coming, the one that comes sets off `pass` of the way through the other's leaving; with
   * none coming, the lid starts down `clear` of the way through it.
   *
   * Taking the disc out: the sheet, if it is open, shuts `eject` after (the disc is out and the lid nearly shut by
   * then), and the plate of what was playing goes `away` after, once the player is back on it.
   */
  deck: {
    sheet: 0.9,
    rise: 0.6,
    rest: 0.4,
    sink: 0.55,
    lidOpen: 0.42,
    lidClose: 0.5,
    lift: 0.22,
    out: 0.8,
    in: 1,
    seat: 0.3,
    pass: 0.4,
    clear: 0.7,
    spinUp: 0.9,
    hurry: 2.4,
    press: 0.14,
    eject: 1.4,
    away: 2.6,
    ease: {
      lidOpen: "power2.out",
      lidClose: "power2.inOut",
      lift: "power2.out",
      out: "none",
      back: "power2.inOut",
      in: "power2.inOut",
      seat: "sine.inOut",
      knob: "power2.out",
      press: "back.out(2.5)",
    },
  },
} as const;
