"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from "react";
import { PageLink } from "@/components/transitions/PageLink";
import { CloseIcon } from "@/components/ui/icons";
import { artistNames } from "@/lib/format";
import { gsap, reducedMotion } from "@/lib/gsap";
import { EASE, MOTION } from "@/lib/motion";
import { groupReleases, SORTS, sortTag } from "@/lib/music/sort";
import type { Release } from "@/lib/music/types";
import { useShop } from "./store";

/** How far in from each end the list fades, in the header's em (app/globals.css: `--nav-scroll-fade`). */
const FADE_EM = 3;

type Edge = "top" | "bottom";

/** Lower case and without accents: how what is typed is held against what is on the shelf. */
const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Which half of a row the pointer is in: its plate grows from that side, and leaves by it. */
const edgeOf = (e: PointerEvent<HTMLElement>): Edge => {
  const box = e.currentTarget.getBoundingClientRect();
  return e.clientY < box.top + box.height / 2 ? "top" : "bottom";
};

/** Gives a row its plate and slides its tag in, or takes them away. */
function paintRow(row: HTMLElement, on: boolean, from: Edge, instant: boolean) {
  const m = MOTION.nav;
  const still = instant || reducedMotion();
  const ease = EASE.energy.gsap;
  gsap.to(row.querySelector(".nav_index-plate"), {
    scaleY: on ? 1 : 0,
    transformOrigin: from === "top" ? "50% 0%" : "50% 100%",
    duration: still ? 0 : m.row,
    ease,
    overwrite: true,
  });
  const tag = row.querySelector(".nav_index-tag");
  gsap.to(tag, { yPercent: on ? 0 : 125, duration: still ? 0 : m.rowTag, ease, overwrite: "auto" });
  gsap.to(tag, { opacity: on ? 1 : 0, duration: still ? 0 : m.rowTagFade, ease: "none", overwrite: "auto" });
}

interface RowProps {
  release: Release;
  /** Its disc is the one in front: it keeps its plate. */
  active: boolean;
  by: string | null;
  tag: string;
  onPick(e: MouseEvent<HTMLAnchorElement>): void;
}

/** A release in the Index: its name (and whose it is), and under the pointer its plate and its tag. */
function IndexRow({ release, active, by, tag, onPick }: RowProps) {
  const rowRef = useRef<HTMLLIElement>(null);
  const heldRef = useRef({ pointer: false, focus: false, placed: false });

  // The row of the disc in front keeps its plate; the one that was in front gives it up.
  useLayoutEffect(() => {
    const row = rowRef.current;
    const held = heldRef.current;
    if (row) paintRow(row, active || held.pointer || held.focus, "bottom", !held.placed);
    held.placed = true;
  }, [active]);

  return (
    <li
      className="nav_index-item"
      ref={rowRef}
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse") return;
        heldRef.current.pointer = true;
        paintRow(e.currentTarget, true, edgeOf(e), false);
      }}
      onPointerLeave={(e) => {
        const held = heldRef.current;
        if (!held.pointer) return;
        held.pointer = false;
        if (!active && !held.focus) paintRow(e.currentTarget, false, edgeOf(e), false);
      }}
      onFocus={(e) => {
        if (!e.target.matches(":focus-visible")) return;
        heldRef.current.focus = true;
        paintRow(e.currentTarget, true, "bottom", false);
      }}
      onBlur={(e) => {
        const held = heldRef.current;
        if (!held.focus) return;
        held.focus = false;
        if (!active && !held.pointer) paintRow(e.currentTarget, false, "bottom", false);
      }}
    >
      <PageLink href={release.href} className="nav_index-link" aria-current={active ? "true" : undefined} onClick={onPick}>
        <span className="nav_index-plate" />
        <span className="nav_index-inner">
          <span className="nav_index-title">
            {release.title}
            {by ? <span className="nav_index-by"> — {by}</span> : null}
          </span>
          <span className="nav_index-tag-mask">
            <span className="nav_index-tag tabular">{tag}</span>
          </span>
        </span>
      </PageLink>
    </li>
  );
}

