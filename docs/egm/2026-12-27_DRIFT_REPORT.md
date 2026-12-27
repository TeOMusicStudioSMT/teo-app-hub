# Drift report — CLAUDE.md (wycinek) · 2026-12-27

_Złota rybka: recenzent bez kontekstu rozmowy (EGM drift report)._

> ✅ Oba błędy Straży Mostu z tego raportu załatane 2026-12-27 (`czyTylkoLokalna`, wpis `/api/gry`) — testy w `tests/straz.test.mjs`.

Wybór: 8 pierwszych punktów „Mapy modułów” z emoji, których nie sprawdzał jeszcze żaden raport (linie 125–132 w CLAUDE.md). Oznaczenia: [BŁĄD KODU] = kod nie robi tego, co obiecuje opis; [OPIS] = opis nie nadąża za kodem; [BRAK W OPISIE] = istotna rzecz w kodzie, o której opis milczy.

Oba błędy Straży Klaudiusz odtworzył poza mostem: prawdziwy `services/StrazMostu.js` + Express 5.2.1 z repo + puste trasy na losowym porcie. Żywego mostu ani tunelu nie dotykano. Pozostałe ustalenia pochodzą z czytania kodu. `../` = katalog `ToO APP`.

## 🔄 Aktualizator
- [BŁĄD KODU, wspólny dla całej Straży] Trasy „tylko maszyna” da się wywołać zdalnie, zmieniając wielkość liter w adresie. Potrzebny jest poprawny klucz sesji.
  - Straż porównuje `req.path.startsWith(p)` z rozróżnianiem liter — `services/StrazMostu.js:449`. Express dopasowuje trasy bez rozróżniania, a most tego nie zmienia (grep `case sensitive|app.set(|app.enable(` w `wiesio-bridge.js` = 0).
  - Próba z nagłówkiem tunelu i kluczem: `POST /api/aktualizacja/zastosuj` → 403, `POST /Api/aktualizacja/zastosuj` → przechodzi; tak samo `/api/gry/instaluj` → 403 i `/API/gry/instaluj` → przechodzi. Bez klucza zawsze 401.
  - Trasa `zastosuj` nie ma własnej blokady `req.lokalny` — `wiesio-bridge.js:12259-12262`; `/api/gry/instaluj` też nie — `services/PaczkiGier.js:696-699`. `/api/straz/klucz` ma własną (`wiesio-bridge.js:709-710`), więc klucz tą drogą nie wycieka.
  - Zaufana strona publiczna (origin `https://otakos.wtf`, `https://teo.center`) omija listę tak samo bez klucza, ale tylko dla GET; zapis dalej dostaje 403.
- [OPIS] Opis kończy łańcuch słowem „restart”, ale kod sam niczego nie restartuje: panel prosi, by zamknąć okna i odpalić START — `components/AktualizacjaKatedry.tsx:121`.
- [OPIS] Według opisu `wersja.json` „w paczce i na stronie” ma `sha256` i `bajtow`. Ma je tylko plik strony — `scripts/Miniaturyzator.ps1:200-203` (paczka) i `:233-238` (strona).
- [BRAK W OPISIE] Paczka niesie `_OtakOs_AI/bin`, `workflows` i małe pliki z korzenia (`scripts/Miniaturyzator.ps1:104-121`), ale Aktualizator uznaje każde `_OtakOs_*` za chronione (`services/Aktualizator.js:61`). Nowe grafy ComfyUI trafią więc tylko do świeżej instalacji, nie do aktualizowanego węzła.
- [BRAK W OPISIE] `cofnij()` działa tylko w trybie `paczka` — `services/Aktualizator.js:270`.

## 🌍 Tłumacz
- [BŁĄD KODU] Dla angielskiego i włoskiego przełącznik ukrywa stan „🌍 tłumaczę…” i błąd (`!reczny`) — `components/LanguageToggle.tsx:15,31`. W tych językach model też tłumaczy resztę ekranu — `lib/i18n.tsx:87-88`. Gdy tłumaczenie padnie, część ekranu zostaje po polsku bez komunikatu.
- [OPIS] Zbieranie i podmiana tekstów siedzą dziś w `lib/tlumaczRdzen.js:60-239`; wskazany w opisie `lib/tlumaczDom.ts` to 23-liniowa nakładka dla Huba.
- [OPIS] Bez `OTAKOS_TLUMACZ_MODEL` tłumaczy model przydzielony Joannie, a silnik Katedry jest dopiero zapasem — `wiesio-bridge.js:12239`, `:11501`; `services/MozgKatedry.js:48`.
- [BRAK W OPISIE] Tłumacz działa też w apkach: most dokleja skrypt do stron `/apps/`, `/apki/`, `/swiat/` — `services/TlumaczApek.js:13-44`, `wiesio-bridge.js:650,667,684,689,691`.

