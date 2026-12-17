"use client";

import { useState, useTransition } from "react";

import { markTopicReviewed } from "@/app/actions/topics";
import ConfidenceDots from "@/components/ConfidenceDots";
import { useToast } from "@/components/Toast";

/** „Zopakováno“ → zeptá se, jak to umím, a naplánuje další opakování. */
export default function ReviewTopicButton({ topicId, confidence }: { topicId: number; confidence: number }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const toast = useToast();
  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="text-[12px] font-medium text-brand-600 hover:underline shrink-0">
        Zopakováno ✓
      </button>
    );
  return (
    <span className="inline-flex items-center gap-1.5 shrink-0">
      <span className="text-[11px] text-ink-3">Jak to umíš?</span>
      <ConfidenceDots
        size="sm"
        value={confidence}
        disabled={pending}
        onChange={(v) =>
          start(async () => {
            await markTopicReviewed(topicId, v || 1);
            toast("Další opakování naplánováno", "ok");
            setOpen(false);
          })
        }
      />
    </span>
  );
}
