import { ArrowLeft } from "lucide-react";
import Link from "next/link";

/** Výrazné tlačítko „zpět“ na nadřazenou stránku (detail knihy, téma, chat…). */
export default function BackLink({ href, label, className = "" }: { href: string; label: string; className?: string }) {
  return (
    <Link
      href={href}
      className={`-ml-2 inline-flex h-9 items-center gap-1.5 rounded-xl pl-2 pr-3 text-sm font-medium text-ink-2 hover:bg-surface-2 hover:text-ink ${className}`}
    >
      <ArrowLeft className="h-4 w-4" />
      {label}
    </Link>
  );
}