/**
 * The list's fades and its scrollbar. The list has no scrollbar of the browser's: it fades out at whichever end
 * has more to show, and a thumb beside it says where it is, and can be dragged.
 */
function useIndexScroll(scrollerRef: RefObject<HTMLDivElement | null>, barRef: RefObject<HTMLDivElement | null>, thumbRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const box = scrollerRef.current;
    const bar = barRef.current;
    const thumb = thumbRef.current;
    if (!box || !bar || !thumb) return;
    const nav = box.closest<HTMLElement>(".nav");
    const unit = (v: number) => Math.min(1, Math.max(0, v));
    /** How far the thumb can travel, and the list scroll. */
    const reach = () => ({ room: bar.clientHeight - thumb.offsetHeight, max: box.scrollHeight - box.clientHeight });

    const draw = () => {
      const fade = FADE_EM * (parseFloat(getComputedStyle(box).fontSize) || 16);
      const max = box.scrollHeight - box.clientHeight;
      box.style.setProperty("--nav-fade-top", unit(box.scrollTop / fade).toFixed(3));
      box.style.setProperty("--nav-fade-bottom", unit((max - box.scrollTop) / fade).toFixed(3));
      if (max <= 1) {
        bar.setAttribute("data-nav-scrollbar", "disabled");
        return;
      }
      bar.removeAttribute("data-nav-scrollbar");
      const share = Math.min(1, Math.max(0.2, box.clientHeight / box.scrollHeight));
      thumb.style.height = `${(share * 100).toFixed(2)}%`;
      thumb.style.transform = `translateY(${(unit(box.scrollTop / max) * bar.clientHeight * (1 - share)).toFixed(2)}px)`;
    };

    let grab: { id: number; y: number; top: number } | null = null;
    const onDown = (e: globalThis.PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const { room, max } = reach();
      // A press on the track brings the thumb's middle to it; the thumb is then held, wherever it was pressed.
      if (e.target !== thumb && room > 0) {
        box.scrollTop = unit((e.clientY - bar.getBoundingClientRect().top - thumb.offsetHeight / 2) / room) * max;
      }
      grab = { id: e.pointerId, y: e.clientY, top: box.scrollTop };
      bar.setPointerCapture(e.pointerId);
      nav?.setAttribute("data-nav-dragging", "");
    };
    const onMove = (e: globalThis.PointerEvent) => {
      if (!grab || e.pointerId !== grab.id) return;
      const { room, max } = reach();
      if (room > 0) box.scrollTop = grab.top + ((e.clientY - grab.y) / room) * max;
    };
    const onUp = (e: globalThis.PointerEvent) => {
      if (!grab || e.pointerId !== grab.id) return;
      grab = null;
      if (bar.hasPointerCapture(e.pointerId)) bar.releasePointerCapture(e.pointerId);
      nav?.removeAttribute("data-nav-dragging");
    };
    const onWheel = (e: WheelEvent) => {
      box.scrollTop += e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    };

    const watch = new ResizeObserver(draw);
    watch.observe(box);
    if (box.firstElementChild) watch.observe(box.firstElementChild);
    box.addEventListener("scroll", draw, { passive: true });
    bar.addEventListener("pointerdown", onDown);
    bar.addEventListener("pointermove", onMove);
    bar.addEventListener("pointerup", onUp);
    bar.addEventListener("pointercancel", onUp);
    bar.addEventListener("wheel", onWheel, { passive: true });
    draw();
    return () => {
      watch.disconnect();
      box.removeEventListener("scroll", draw);
      bar.removeEventListener("pointerdown", onDown);
      bar.removeEventListener("pointermove", onMove);
      bar.removeEventListener("pointerup", onUp);
      bar.removeEventListener("pointercancel", onUp);
      bar.removeEventListener("wheel", onWheel);
      nav?.removeAttribute("data-nav-dragging");
    };
  }, [scrollerRef, barRef, thumbRef]);
}

