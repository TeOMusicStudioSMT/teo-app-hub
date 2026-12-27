# Drift report — CLAUDE.md (wycinek) · 2026-12-20

_Złota rybka: recenzent bez kontekstu rozmowy (EGM drift report)._

> ✅ Załatane 2026-12-27: zapis kluczy transmisji tylko z maszyny, otwieranie Drukarni z portalu — testy w `tests/straz.test.mjs`.

Wybór: 8 pierwszych punktów „Mapy modułów”, których nie sprawdzał jeszcze żaden raport (51–54, 56–59 w kolejności CLAUDE.md). Oznaczenia: [BŁĄD KODU] = kod nie robi tego, co obiecuje opis; [OPIS] = opis nie nadąża za kodem. Dwa [BŁĄD KODU] wynikają z czytania kodu — na żywo ich nie sprawdzano. Wpisy Straży dla Wideopodcastu i gałąź `sec-fetch-site` Klaudiusz potwierdził sam, czytając `services/StrazMostu.js`.

## 🎼 0.00G Orchestra / Opodysk Score Visualizer
- [OPIS] Punkt nadal opisuje etykiety telemetrii „EPOCH n · sekcja / STEP / GRAVITY”. Silnik pisze HACT n · TACT n · 0.00G z nagłówkiem `NAGLOWEK_PARTYTURY` — `TeO_Music_Studio/src/lib/partytura000g.ts:3`, `:237` (`` `${d.slowoAktu ?? 'HACT'} ${akt.nr}` ``), `:252` (`napis(c, 'TACT', …)`). Ten fragment przeczy też punktowi „📖📜 Księga, Manuskrypt PDF…”, według którego EPOCH, STEP i GRAVITY są zakazane.
- Reszta się zgadza: trzy kopie `partytura000g.ts` są identyczne (md5), są trasy `…/opodysk/partytura` (limit 1500 MB) i `…/wideo`, jest `PLIK_PARTYTURY`, działa próg 90% i jedno nagranie naraz.

## 🌿🌌 Żywa Księga Wielowymiarowa
- [BŁĄD KODU] Drukarnia otwierana z portalu najpewniej dostaje od Straży 401.
  - Portal otwiera `http://127.0.0.1:3001/api/galezie-ksiag/drukarnia?…` z https teostory.studio przez `window.open(…, 'noopener')` — `TeOStory.studio-on-demaind/src/ZyweWpisy.tsx:55`.
  - Takie przejście nie niesie Origin ani Referera (https→http), a przeglądarka wysyła `Sec-Fetch-Site: cross-site`. Straż zwraca wtedy „obce” — `services/StrazMostu.js:347`.
  - `/api/galezie-ksiag` jest na liście tylko-lokalnych — `services/StrazMostu.js:131`. Wynik: 401 BRAK_KLUCZA — `services/StrazMostu.js:409-417`.
  - Test woła drukarnię z Node bez nagłówków przeglądarki (`tests/ksiega-wielowymiarowa.test.mjs:171`), więc tego nie złapie.
- Reszta się zgadza: stałe (3 wypożyczenia, 1 h, ≤ 3 czekające, ≥ 20 i ≥ 300 znaków), `trescGalezi`, pliki w `teostory/`, `SCIEZKA_TEOSTORY`, `SCIEZKA_GALEZI_KSIEGI`, źródło Izby `galezie`, `naStale`.

## 📥 Własny Manuskrypt
- [OPIS] Opis mówi „jedno ponowienie” głosu, a kod robi 3 próby: `services/WlasnyManuskrypt.js:32` (`PROB_GLOSU = 3`) i pętla w `:469`.

## 📚🏛️ Federacja Wydawnicza teostory.studio
- No drift detected.

## 📦 Brama paczek dnia One Jo-Puso
- No drift detected.

## 📡🎛️ Wideopodcast 1/1
- [BŁĄD KODU] Według opisu „ZAPIS klucza zostaje przy maszynie”, ale kod tego nie wymusza.
  - Na liście `SCIEZKI_TYLKO_LOKALNE` są tylko `/api/studio-podcast` i `/api/studio3d`. Żadna ścieżka `/api/studio/…` tam nie trafia — `services/StrazMostu.js:122,124`.
  - Trasy `POST /api/studio/rtmp-key`, `POST|DELETE /api/studio/kanaly` i `/api/studio/pilot/strumien|stan` nie sprawdzają ani `req.lokalny`, ani `dostepStada` — `wiesio-bridge.js:14305, 14341, 14351, 14365, 14370`.
  - Każde zdalne żądanie z kluczem tunelu może więc zmienić klucze transmisji w `media_secrets.json`.
  - `WZOR_PILOTA_DLA_SPAROWANYCH` (`services/StrazMostu.js:288`) nie patrzy na metodę, więc obejmuje też `POST /api/studio/kanaly`.
  - Test `tests/pilot-studia.test.mjs:250-257` sprawdza sam wzór, a nie blokadę zapisu z zewnątrz.
- [OPIS] Lista `POLECENIA` ma jeszcze `orb-mozg` i `mikrofon-urzadzenie`, których opis nie wymienia — `services/PilotStudiaService.js:36-37`.
- [OPIS] 409 z `katedraSlucha: false` zwraca tylko `POST /api/studio/pilot` (`wiesio-bridge.js:14408-14413`). `GET /api/studio/stan` odpowiada 200 z `katedraSlucha: false` (`services/PilotStudiaService.js:184`).

## 🔮 Gość ORBA
- [OPIS] Opis mówi „13” testów, a `tests/orb-stan-pamiec.test.mjs` ma 18 wywołań `test(`.
- Reszta się zgadza: `OrbStan.js` bez importów, `LIMITY_MS`, `koniec-mowy` działa tylko ze `speaking`, limity pamięci 40/60/6, trasy, domyślne DELETE zdejmuje wymiany, Straż `/api/orb/pamiec`.

## 🧭 Stan Katedry
- [OPIS] Według opisu `system.pamiec` mają „wszyscy”, ale profil `jason` go nie ma — `services/Delegat.js:84`.
- [OPIS] Przy maszynie `POST /api/system/free` zamyka procesy także po nazwie (`names` → `taskkill /IM`). Ograniczenie „tylko po PID” dotyczy jedynie telefonu — `wiesio-bridge.js:6607-6626`.
