"use client";

import { useRef, useState, type KeyboardEvent } from "react";

import type { ObraPhoto } from "@/lib/types/proyectos-v2";
import { cn } from "@/lib/utils";

/**
 * The scrolling part of `PhotoCarousel`: a scroll-snap track (swipe and
 * trackpad scroll are native) with one dot button per photo. Arrow keys, Home
 * and End on a dot move to another photo. The first image loads eagerly, the
 * rest lazily.
 */
export function PhotoCarouselTrack({ photos }: { photos: ObraPhoto[] }) {
  const track = useRef<HTMLUListElement>(null);
  const dots = useRef<(HTMLButtonElement | null)[]>([]);
  const [active, setActive] = useState(0);

  function goTo(index: number, focus = false) {
    const el = track.current;
    if (!el) return;
    const next = Math.max(0, Math.min(photos.length - 1, index));
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: next * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
    setActive(next);
    if (focus) dots.current[next]?.focus();
  }

  function onScroll() {
    const el = track.current;
    if (!el || el.clientWidth === 0) return;
    const index = Math.round(el.scrollLeft / el.clientWidth);
    if (index !== active) setActive(Math.max(0, Math.min(photos.length - 1, index)));
  }

  function onDotKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const target =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? index + 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? photos.length - 1
              : null;
    if (target === null) return;
    event.preventDefault();
    goTo(target, true);
  }

  return (
    <div className="flex flex-col">
      <ul
        ref={track}
        onScroll={onScroll}
        aria-label="Fotos de obra"
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain scroll-smooth motion-reduce:scroll-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {photos.map((photo, index) => (
          <li
            key={photo.driveFileId}
            aria-roledescription="diapositiva"
            aria-label={`Foto ${index + 1} de ${photos.length}`}
            className="aspect-[16/10] w-full shrink-0 snap-center"
          >
            {/* Drive thumbnails are remote, short-lived links: not an optimizable asset. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo.url}
              alt={photo.name}
              referrerPolicy="no-referrer"
              loading={index === 0 ? "eager" : "lazy"}
              decoding="async"
              className="size-full object-cover"
            />
          </li>
        ))}
      </ul>
      {photos.length > 1 ? (
        <div className="flex items-center justify-center gap-1 py-2" role="group" aria-label="Elegir foto">
          {photos.map((photo, index) => (
            <button
              key={photo.driveFileId}
              ref={(el) => {
                dots.current[index] = el;
              }}
              type="button"
              aria-label={`Foto ${index + 1} de ${photos.length}`}
              aria-current={index === active ? "true" : undefined}
              tabIndex={index === active ? 0 : -1}
              onClick={() => goTo(index)}
              onKeyDown={(event) => onDotKey(event, index)}
              className="group inline-flex size-6 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span
                aria-hidden="true"
                className={cn("size-2 rounded-full transition-colors", index === active ? "bg-foreground" : "bg-muted-foreground/40")}
              />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