/**
 * What the header's Index opens on: a field that finds a title or a singer as it is typed into; the orders the
 * shelf can be put in (the one it is in turns round when asked for again); what it can be narrowed by, behind
 * Filter (lib/music/filter.ts); and every release left on the shelf, in that order. On a shelf a row brings its
 * disc round to the front, and so does the heading it stands under, for the first of its own; on a release's
 * page a row opens that release's. (The Spotify account is the header's own: components/home/NavAccount.tsx.)
 */
export function NavIndex({ open, onClose }: { open: boolean; onClose(byKey: boolean): void }) {
  const shop = useShop();
  const { route, rows, current, sort, sorts, credits, facets, narrowedBy } = shop;
  const total = shop.shelves[route.kind].length;
  const onShelf = route.view === "shelf";
  const [query, setQuery] = useState("");
  const [filtering, setFiltering] = useState(false);
  // Opened afresh, it is not still looking for what was typed the last time.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setQuery("");
  }
  const findRef = useRef<HTMLInputElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  useIndexScroll(scrollerRef, barRef, thumbRef);

  const groups = useMemo(() => groupReleases(rows, sort.mode, credits), [rows, sort.mode, credits]);
  // Each row as it is looked for: its title, and whose it is.
  const sought = useMemo(() => new Map(rows.map((r) => [r.id, plain(`${r.title} ${artistNames(r.artists)}`)])), [rows]);
  const found = useMemo(() => {
    const words = plain(query).split(/\s+/).filter(Boolean);
    return groups
      .map((group) => ({
        ...group,
        // A row keeps its place on the shelf, whatever else of its group is found.
        entries: group.items.map((release, i) => ({ release, index: group.at + i })).filter(({ release }) => words.every((word) => sought.get(release.id)?.includes(word))),
      }))
      .filter((group) => group.entries.length);
  }, [groups, sought, query]);

  // Opened, the release in front is in the middle of the list.
  useLayoutEffect(() => {
    const box = scrollerRef.current;
    const row = box?.querySelector<HTMLElement>('[aria-current="true"]');
    // A row's place is counted from the list itself, which is positioned (app/globals.css).
    if (open && box && row) box.scrollTop = Math.max(0, row.offsetTop - box.clientHeight / 2 + row.offsetHeight / 2);
  }, [open]);

  const toTop = () => {
    if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
  };
  const firstRow = () => scrollerRef.current?.querySelector<HTMLElement>(".nav_index-link");

  const onFindKeys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && query) {
      // The first Escape takes back what was typed; the next one shuts the Index (components/home/Nav.tsx).
      e.preventDefault();
      e.stopPropagation();
      setQuery("");
    } else if (e.key === "Enter" && query.trim()) {
      // The first of what was found, as if it had been pressed.
      e.preventDefault();
      firstRow()?.click();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      firstRow()?.focus();
    }
  };

  // The arrows walk the rows.
  const onKeys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
    const links = [...e.currentTarget.querySelectorAll<HTMLElement>(".nav_index-link")];
    if (!links.length) return;
    const at = links.findIndex((link) => link === document.activeElement);
    const to = e.key === "Home" ? 0 : e.key === "End" ? links.length - 1 : Math.min(links.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)));
    e.preventDefault();
    links[to].focus();
  };

  return (
    <div className="nav_dropdown" id="nav-index" inert={!open}>
      <div className="nav_panel">
        <div className="nav_find">
          <input
            ref={findRef}
            className="nav_find-field"
            type="search"
            value={query}
            placeholder="Find a title or a singer"
            aria-label="Find a title or a singer on this shelf"
            enterKeyHint="go"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => {
              setQuery(e.target.value);
              // What is found is what the list shows: the chips fold away above it.
              if (e.target.value) setFiltering(false);
              toTop();
            }}
            onKeyDown={onFindKeys}
          />
          {query ? (
            <button
              type="button"
              className="nav_find-clear"
              aria-label="Clear what was typed"
              onClick={() => {
                setQuery("");
                findRef.current?.focus();
              }}
            >
              <CloseIcon />
            </button>
          ) : null}
          {facets.length ? (
            <button
              type="button"
              className="nav_filter eyebrow"
              aria-expanded={filtering}
              aria-controls="nav-filters"
              onClick={() => {
                setFiltering(!filtering);
                toTop();
              }}
            >
              Filter
              {narrowedBy ? <span className="nav_filter-count tabular">{narrowedBy}</span> : null}
            </button>
          ) : null}
        </div>

        <div className="nav_sorts" role="group" aria-label="Order the shelf by">
          {SORTS.filter((s) => sorts.includes(s.mode)).map((s) => {
            const on = sort.mode === s.mode;
            return (
              <button
                key={s.mode}
                type="button"
                className="nav_sort eyebrow"
                aria-pressed={on}
                title={on ? `${s.hint[sort.dir]}. Press to turn it round` : s.hint[s.dir]}
                onClick={() => shop.setSort(s.mode)}
              >
                {s.label}
                {on ? (
                  <>
                    <svg className="nav_sort-way" data-way={sort.dir} viewBox="0 0 8 10" fill="none" aria-hidden>
                      <path d="M4 1v8M1 6l3 3 3-3" stroke="currentColor" strokeWidth="1.2" />
                    </svg>
                    <span className="sr-only">: {s.hint[sort.dir].toLowerCase()}</span>
                  </>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="nav_rows" onKeyDown={onKeys}>
          <div className="nav_scroller" ref={scrollerRef} data-lenis-prevent>
            <div className="nav_scrolled">
              <div className="nav_filters" id="nav-filters" hidden={!filtering || !facets.length}>
                <p className="nav_filters-head eyebrow">
                  <span className="tabular" aria-live="polite">
                    {rows.length === total ? `All ${total}` : `${rows.length} of ${total}`}
                  </span>
                  {narrowedBy ? (
                    <button type="button" className="nav_filters-clear" onClick={shop.clearFilters}>
                      Clear
                    </button>
                  ) : null}
                </p>
                {facets.map((facet) => (
                  <div key={facet.key} className="nav_facet" role="group" aria-labelledby={`nav-facet-${facet.key}`}>
                    <h3 className="nav_index-label eyebrow" id={`nav-facet-${facet.key}`}>
                      {facet.label}
                    </h3>
                    <div className="nav_chips">
                      {facet.options.map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          className="nav_chip"
                          aria-pressed={option.picked}
                          // An answer that would leave the shelf nothing can't be picked.
                          disabled={!option.picked && option.count === 0}
                          onClick={() => shop.toggleFilter(facet.key, option.id)}
                        >
                          {option.label}
                          <span className="nav_chip-count tabular">{option.count}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <ul className="nav_index">
                {found.map((group) => (
                  <li key={`${group.label}-${group.at}`} className="nav_index-group">
                    {group.label ? (
                      <h3 className="nav_index-label eyebrow">
                        {onShelf ? (
                          <button
                            type="button"
                            className="nav_index-jump"
                            title={`Bring the first of ${group.label} round`}
                            onClick={(e) => {
                              onClose(e.detail === 0);
                              shop.bringToFront(group.entries[0].index);
                            }}
                          >
                            {group.label}
                          </button>
                        ) : (
                          group.label
                        )}
                      </h3>
                    ) : null}
                    <ul aria-label={group.label ?? undefined}>
                      {group.entries.map(({ release, index }) => (
                        <IndexRow
                          key={release.id}
                          release={release}
                          active={index === current}
                          by={sort.mode === "artist" ? null : artistNames(release.artists)}
                          tag={sortTag(release, sort.mode)}
                          onPick={(e) => {
                            // A row chosen from the keyboard reports a click with no presses counted.
                            onClose(e.detail === 0);
                            // On a shelf the row brings its disc round; a click that asks for a new tab is a link's.
                            if (!onShelf || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                            e.preventDefault();
                            shop.bringToFront(index);
                          }}
                        />
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
              {found.length ? null : (
                <p className="nav_index-none" role="status">
                  {rows.length ? "Nothing on this shelf goes by that." : "Nothing on this shelf yet."}
                </p>
              )}
            </div>
          </div>
          <div className="nav_scrollbar" ref={barRef} aria-hidden>
            <div className="nav_scrollbar-thumb" ref={thumbRef} />
          </div>
        </div>
      </div>
    </div>
  );
}
