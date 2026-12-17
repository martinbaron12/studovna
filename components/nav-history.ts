"use client";

import { useEffect, useState } from "react";

const CUR = "studovna_nav_cur";
const PREV = "studovna_nav_prev";

/** Zapamatuje si aktuální a předchozí stránku v rámci appky (sessionStorage). */
export function recordNav(url: string) {
  try {
    const cur = sessionStorage.getItem(CUR);
    if (cur === url) return;
    if (cur) sessionStorage.setItem(PREV, cur);
    sessionStorage.setItem(CUR, url);
  } catch {}
}

/** Předchozí stránka v appce (null na serveru a při prvním načtení). */
export function usePrevUrl() {
  const [prev, setPrev] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        setPrev(sessionStorage.getItem(PREV));
      } catch {}
    });
    return () => clearTimeout(t);
  }, []);
  return prev;
}
