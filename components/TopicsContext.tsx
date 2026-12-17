"use client";

import { createContext, useContext, type ReactNode } from "react";

import type { TopicOption } from "./FocusTimer";

const Ctx = createContext<TopicOption[]>([]);

export function TopicsProvider({ topics, children }: { topics: TopicOption[]; children: ReactNode }) {
  return <Ctx.Provider value={topics}>{children}</Ctx.Provider>;
}

/** Témata aktuálního předmětu (pro výběry a hledání). */
export const useTopicsList = () => useContext(Ctx);
