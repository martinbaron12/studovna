import { BookOpen, FileText, Gavel, NotebookText } from "lucide-react";

import type { BookKind } from "@/db/schema";

export const KIND_META: Record<BookKind, { label: string; icon: typeof BookOpen }> = {
  book: { label: "Učebnice", icon: BookOpen },
  law: { label: "Zákon", icon: Gavel },
  notes: { label: "Skripta / poznámky", icon: NotebookText },
  other: { label: "Podpůrné", icon: FileText },
};
