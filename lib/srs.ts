/**
 * Plánování opakování kartiček – zjednodušený algoritmus ve stylu Anki (SM-2).
 * Známky: 1 = Znovu, 2 = Těžké, 3 = Dobře, 4 = Snadné.
 */
export type Grade = 1 | 2 | 3 | 4;

export type SrsState = { intervalDays: number; ease: number; reps: number; lapses: number };

const MIN = 1 / (24 * 60);

export function schedule(state: SrsState, grade: Grade, now = new Date()) {
  let { intervalDays, ease, reps, lapses } = state;

  if (grade === 1) {
    lapses += reps > 0 ? 1 : 0;
    reps = 0;
    ease = Math.max(1.3, ease - 0.2);
    intervalDays = 10 * MIN; // znovu za 10 minut
  } else if (reps === 0) {
    // nová (nebo zapomenutá) kartička
    intervalDays = grade === 2 ? 0.5 : grade === 3 ? 1 : 4;
    reps = 1;
    if (grade === 4) ease += 0.15;
  } else {
    const base = Math.max(1, intervalDays);
    if (grade === 2) {
      intervalDays = base * 1.2;
      ease = Math.max(1.3, ease - 0.15);
    } else if (grade === 3) {
      intervalDays = reps === 1 ? Math.max(3, base * ease) : base * ease;
    } else {
      intervalDays = base * ease * 1.3;
      ease += 0.15;
    }
    reps += 1;
  }

  intervalDays = Math.min(intervalDays, 365);
  // trocha náhody, ať se karty nehromadí na jeden den
  const fuzz = intervalDays >= 3 ? 1 + (Math.random() - 0.5) * 0.1 : 1;
  const due = new Date(now.getTime() + intervalDays * fuzz * 86400_000);
  return { intervalDays, ease: Math.round(ease * 100) / 100, reps, lapses, due };
}

/** Lidsky čitelný odhad dalšího intervalu (na tlačítka). */
export function previewInterval(state: SrsState, grade: Grade) {
  const d = schedule(state, grade).intervalDays;
  if (d < 1 / 24) return `${Math.max(1, Math.round(d * 24 * 60))} min`;
  if (d < 1) return `${Math.round(d * 24)} h`;
  if (d < 30) return `${Math.round(d)} d`;
  if (d < 365) return `${Math.round(d / 30)} měs`;
  return "1 rok";
}

/** Opakování celých témat: po označení „naučeno“ se téma vrací v rostoucích intervalech. */
export function nextTopicReview(confidence: number, now = new Date()) {
  const days = [1, 2, 4, 7, 12, 20][Math.max(0, Math.min(5, confidence))];
  return new Date(now.getTime() + days * 86400_000);
}
