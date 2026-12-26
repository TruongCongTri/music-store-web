"use client";

import { useEffect, useId, useRef, type ToggleEvent } from "react";
import { ComputerIcon, DevicesIcon, PhoneIcon, SpeakerIcon } from "@/components/ui/icons";
import { player, type PlayerState } from "@/lib/player/store";
import type { PlayerDevice } from "@/lib/player/types";

/** Room kept between the choice and its cell, and from the screen's edges, in px. */
const GAP = 6;
const EDGE = 8;

/** What Spotify calls a device with a screen that stands, and one that is carried; anything else only sounds. */
const SCREENS = ["computer", "tv", "stb", "game_console", "cast_video"];
const CARRIED = ["smartphone", "tablet"];

function DeviceIcon({ type }: { type: string }) {
  if (CARRIED.includes(type)) return <PhoneIcon />;
  return SCREENS.includes(type) ? <ComputerIcon /> : <SpeakerIcon />;
}

/**
 * Where Spotify's music plays (Spotify Connect): in this browser, or on another of the visitor's devices that is
 * open just now, their apps and their speakers. `cell` is its place in the sheet's foot, and `menu` the choice it
 * opens, to be drawn once beside the sheet's own panes (not inside what the sheet's motion hides). A press on a
 * device moves what is playing there, as it was, and the page then follows it (lib/player/store.ts, `playOn`).
 *
 * The choice is the browser's own popover, so it stands over everything and goes with Escape. It stands on its
 * foot, over its cell: the devices are read again as it opens, and a list that grows then grows upward, where it
 * pushes nothing. It goes as soon as a press begins anywhere else, and with the sheet.
 */
export function useDeviceChoice(p: PlayerState, open: boolean) {
  const id = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const cellRef = useRef<HTMLButtonElement>(null);
  /** Stops listening for a press elsewhere, once the choice has gone. */
  const goneRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const gone = goneRef;
    return () => gone.current?.abort();
  }, []);

  // Shut with the sheet.
  useEffect(() => {
    const menu = menuRef.current;
    if (!open && menu?.matches(":popover-open")) menu.hidePopover();
  }, [open]);

  const shut = () => {
    const menu = menuRef.current;
    if (menu?.matches(":popover-open")) menu.hidePopover();
  };

  const choose = (device: PlayerDevice) => {
    shut();
    player.playOn(device);
  };

  // Placed as it opens, over its cell, and seen once it is.
  const toggled = (e: ToggleEvent<HTMLDivElement>) => {
    const menu = e.currentTarget;
    goneRef.current?.abort();
    goneRef.current = null;
    if (e.newState !== "open") {
      delete menu.dataset.placed;
      return;
    }
    const cell = cellRef.current;
    if (!cell?.isConnected) return shut();
    const c = cell.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    menu.style.bottom = `${window.innerHeight - c.top + GAP}px`;
    menu.style.maxHeight = `${Math.max(0, c.top - GAP - EDGE)}px`;
    menu.style.left = `${Math.max(EDGE, Math.min((c.left + c.right - m.width) / 2, document.documentElement.clientWidth - m.width - EDGE))}px`;
    menu.dataset.placed = "";
    player.readDevices();
    const gone = new AbortController();
    window.addEventListener("resize", shut, { passive: true, signal: gone.signal });
    // A press on its own cell is the cell's: that shuts it as a click.
    const elsewhere = (e: PointerEvent) => {
      if (!(e.target instanceof Node && (menu.contains(e.target) || cell.contains(e.target)))) shut();
    };
    window.addEventListener("pointerdown", elsewhere, { capture: true, passive: true, signal: gone.signal });
    goneRef.current = gone;
  };

  // Only Spotify's music can be moved, and only once something is in.
  const can = p.engine === "spotify" && p.release !== null;
  const going = p.status === "playing" || p.status === "loading";
  const devices = p.devices;

  const cell = (
    <button
      type="button"
      className="sheet_cell"
      ref={cellRef}
      popoverTarget={id}
      aria-haspopup="true"
      aria-label={p.device ? `Device: playing on ${p.device.name}` : "Device: choose where it plays"}
      data-on={p.device ? "" : undefined}
      disabled={!can}
    >
      <DevicesIcon />
      <span className="eyebrow">Device</span>
    </button>
  );

  const menu = (
    <div ref={menuRef} id={id} popover="auto" className="queue-menu device-menu" role="group" aria-labelledby={`${id}-head`} onToggle={toggled}>
      <p id={`${id}-head`} className="device-menu_head eyebrow">
        Play on
      </p>
      {devices?.map((d, i) => {
        const on = p.device ? d.id === p.device.id : d.here;
        return (
          // Spotify lists some devices it won't let another app play on, and some without a name to ask for them by.
          <button key={d.here ? "here" : d.id || `n${i}`} type="button" onClick={() => choose(d)} aria-current={on ? "true" : undefined} disabled={!d.here && (!d.id || d.restricted)}>
            <DeviceIcon type={d.type} />
            <span className="device-menu_name">{d.here ? "This browser" : d.name || "A device"}</span>
            {on ? (
              <span className="eq" data-paused={going ? undefined : ""} aria-hidden>
                <i />
                <i />
                <i />
              </span>
            ) : null}
          </button>
        );
      })}
      {!devices ? (
        <p className="device-menu_note">{p.devicesFailed ? "Your devices couldn’t be read. Try again in a moment." : "Looking for your devices…"}</p>
      ) : devices.length < 2 ? (
        <p className="device-menu_note">No other device is open. Open Spotify on a phone, a computer or a speaker, and it shows here.</p>
      ) : null}
    </div>
  );

  return { cell, menu };
}
