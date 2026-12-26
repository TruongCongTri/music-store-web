"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useShop } from "@/components/home/store";
import { DeckScene, type DeckReadout, type Pose } from "@/components/three/DeckScene";
import { reducedMotion } from "@/lib/gsap";
import type { Release } from "@/lib/music/types";
import { player, usePlayer } from "@/lib/player/store";

/*
 * The CD player in 3D. components/three/DeckScene.ts draws it, on a canvas of its own over everything; this tells
 * it what the site's player is doing: which release's disc is in (the one whose track is on), whether it turns,
 * what its little screen says, and whether the sheet is open. It also says where a disc comes from: its place on
 * the page, when the shelf's stage has it on show, and else the point that was pressed.
 *
 * The stage is made a moment after the first load has played, ahead of the first tap that needs it, or at that
 * tap if it comes sooner. Where it can't be made the sheet shows a disc drawn flat, and the plate of what is
 * playing its small likeness of the player, as it does anyway while the 3D one is not out.
 *
 * Two attributes on the experience say how things stand, for the styles (app/globals.css): `data-deck` once the
 * stage is there, `data-deck-out` while the player is drawn on it and not lying on its plate. They are set here,
 * not by React, which never touches an attribute it did not write.
 */

/** How long after the first load has played the stage is made, at the browser's next spare moment. */
const MAKE_AFTER_MS = 2400;
/** A press this lately is where the disc that was asked for comes from. */
const PRESS_FRESH_MS = 900;

/** The disc of a release: the same for every track of it, another for another release. */
const discOf = (release: Release | null) => (release ? { id: `${release.kind}:${release.id}`, cover: release.cover } : null);

