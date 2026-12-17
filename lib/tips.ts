/** Krátké tipy, jak se učit efektivně (rotují po dnech). */
export const TIPS = [
  { title: "Vybavování > čtení", text: "Po přečtení kapitoly zavři knihu a zkus si hlavní body napsat zpaměti. Co nejde vybavit, to ještě neumíš – to je přesně to, co potřebuješ zopakovat." },
  { title: "Paragrafy jsou tvoje pomůcka", text: "U zkoušky smíš mít tištěné zákony. Trénuj rychlé hledání: u každého tématu si poznamenej klíčové §§ a v zákoně si je podtrhni stejnou barvou." },
  { title: "Rozprostři opakování", text: "Tři krátká opakování v rozestupech (zítra, za 3 dny, za týden) vydrží v hlavě mnohem déle než jedno dlouhé biflování. Kartičky to hlídají za tebe." },
  { title: "Chyby jsou zlato", text: "Každá špatná odpověď v testu ukazuje přesně, kde je mezera. Projdi si vysvětlení a nech si k tématu vygenerovat pár kartiček." },
  { title: "Střídej témata", text: "Míchání různých témat v jednom bloku (interleaving) je náročnější, ale učí rozlišovat podobné instituty – přesně to test a–e prověřuje." },
  { title: "Vysvětli to jednoduše", text: "Zkus téma vysvětlit tak, aby to pochopil laik (Feynmanova technika). Kde se zasekneš, tam to ještě nemáš. AI ti ráda položí doplňující otázky." },
  { title: "Lhůty a čísla zvlášť", text: "Lhůty, kvóra a částky jsou oblíbené chytáky. Udělej si k nim samostatné kartičky nebo tabulku v poznámkách." },
  { title: "Pomodoro", text: "25 minut soustředění, 5 minut pauza. Po čtyřech blocích delší pauza. Telefon do jiné místnosti – mozek ti poděkuje." },
  { title: "Simulace nanečisto", text: "Aspoň dvakrát před zkouškou si udělej celou simulaci na čas (2 hodiny). Naučíš se rozvrhnout čas a nervozita u ostré zkoušky bude menší." },
  { title: "Spánek je součást učení", text: "Paměť se upevňuje ve spánku. Večerní opakování kartiček + 7–8 hodin spánku je lepší než noční šprtání." },
  { title: "Začni tím nejtěžším", text: "Když máš nejvíc energie (často ráno), dej si nejtěžší téma. Lehčí opakování nech na večer." },
  { title: "Pravidlo 2 minut", text: "Nechce se ti? Slib si jen 2 minuty kartiček. Většinou už u toho zůstaneš – nejtěžší je začít." },
  { title: "Spoj si to", text: "Nová informace drží líp, když ji navážeš na to, co už znáš. Hledej souvislosti: jak se liší s.r.o. a a.s.? Co mají společného promlčení a prekluze?" },
  { title: "Odměň se", text: "Splněný denní cíl si zaslouží odměnu. Malé radosti drží motivaci dlouhodobě." },
];

export function tipOfDay(day: string) {
  const n = [...day].reduce((a, c) => a + c.charCodeAt(0), 0);
  return TIPS[n % TIPS.length];
}

export function greeting(hour: number) {
  if (hour < 5) return "Dobrou noc";
  if (hour < 10) return "Dobré ráno";
  if (hour < 12) return "Dobré dopoledne";
  if (hour < 18) return "Dobré odpoledne";
  return "Dobrý večer";
}
