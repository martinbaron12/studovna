"use client";

import { useEffect, useLayoutEffect, useState, type RefObject } from "react";

export type PopoverPos = { left: number; width: number; top?: number; bottom?: number; maxHeight: number };

/**
 * Poloha rozbaľovacieho zoznamu (`position: fixed`, v portáli) pod alebo
 * nad tlačidlom — podľa toho, kde je viac miesta. Prepočíta sa pri
 * skrolovaní / zmene okna; klik mimo tlačidla aj zoznamu zavolá `onClose`.
 */
export function useAnchoredPopover(
  open: boolean,
  triggerRef: RefObject<HTMLElement | null>,
  popRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  minWidth = 300,
): PopoverPos | null {
  const [pos, setPos] = useState<PopoverPos | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = triggerRef.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.min(Math.max(r.width, minWidth), window.innerWidth - 16);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      if (below >= 240 || below >= above) {
        setPos({ left, width, top: r.bottom + 6, maxHeight: Math.min(360, below) });
      } else {
        setPos({ left, width, bottom: window.innerHeight - r.top + 6, maxHeight: Math.min(360, above) });
      }
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, triggerRef, minWidth]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!popRef.current?.contains(t) && !triggerRef.current?.contains(t)) onClose();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, triggerRef, popRef, onClose]);

  return open ? pos : null;
}
