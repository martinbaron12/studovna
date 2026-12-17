/** Úryvek se zvýrazněnými nálezy. */
export default function Excerpt({ text, marks, className = "" }: { text: string; marks: [number, number][]; className?: string }) {
  const parts: React.ReactNode[] = [];
  let pos = 0;
  const sorted = [...marks].sort((a, b) => a[0] - b[0]);
  sorted.forEach(([s, e], i) => {
    if (s < pos) return;
    if (s > pos) parts.push(text.slice(pos, s));
    parts.push(<mark key={i}>{text.slice(s, e)}</mark>);
    pos = e;
  });
  parts.push(text.slice(pos));
  return <span className={`whitespace-pre-line ${className}`}>{parts}</span>;
}
