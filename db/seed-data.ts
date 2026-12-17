import type { ExamInfo, LiteratureItem } from "./schema";

export type SeedSubject = {
  name: string;
  shortName: string;
  emoji: string;
  color: string;
  description: string;
  examInfo: ExamInfo;
  literature: LiteratureItem[];
  sections: { number: string; title: string; topics: { title: string; description?: string }[] }[];
};

/** Sylabus KAČR „Právo v podnikání“ (verze 11/2024). Odkazy na § jsou orientační. */
export const PRAVO: SeedSubject = {
  name: "Právo v podnikání",
  shortName: "Právo",
  emoji: "⚖️",
  color: "indigo",
  description:
    "Dílčí auditorská zkouška KAČR. Ověřuje znalost základů soukromého práva v podnikání (OZ, ZOK), cenných papírů, duševního vlastnictví, insolvence a pracovního práva – a schopnost pracovat s právními předpisy.",
  examInfo: {
    durationMin: 120,
    passPercent: 60,
    maxPoints: 100,
    format: "Na PC, testové otázky a–e, vždy právě jedna správná odpověď. Bodování je uvedeno u každé otázky.",
    allowedAids:
      "Kalkulačka, psací potřeby, zvýrazňovače. Právní předpisy v tištěné podobě bez poznámek – smí se podtrhávat a zvýrazňovat.",
    notes: "Řešení vychází z právního stavu platného tři měsíce před dnem konání zkoušky.",
  },
  literature: [
    { kind: "povinná", title: "Švarc, Z. a kol.: Základy obchodního práva po rekodifikaci soukromého práva, 6. vyd., Aleš Čeněk 2024" },
    { kind: "povinná", title: "Dvořák, J., Švestka, J., Zuklínová, M. a kol.: Občanské právo hmotné – obecná část, 2. vyd., Wolters Kluwer 2016" },
    { kind: "povinná", title: "Hásová, J., Moravec, T.: Insolvenční řízení, 2. vyd., C. H. Beck 2018" },
    { kind: "povinná", title: "Pichrt, J. a kol.: Pracovní právo, 7. vyd., C. H. Beck 2021", note: "kap. 5–6, 10–15, 22–23" },
    { kind: "doporučená", title: "Důvodová zpráva k občanskému zákoníku" },
    { kind: "doporučená", title: "Důvodová zpráva k zákonu o obchodních korporacích" },
    { kind: "doporučená", title: "Štenglová, Havel, Cileček, Kühn, Šuk: Zákon o obchodních korporacích. Komentář, 3. vyd., C. H. Beck 2020" },
    { kind: "doporučená", title: "Marek, R., Ježek, V.: Cenné papíry v novém občanském zákoníku. Komentář, C. H. Beck 2013" },
    { kind: "zákon", title: "89/2012 Sb., občanský zákoník", note: "podrobná znalost" },
    { kind: "zákon", title: "90/2012 Sb., zákon o obchodních korporacích", note: "podrobná znalost" },
    { kind: "zákon", title: "182/2006 Sb., insolvenční zákon", note: "podrobná znalost" },
    { kind: "zákon", title: "256/2004 Sb., o podnikání na kapitálovém trhu", note: "podrobná znalost: § 1–32, 34–81, 91–115, 135–193" },
    { kind: "zákon", title: "262/2006 Sb., zákoník práce", note: "podrobná znalost" },
    { kind: "zákon", title: "121/2000 Sb., autorský zákon", note: "podrobná znalost" },
    { kind: "zákon", title: "441/2003 Sb., o ochranných známkách", note: "podrobná znalost" },
    { kind: "zákon", title: "527/1990 Sb., o vynálezech a zlepšovacích návrzích", note: "podrobná znalost" },
    { kind: "zákon", title: "304/2013 Sb., o veřejných rejstřících", note: "obecná znalost" },
    { kind: "zákon", title: "189/2004 Sb., o kolektivním investování", note: "obecná znalost" },
    { kind: "zákon", title: "190/2004 Sb., o dluhopisech", note: "obecná znalost" },
    { kind: "zákon", title: "191/1950 Sb., zákon směnečný a šekový", note: "obecná znalost" },
    { kind: "zákon", title: "15/1998 Sb., o dohledu v oblasti kapitálového trhu", note: "obecná znalost" },
    { kind: "zákon", title: "582/1991 Sb., o organizaci a provádění sociálního zabezpečení", note: "obecná znalost" },
    { kind: "zákon", title: "589/1992 Sb., o pojistném na sociální zabezpečení", note: "obecná znalost" },
    { kind: "zákon", title: "592/1992 Sb., o pojistném na veřejné zdravotní pojištění", note: "obecná znalost" },
    { kind: "zákon", title: "187/2006 Sb., o nemocenském pojištění", note: "obecná znalost" },
    { kind: "zákon", title: "48/1997 Sb., o veřejném zdravotním pojištění", note: "obecná znalost" },
    { kind: "zákon", title: "155/1995 Sb., o důchodovém pojištění", note: "obecná znalost (část první a druhá)" },
  ],
  sections: [
    {
      number: "1",
      title: "Závazky uzavírané podnikateli",
      topics: [
        { title: "Pojem, předmět, prameny právní úpravy", description: "Soukromé právo, OZ jako kodex, vztah OZ a ZOK." },
        { title: "Základní zásady občanského zákoníku", description: "OZ § 1–14 (autonomie vůle, poctivost, ochrana slabší strany, zákaz zneužití práva…)." },
        { title: "Kogentní a dispozitivní ustanovení", description: "OZ § 1 odst. 2 – kdy se lze od zákona odchýlit." },
        { title: "Podnikatel, spotřebitel, zastoupení, slabší smluvní strana", description: "OZ § 419–435 (spotřebitel, podnikatel, slabší strana), zastoupení § 436 a násl." },
        { title: "Právní jednání, firma, sídlo", description: "Právní jednání OZ § 545 a násl., neplatnost; firma § 423–425; sídlo." },
        { title: "Promlčení, prekluze", description: "OZ § 609 a násl. – lhůty, počátek běhu, stavění, prekluze." },
        { title: "Vznik, změna, zánik, zajištění závazků", description: "OZ § 1721 a násl.; zánik (splnění, započtení, dohoda…); zajištění (ručení, zástava, smluvní pokuta…)." },
        { title: "Uzavírání smluv", description: "OZ § 1724 a násl. – nabídka, přijetí, obchodní podmínky, smlouva o smlouvě budoucí." },
        { title: "Závazky ze smluv uzavíraných se spotřebitelem", description: "OZ § 1810 a násl. – informační povinnosti, distanční smlouvy, odstoupení." },
        { title: "Jednotlivé druhy závazků z právních jednání", description: "Kupní smlouva, dílo, nájem, příkaz, zprostředkování, úvěr, zápůjčka…" },
        { title: "Závazky z deliktů", description: "Náhrada újmy, OZ § 2894 a násl.; nekalá soutěž." },
      ],
    },
    {
      number: "2",
      title: "Obchodní korporace (obchodní společnosti a družstva)",
      topics: [
        { title: "Pojem a formy", description: "ZOK § 1 – v.o.s., k.s., s.r.o., a.s., evropské formy, družstvo." },
        { title: "Založení a vznik", description: "Zakladatelské právní jednání, vznik zápisem do obchodního rejstříku (zákon 304/2013)." },
        { title: "Jednočlenná společnost" },
        { title: "Obchodní závod", description: "OZ § 502 a násl.; převod a pacht závodu." },
        { title: "Základní kapitál, vklad, splácení vkladů, obchodní podíl" },
        { title: "Zrušení, přeměny, zánik", description: "Likvidace, přeměny (fúze, rozdělení, změna právní formy)." },
        { title: "Statutární orgán obchodní korporace", description: "Péče řádného hospodáře, střet zájmů, odpovědnost." },
        { title: "Veřejná obchodní společnost" },
        { title: "Komanditní společnost" },
        { title: "Společnost s ručením omezeným" },
        { title: "Akciová společnost", description: "Monistický a dualistický systém." },
        { title: "Akcie", description: "Druhy, formy, převod, práva akcionáře." },
        { title: "Zvýšení a snížení základního kapitálu" },
        { title: "Orgány obchodních korporací", description: "Valná hromada, představenstvo, dozorčí rada, správní rada, jednatelé." },
        { title: "Družstvo", description: "Bytové a sociální družstvo, členství, orgány." },
      ],
    },
    {
      number: "3",
      title: "Základní pojmy občanského zákoníku týkající se cenných papírů",
      topics: [
        { title: "Pojem cenného papíru, forma, druh, cenný a zaknihovaný cenný papír", description: "OZ § 514 a násl.; listinné vs. zaknihované." },
        { title: "Převod cenného papíru, zastavení cenného papíru", description: "Rubopis (indosament), předání, zápis na účet." },
        { title: "Ostatní pojmy (emise, emitent, emisní kurs, den vydání)" },
        { title: "Charakteristika jednotlivých druhů cenných papírů", description: "Akcie, dluhopisy (190/2004), směnky a šeky (191/1950), podílové listy (189/2004)…" },
      ],
    },
    {
      number: "4",
      title: "Duševní vlastnictví a soutěžní právo",
      topics: [
        { title: "Autorské právo, ochrana počítačových programů a databází", description: "Zákon 121/2000 Sb." },
        { title: "Vynálezy, užitné vzory, průmyslové vzory, zlepšovací návrhy", description: "Zákon 527/1990 Sb. (vynálezy, zlepšovací návrhy)." },
        { title: "Ochranné známky, označení původu výrobku a zeměpisné označení", description: "Zákon 441/2003 Sb." },
        { title: "Ochrana osobnosti a osobních údajů", description: "OZ § 81 a násl.; GDPR." },
        { title: "Goodwill, know-how, nechráněná loga, doménové jméno" },
        { title: "Smlouvy v oblasti duševního vlastnictví", description: "Licenční smlouva, smlouva o dílo nehmotné, převod patentu a ochranné známky." },
      ],
    },
    {
      number: "5",
      title: "Insolvenční řízení",
      topics: [
        { title: "Pojem, předmět, prameny právní úpravy", description: "Zákon 182/2006 Sb." },
        { title: "Základní pojmy (úpadek, zajištěný věřitel, přihláška pohledávky)", description: "Platební neschopnost, předlužení, hrozící úpadek." },
        { title: "Charakteristika jednotlivých způsobů řešení úpadku", description: "Konkurs, reorganizace, oddlužení." },
        { title: "Účinky jednotlivých způsobů řešení úpadku na závazky" },
      ],
    },
    {
      number: "6",
      title: "Pracovněprávní vztahy",
      topics: [
        { title: "Vznik pracovního poměru (pracovní smlouva, jmenování)", description: "Zákoník práce 262/2006 Sb." },
        { title: "Skončení pracovního poměru", description: "Dohoda, výpověď, okamžité zrušení, zrušení ve zkušební době." },
        { title: "Mzda a plat" },
        { title: "Náhrady mzdy při překážkách v práci" },
        { title: "Náhrada majetkové a nemajetkové újmy" },
      ],
    },
    {
      number: "+",
      title: "Doplněk: sociální a zdravotní pojištění (obecná znalost)",
      topics: [
        {
          title: "Sociální zabezpečení a pojistné",
          description:
            "Uvedeno v cíli zkoušky a v předpisech k obecné znalosti (582/1991, 589/1992, 155/1995) – není samostatné téma sylabu.",
        },
        { title: "Nemocenské pojištění", description: "Zákon 187/2006 Sb. (obecná znalost)." },
        { title: "Veřejné zdravotní pojištění", description: "Zákony 48/1997 a 592/1992 Sb. (obecná znalost)." },
      ],
    },
  ],
};
