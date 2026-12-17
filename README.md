# Studovna

Appka na učenie na auditorské skúšky KAČR (predmet Právo v podnikání): sylabus s progressom, poznámky, knižnica PDF s fulltextom, AI lektor nad knihami, kartičky (SRS), testy, štatistiky a focus timer.

## Lokálne

```bash
npm install
cp .env.example .env.local   # doplň ANTHROPIC_API_KEY
npm run dev                  # http://localhost:3100
```

Databáza je lokálna PGlite v `.data/` (vytvorí sa a naplní sylabom sama).

## Nasadenie (Vercel + Neon)

1. Vytvor databázu na neon.tech a skopíruj connection string.
2. Importuj repo do Vercelu a nastav env premenné: `DATABASE_URL`, `APP_PASSWORD`, `SESSION_SECRET`, `ANTHROPIC_API_KEY` (voliteľne `AI_MODEL`).
3. Deploy. Build sám spustí migrácie a založí sylabus, ak je DB prázdna.

Poznámka: skenované PDF bez textovej vrstvy sa nezaindexujú (bez OCR).
