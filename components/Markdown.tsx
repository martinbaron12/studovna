"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Markdown (odpovědi AI, poznámky). Odkazy `#src-N` se vykreslí jako čísla
 * citací – klik zavolá `onCite(N)`.
 */
export default function Markdown({
  children,
  onCite,
  className = "",
}: {
  children: string;
  onCite?: (n: number) => void;
  className?: string;
}) {
  return (
    <div className={`prose-study ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a({ href, children: label }) {
            if (href?.startsWith("#src-")) {
              const n = Number(href.slice(5));
              return (
                <button
                  type="button"
                  onClick={() => onCite?.(n)}
                  className="inline-grid place-items-center min-w-[1.35em] h-[1.35em] px-1 mx-[1px] -translate-y-[1px] rounded-md bg-brand-100 text-brand-700 text-[0.72em] font-semibold align-middle no-underline hover:bg-brand-200"
                  title={`Zdroj ${n}`}
                >
                  {n}
                </button>
              );
            }
            return (
              <a href={href} target="_blank" rel="noreferrer">
                {label}
              </a>
            );
          },
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

/** Spojí segmenty odpovědi do markdownu s odkazy na zdroje. */
export function segmentsToMarkdown(segments: { text: string; refs: number[] }[]) {
  return segments
    .map((s) => {
      if (!s.refs.length) return s.text;
      const m = s.text.match(/^([\s\S]*?)(\s*)$/)!;
      return m[1] + s.refs.map((n) => ` [${n}](#src-${n})`).join("") + m[2];
    })
    .join("");
}