export function Deck() {
  const shop = useShop();
  const p = usePlayer();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<DeckScene | null>(null);
  // A stage that has been let go of is kept for a moment (see below), and this is when it goes.
  const goingRef = useRef(0);
  const pressRef = useRef<{ x: number; y: number; at: number } | null>(null);
  const wasRef = useRef<{ disc: string | null; index: number; going: boolean }>({ disc: null, index: 0, going: false });
  // The browser has had a moment to spare since the first load.
  const [spare, setSpare] = useState(false);
  const { revealed, noStage } = shop;
  const due = !noStage && (spare || p.release !== null);

  useEffect(() => {
    if (!revealed || noStage) return;
    let idle = 0;
    const timer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(() => setSpare(true), { timeout: 2000 });
      else setSpare(true);
    }, MAKE_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
      if (idle) window.cancelIdleCallback(idle);
    };
  }, [revealed, noStage]);

  // Where the last press was: a disc that is asked for comes out of it.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      // A press of a key has no place of its own: the middle of what it pressed.
      const box = e.detail === 0 && e.target instanceof Element ? e.target.getBoundingClientRect() : null;
      pressRef.current = { x: box ? box.left + box.width / 2 : e.clientX, y: box ? box.top + box.height / 2 : e.clientY, at: performance.now() };
    };
    window.addEventListener("click", onClick, { capture: true });
    return () => window.removeEventListener("click", onClick, { capture: true });
  }, []);

  // The page's own disc of a release, where the shelf's stage has it standing on the screen.
  const discOnPage = useEffectEvent((id: string, out: Pose) => {
    const cut = id.indexOf(":");
    if (id.slice(0, cut) !== shop.route.kind) return false;
    return shop.sceneRef.current?.poseOf(id.slice(cut + 1), out) ?? false;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const root = canvas?.closest<HTMLElement>(".experience");
    if (!due || !canvas || !root) return;
    // Let go of and wanted again at once (React runs an effect twice over while developing): the same stage.
    window.clearTimeout(goingRef.current);
    let scene = sceneRef.current;
    if (!scene) {
      try {
        scene = new DeckScene(
          canvas,
          { discOnPage: (id, out) => discOnPage(id, out), onOut: (out) => void root.toggleAttribute("data-deck-out", out), position: () => player.position() },
          reducedMotion(),
        );
      } catch (e) {
        console.error("[stage] the player's stage could not be made:", e);
        return;
      }
      sceneRef.current = scene;
    }
    root.setAttribute("data-deck", "");
    const made = scene;
    return () => {
      // Not on the spot: a stage is costly to make, and shaders deleted while they are still being built are
      // complained of by the graphics driver.
      goingRef.current = window.setTimeout(() => {
        made.dispose();
        if (sceneRef.current === made) sceneRef.current = null;
        root.removeAttribute("data-deck");
        root.removeAttribute("data-deck-out");
      }, 0);
    };
  }, [due]);

  // After every render: what the site's player is doing, said to the stage.
  useEffect(() => {
    const scene = sceneRef.current;
    const root = canvasRef.current?.closest<HTMLElement>(".experience");
    if (!scene || !root) return;
    scene.setSlots(root.querySelector<HTMLElement>('[data-deck-slot="hero"]'), root.querySelector<HTMLElement>('[data-deck-slot="mini"]'), root.querySelector<HTMLElement>("[data-deck-veil]"));
    scene.setSheet(p.sheet);

    const release = p.release;
    const disc = discOf(release);
    const press = pressRef.current;
    scene.setDisc(disc, press && performance.now() - press.at < PRESS_FRESH_MS ? { x: press.x, y: press.y } : null);
    scene.setPlaying(p.status === "playing");
    const volume = p.muted ? 0 : p.volume;
    const readout: DeckReadout = release
      ? { track: p.index + 1, of: release.tracks.length || release.trackCount, status: p.status === "idle" ? "paused" : p.status, shuffle: p.shuffle, repeat: p.repeat, volume }
      : { track: 0, of: 0, status: "empty", shuffle: p.shuffle, repeat: p.repeat, volume };
    scene.setReadout(readout);

    // Its own buttons give as if they had been pressed, whoever asked.
    const was = wasRef.current;
    const going = p.status === "playing" || p.status === "loading";
    const id = disc?.id ?? null;
    if (id === null && was.disc !== null) scene.press("stop");
    else if (id !== null && id === was.disc && p.index !== was.index) scene.press(p.index > was.index ? "next" : "previous");
    else if (id !== null && id === was.disc && going !== was.going) scene.press("play");
    wasRef.current = { disc: id, index: p.index, going };
  });

  // In the sheet the player leans to a pointer over it, and a drag turns it round a little; let go, it swings back.
  useEffect(() => {
    const hero = canvasRef.current?.closest(".experience")?.querySelector<HTMLElement>('[data-deck-slot="hero"]');
    if (!due || !hero) return;
    let drag: { id: number; x: number } | null = null;
    const onMove = (e: PointerEvent) => {
      const scene = sceneRef.current;
      if (!scene) return;
      const box = hero.getBoundingClientRect();
      if (drag?.id === e.pointerId) scene.setTurn((e.clientX - drag.x) / Math.max(1, box.width));
      else if (e.pointerType === "mouse") scene.setLean(((e.clientX - box.left) / Math.max(1, box.width)) * 2 - 1, ((e.clientY - box.top) / Math.max(1, box.height)) * 2 - 1);
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX };
      hero.setPointerCapture(e.pointerId);
    };
    const onUp = (e: PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      sceneRef.current?.setTurn(0);
    };
    const onLeave = () => sceneRef.current?.setLean(0, 0);
    hero.addEventListener("pointermove", onMove);
    hero.addEventListener("pointerdown", onDown);
    hero.addEventListener("pointerup", onUp);
    hero.addEventListener("pointercancel", onUp);
    hero.addEventListener("pointerleave", onLeave);
    return () => {
      hero.removeEventListener("pointermove", onMove);
      hero.removeEventListener("pointerdown", onDown);
      hero.removeEventListener("pointerup", onUp);
      hero.removeEventListener("pointercancel", onUp);
      hero.removeEventListener("pointerleave", onLeave);
    };
  }, [due]);

  return <canvas className="deck" ref={canvasRef} aria-hidden />;
}