## 🏝️ Paczki gier
- [BŁĄD KODU] `GET /api/gry` ma być tylko dla maszyny, a nie jest. Na liście stoi `'/api/gry/'` z ukośnikiem na końcu, więc samo `/api/gry` pod nią nie podpada — `services/StrazMostu.js:146`, `:449`.
  - Próba: tunel z kluczem → 200; origin `https://otakos.wtf` bez klucza → 200; tunel bez klucza → 401.
  - Trasa oddaje nick, listę gier, liczbę gości i stan placu — `services/PaczkiGier.js:639-641`.
  - Test `tests/paczki-gier.test.mjs:156` sprawdza zdalnie tylko `POST /api/gry/udostepnij`, więc tego nie łapie.
- [OPIS] Opis podaje `payload.platnosc: 'reczna'`, kod 409 `PLATNOSC_RECZNA` i „przelewu GRV między Katedrami nie ma, etap 4”. W kodzie jest `'przelew-katedr'` (`services/PaczkiGier.js:650`) i 409 `PRZELEW_KATEDR` (`wiesio-bridge.js:19875`), a przelew opisuje punkt 💳. Nieaktualne są też komentarze w `services/PaczkiGier.js:647` i `wiesio-bridge.js:19874`.
- [OPIS] Przy grze z sieci stoi „💳 Kup i zainstaluj”; „📥 Zainstaluj” pojawia się dopiero w ofercie gry darmowej albo opłaconej — `components/special/GryKatedr.tsx:152,166`.
- [BRAK W OPISIE] `OTAKOS_PACZKA_KBPS` ogranicza każde połączenie osobno, nie całe łącze — `services/PaczkiGier.js:597`.

## 📋 Podpisana lista plików gry
- No drift detected.

## 💳 Rozliczenia Katedr
- [BRAK W OPISIE] „↻ Ponów” wysyła to samo zlecenie ze starym czasem i podpisem — `services/RozliczeniaKatedr.js:166-172`. Jeśli sprzedający go wcześniej nie zaksięgował, a minęła godzina, odmówi i GRV wrócą (`zwrot`, `:129-132`); trzeba złożyć nowe zlecenie.
- [BRAK W OPISIE] Ten sam moduł obsługuje Sklep Pokojów: druga instancja, trasa `/wizytowka/pokoj/<id>/platnosc`, `OTAKOS_WYDAWCA_POKOJOW`, `OTAKOS_PROWIZJA_POKOJOW` — `wiesio-bridge.js:9651-9675`, `services/StrazMostu.js:170`. CLAUDE.md nie wspomina o nim nigdzie (grep `Sklep Pokoj|SklepPokoj` = 0).

## 📱 Lekkie bryły dla telefonu
- [BRAK W OPISIE] Lekkie kopie powstają tylko przy „udostępnij”, a gość dostaje je po samej nazwie pliku, bez porównania z bieżącym `dist` — `services/PaczkiGier.js:333`, `:374-379`. Po przebudowie gry bez nowej paczki komputer widzi nową bryłę, a telefon starą.

## 👥 Plac obecności
- No drift detected. (Stan placu wychodzi jednak przez lukę `GET /api/gry`, opisaną w 🏝️.)

## 🪪 Wizytówka w sieci otakos.wtf
- [OPIS, mylący] Opis podaje domyślny `OTAKOS_REJESTR_URL` = `https://otakos.wtf/api/katedry/meldunek`. W kodzie to `https://otakos.wtf/api/katedry`, a `/meldunek` dokleja kod — `services/Wizytowka.js:32,194`.
  - Kto ustawi zmienną według opisu, wyśle meldunek na `…/meldunek/meldunek`.
  - Końcówkę zdejmują tylko `wiesio-bridge.js:9568,12427` i `services/RingTaneczny.js:189`; `wiesio-bridge.js:9549,9558,9616` już nie.
- [OPIS] „`czyWizytowka`, bez klucza, tylko GET/HEAD” jest nieaktualne: funkcja przepuszcza też POST, m.in. skrzynkę TOST, plac, ring, arenę, płatności, zakupy i zgłoszenia ksiąg — `services/StrazMostu.js:215-251`.
- [OPIS] Strona nie opiera się tylko na `katedry-zatwierdzone.json`: rejestr łączy go z zarządcą i jego podpisaną listą — `../katedra-otakos_-v_zero/server/rejestr.mjs:355-366`. W samym pliku `katedry` jest dziś puste.
- [BRAK W OPISIE] Wizytówka niesie publicznie pole `gra` (postęp i zadania Teterhii) — `services/Wizytowka.js:149-150`.

## Niesprawdzone
- Zachowanie żywego mostu i tunelu oraz to, która wersja strony otakos.wtf jest wdrożona (czytane lokalne repo).
- Testów Katedry w tym przebiegu nie uruchamiano.
