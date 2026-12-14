# 🌍 Światy Katedry: jeden silnik, trzy światy, Stado Światów. Projekt v2 (po przeglądzie złotych rybek)

_Suweren 2026-12-14: „zamiast wybierać jedną grę, budujemy fundament pod wszystkie 3 światy naraz na jednym wspólnym silniku w TeO Games Studio, a potem oddajemy ich rozwijanie naszemu »Stadu Katedry«”._
_Decyzja Suwerena 2026-12-14: zmiany Stada w pokojach idą **przez Izbę zgód** i wchodzą dopiero po ✓._
_Metoda Elephant-Goldfish: v1 napisał słoń (Klaudiusz); przegląd kroku 5 zrobiły trzy złote rybki bez rozmowy (architektura, gotowość wdrożenia, zakres) — v2 przyjmuje ich uwagi sprawdzone w kodzie. Decyzja: Suweren._

## ‼️ Co zmieniło się po przeglądzie (v1 → v2)

- **Zapis po ✓ już istnieje.** Kopia do historii, wersja, zapis atomowy, `dist`, dziennik i szyna to `PokojeSwiatow.zapisz` z kroku 4. Stado tylko składa manifest i woła `zapisz` — zero drugiej drogi zapisu, „dziennik” skreślony z kroku 5.
- **Zmiana Stada tylko DODAJE** (≤ 3 obiekty, ≤ 2 światła). Nie przesuwa, nie zmienia, nie usuwa; skarby, przejścia, dialogi, `start`, `wymiary`, `muzyka` nietykalne. Limity zmiany żyją w moście (`sprawdzZmiane`), NIE w bliźniaku walidatora — ten dotyczy każdego manifestu, też ręcznego.
- **Limit trójkątów jest prawdziwy, nie „na oko”.** Bryły TRELLIS mają ~1 mln trójkątów. Most liczy je `GlbTekstury.scianyGlb`; budżet z pomiaru dzisiejszych pokojów.
- **Bez zrzutów w v0.** Gra nie ma trybu „manifest próbny”, a `zrzutGry` czeka tylko na `window.__gra` (stan `laduje` od pierwszej klatki) — zrobiłby zdjęcie pustej sceny. Karta w Izbie jest tekstowa, ryzyko zakrywa „cofnij”. Zrzuty = osobny krok po v0.
- **Bramka = jedna propozycja naraz + wolna karta** (`kartaZajeta`). Sondy ZleceniaStada i ComfyUI wycięte: upiększanie nie używa GPU poza modelem, a ZleceniaStada nie wystawia stanu kolejki.
- **Pokój wskazuje się wprost** (`{swiat, pokoj}`), bez rotacji i kursora — rotacja przyjdzie z przebiegiem nocnym (etap 2).
- **Bez przycisku w Hubie w v0.** Trasa dla Głównego / `katedra.mjs`, zgody w jednej Izbie (StoL). Precedens Warsztatu.
- **Schemat w §1 poprawiony** — opisywał pola, których w kodzie nie ma (`skala`, `dialogi`, `poklad.json`). Jedyne źródło prawdy: `manifest.ts` i jego bliźniak.
- **Krok 4 najpierw na żywym moście**, bo krok 5 na nim stoi.

## 0. Co już jest (stan 2026-12-14)

- **One Jo-Puso** (`_OtakOs_Apki/one-jo-puso`) to działająca gra kafelkowa o żegludze: morze, statek, mgła wojny, karty, zapis.
  - Pokoje (Karczma, Pokład) to **nowy tryb**. One Jo-Puso nie jest przebudowywane.
  - W etapie 2 z mapy da się wejść do Karczmy.
- **Katedra 0.00G** nie ma jeszcze projektu. Powstaje jako paczka danych.
- **TeOgochi** ma swoje projekty (`teogochi-world-…`, `teogochi-panel-forge`). Zostają, jak są.
- **Wzór Stada już istnieje:**
  - `services/WarsztatStada.js`: przebieg raz na noc, 1 propozycja, zrzuty teraz/po, kopia `przepis.poprzedni.json`, `bazaWersji`, wygaśnięcie po 7 dniach,
  - `services/IzbaZgod.js`: kontrakt źródła `zrodloIzby`, czyli `czekajace()` + `decyduj()`, ✓ także z telefonu przez StoL,
  - `services/ZleceniaStada.js`: jedna kolejka GPU, po kolei.
- **Lokalny Kodeks (Qwen3-Coder 30B) poległ na obu krokach kodu One Jo-Puso.** Dlatego:

> **Zasada nr 1: Stado zmienia tylko DANE (manifesty pokojów, dziennik), nigdy kod silnika.**
> Zmianę danych da się sprawdzić walidatorem, skopiować przed zapisem i cofnąć jednym kliknięciem.

## 1. Struktura

```
_OtakOs_Apki/swiaty-katedry/          JEDEN projekt Vite + three.js (jak One Jo-Puso), serwowany /apki/swiaty-katedry/
  src/silnik/
    manifest.ts     typ pokoju + walidator (BLIŹNIAK w moście, test porównuje oba, jak oczyscPrzepis)
    pokoj.ts        manifest → scena: bryły (GLTFLoader), światła, granice
    ruch.ts         WASD / klik, kolizja z prostokątem pokoju
    interakcja.ts   podejdź + E → akcja obiektu (dialog / skarb / przejście)
    skarby.ts       zbieranie, stan per świat (localStorage, potem most)
    dialogi.ts      drzewko z JSON
    muzyka.ts       pętla pokoju, przejścia
  src/main.ts       ?swiat=<id>&pokoj=<id>
  public/swiaty/
    one-jo-puso/    swiat.json, dialogi.json, pokoje/karczma.json, pokoje/poklad.json
    katedra-000g/   swiat.json, dialogi.json, pokoje/zimowa-nawa.json
    teogochi/       swiat.json, dialogi.json, pokoje/komnata-skladnicy.json
  dziennik/<swiat>.json                    „co nowego”, wpis po każdym ✓
  historia/<swiat>/<pokoj>/v0007.json      kopia PRZED każdą zmianą (poza public, nie trafia do paczki)
```

**Manifest pokoju:** jedynym źródłem prawdy jest `src/silnik/manifest.ts` (format `pokoj-1`) i jego bliźniak `services/SwiatyKatedry.js` (`POLA`, `LIMITY`, `KSZTALTY`). W skrócie:

```
{ format: "pokoj-1", id, swiat, wersja, nazwa, autor_zmiany?, wymiary: {x, z, wys}, wyglad, start,
  swiatla: [{ id, rodzaj, kolor, moc, ... }],
  obiekty: [{ id, bryla: "skladnica:bryly/<id>/<plik>" | ksztalt, poz, obrot?, wysokosc?, kolizja?, akcja? }],
  skarby:  [{ id, bryla, poz, ukryty?, podpowiedz? }], muzyka? }
```

Dialogi leżą w `dialogi.json` świata, nie w pokoju. Pokój `poklad` jeszcze nie istnieje.

- Bryły to **odnośniki do Składnicy Katedry** (`_OtakOs_Assety/bryly`), bez kopii.
- Podczas pracy gra ładuje je przez trasę mostu `/api/skladnica/bryly/<id>/plik/<plik>`.
- Przy pakowaniu (`PaczkiGier`) krok „zbierz” kopiuje użyte GLB do `public/assety` funkcją `Skladnica.doGry()`.
- Nowe bryły z Fabryki 3D (`tools/fabryka3d/img2glb.mjs`) same trafiają do Składnicy. Zob. `tools/fabryka3d/README.md`.

## 2. Stado Światów v0 (most: `services/StadoSwiatow.js`, kształt `utworzWarsztat`)

```
POST /api/swiaty-katedry/stado/zaproponuj {swiat, pokoj}     (Straż: maszyna; woła Główny / katedra.mjs)
  → BRAMKA: żadna propozycja `robi`/`do_zgody` w całej Katedrze · karta wolna (kartaZajeta)  — inaczej 409 z powodem
  → odpowiedź od razu {id, stan: 'robi'}; dalej w tle
  → Paleta (tylko wyklute, model przydziału) dostaje: kartę persony, blok „upiększanie pokoju”, kanoniczny manifest,
    katalog dozwolonych brył z trójkątami, limity — opis pól z eksportów walidatora, nie z ręcznego tekstu
  → odpowiedź JSON `wylowJson` → ZMIANA → zastosujZmiane → sprawdzZmiane + oczyscManifest + spojnosc
    zła = jedna poprawka z listą błędów, druga zła = `blad` z powodem, nic nie zapisane
  → propozycja `do_zgody` (zmiana + gotowy manifest „po” + bazaWersji + uzasadnienie)
  → źródło Izby `swiaty`: karta tekstowa („dodaje: <nazwa> (bryła …) przy x, z · światło …” + uzasadnienie), ✓/✕ zdalnie
  → ✓ = PokojeSwiatow.zapisz(swiat, pokoj, manifestPo, {wersjaBazowa, autor: 'stado:paleta', opis: uzasadnienie})
       zapisuje DOKŁADNIE to, co było na karcie; historia, dist, dziennik, szyna dzieją się w zapisz
       409 (ktoś zmienił pokój) → `wygasla` „nieaktualna — poproś ponownie” · 400 (np. bryła zniknęła) → `blad` z listą
    ✕ = powód zostaje w pliku propozycji (pamięć gustu: etap 2)
  → cofnięcie: istniejące POST /api/swiaty-katedry/:swiat/:pokoj/cofnij — decyzja Suwerena wprost, nie przez Izbę
```

**ZMIANA** (jedyny format, tylko dodawanie):

```
{ dodaj: { obiekty: [≤ 3], swiatla: [≤ 2] }, uzasadnienie: "≤ 400 znaków" }
```

**`sprawdzZmiane(stary, nowy, katalog)` — limity zmiany Stada (tylko w moście):**
- istniejące id nietknięte, a poza dopisanymi obiektami i światłami manifest „po” = „teraz” (porównanie postaci kanonicznych);
- nowe id nie zderzają się z istniejącymi;
- nowy obiekt: `bryla` tylko z katalogu dozwolonych, bez `akcja`, `kolizja: false` wymuszone (nie zamuruje gracza ani drzwi);
- środek nowego obiektu ≥ 1,2 j. od `start` i od każdego obiektu z `akcja`, ≥ 0,5 j. od ściany;
- nowe światło: moc ≤ 3 (bliźniak pozwala do 20 — pojedyncze światło Stada nie może oślepić pokoju);
- **trójkąty**: nowa bryła ≤ 150 tys.; pokój po zmianie ≤ 1,5 mln (zmierzone 2026-12-14: Karczma 166 tys., Zimowa Nawa 1,26 mln, Komnata 1,18 mln — obie płynne); liczone `GlbTekstury.scianyGlb`, pamięć po ścieżce i czasie pliku;
- Składnica OBOWIĄZKOWA: na drodze Stada brak katalogu `bryly` = odmowa (dziś `spojnosc` go po cichu pomija).

**Katalog dozwolonych brył** = bryły rekwizytów już stojące w pokojach tego świata + krótka lista wpisana w kodzie. Postacie z dialogami (Wiesio, Kapitan, Jadziunia…) i bryły oznaczone jako zepsute (`skrzynia-kustosza-z-drewna-i-mosiadzu-z`) — nigdy.

**Propozycje:** `_OtakOs_Wymiar/stado-swiatow/propozycje/s-<8 hex>.json`; stany jak w Warsztacie: `robi → do_zgody → przyjeta | odrzucona | wygasla | blad`; `robi` bez pracy w pamięci po restarcie mostu = `blad` (duch); 7 dni bez decyzji = `wygasla` (liczone przy odczycie). Bez XP i JaJa w v0.

**Miary v0:** odsetek propozycji przechodzących sprawdzenie za pierwszym razem, odsetek ✓, czas do decyzji. Przebieg nocny (etap 2) dopiero, gdy ✓ pokażą, że propozycje są przyjmowane — inaczej noc tylko zapełni Izbę.

**Po v0, każde z osobnym przeglądem:** zrzuty „teraz / po” (tryb `?proba=<id>` w grze z manifestem z trasy mostu, czekanie na `stan === 'gra'` i komplet brył, kadr z góry; sprawdzenie AABB z `window.__gra.elementy`), panel Światów w Hubie, zmiana i usuwanie obiektów.

**Rodzaje zadań, wdrażane po kolei:**
1. **upiększanie**: rekwizyty i światła z istniejących brył Składnicy, bez GPU (etap 1),
2. **skarby i sekrety**: nowa bryła z Fabryki 3D do Składnicy, potem ukrycie w pokoju (etap 2, GPU, kolejka),
3. **wnętrza**: skorupa lub meble z 3D New Era przez MCP, potem GLB do Składnicy (etap 2).

⚠️ Przed etapem 2 trzeba sprawdzić licencję generatora obrazów w Assety3D (FLUX.2: który wariant?). Wersje niekomercyjne nie nadają się do sprzedawanych gier.

## 3. Etap 1: kolejność

1. **Manifest i walidator** (`manifest.ts` + bliźniak w moście + test zgodności). Na tym stoi wszystko dalej.
2. **Szkielet silnika na Karczmie:**
   - ruch, interakcja, 1 skarb, 1 dialog, muzyka,
   - bryły ze Składnicy (m.in. `wiesio-lacznik-wersja-do-gry`),
   - test w przeglądarce.
3. **Zimowa Nawa i Komnata Składnicy:**
   - same dane, bryły rozstawione ręcznie,
   - skorupy pokojów z New Era jako GLB do Składnicy.
   - Stan 2026-12-14: dane obu pokojów gotowe (drzwi łączą Nawę, Komnatę i Karczmę), test sprawdza każdy pokój
     (walidator, dialogi, przejścia, bryły, muzyka). Skorupy z New Era czekają: narzędzia New Era nie były podłączone w sesji.
     Bryła `skrzynia-kustosza-z-drewna-i-mosiadzu-z` ma zepsutą teksturę (fioletowa mozaika), do przerobienia w Fabryce 3D.
4. **Trasy mostu** (bez agentów):
   - odczyt i zapis manifestu z `wersja`,
   - kopia do `historia`,
   - cofnij,
   - dziennik.
   - Stan 2026-12-14: `services/PokojeSwiatow.js` + trasy `/api/swiaty-katedry` (Straż: tylko maszyna):
     `GET /api/swiaty-katedry`, `GET|PUT /:swiat/:pokoj` (`{manifest, wersjaBazowa, autor, opis}`; 409 z `aktualna`),
     `GET /:swiat/:pokoj/historia[/:wersja]`, `POST /:swiat/:pokoj/cofnij {wersjaBazowa, doWersji?}`, `GET /dziennik/:swiat`.
     Zapis = walidator + spójność z dyskiem (Składnica, muzyka, dialogi, przejścia), kopia `historia/v000N.json` przed zmianą,
     `public` i `dist`, dziennik, szyna. Cofnięcie = stara treść jako NOWA wersja. Testy: `tests/pokoje-swiatow.test.mjs`.
     Na żywym moście sprawdzone 2026-12-14 (krok 5a, po restarcie): Karczma v1 → zapis v2 (kopia `v0001`, `dist`, gra serwuje
     nową moc latarni) → 409 przy starej wersji → 400 przy złych wymiarach → cofnij = v3 z treścią v1 (porównane kanonicznie)
     → dziennik ma oba wpisy; gra w przeglądarce wczytuje v3, 5/5 brył, konsola czysta. Rewizor `--zywy`: jedyna porażka to
     `/api/kuznia-soup/doktor` (odpowiada po ~28 s, limit Rewizora 8 s), niezwiązana z pokojami.
5. **Stado v0**:
   - 5a. ✅ (2026-12-14) restart mostu i sprawdzenie kroku 4 na żywo: PUT z `wersjaBazowa`, 409, zmiana widoczna w grze po odświeżeniu, cofnij, dziennik, `npm run rewizor -- --zywy`;
   - 5b. ✅ (2026-12-14) `services/StadoSwiatow.js`: `zaproponuj`, `zastosujZmiane`, `sprawdzZmiane`, `zrodloIzby` (`swiaty`), `decyduj`; rejestracja w Izbie obok Warsztatu; trasa `zaproponuj` (Straż: maszyna); polecenie w `katedra.mjs`;
   - 5c. ✅ (2026-12-14, 10 testów; 79/79 z krokiem 4, bliźniakiem, Strażą i Izbą) `tests/stado-swiatow.test.mjs` (atrapa modelu, kopia gry w katalogu tymczasowym): zły JSON → poprawka → `blad`; 4 obiekty, bryła spoza katalogu, postać, obiekt na `start`, za dużo trójkątów, zmiana istniejącego id → odmowa; ✓ → v+1, kopia w historii, wpis w dzienniku; ✓ po ręcznej zmianie → `wygasla`; 7 dni → `wygasla`; duch po restarcie; `czekajace()` tylko czyta; zamknięta bramka → 409;
   - 5d. ✅ propozycja (2026-12-14) jedna prawdziwa propozycja Palety na Karczmie, przez Izbę, na żywym moście.
     Paleta = `teogochi_yay` (gemma4 8B, lokalnie). Trzy pierwsze podejścia padły na formie, nie na treści — każde poprawione u źródła:
     (1) model dopisywał `kolizja` → pola nadpisywane przez `zastosujZmiane` są teraz przyjmowane (`NADPISYWANE`);
     (2) model brał „ksztalt” za wartość pola `bryla` → prompt dostał WZÓR odpowiedzi (`przyklad`), którego miejsca same
     przechodzą `sprawdzZmiane` w każdym prawdziwym pokoju (test pilnuje); (3) polskie litery w id → `idDoGry` (nazwa zostaje).
     Czwarta: `s-58e01fd7` → do_zgody w 21 s, za pierwszą próbą, karta w Izbie (🌍, ✓/✕ zdalnie), pokój nietknięty (v3).
     Treść słaba, ale uczciwa: stół z mapami „powtarzający funkcję obecnego”, „Lampka na ladę” zrobiona kształtem lady.
     Surowe odpowiedzi modelu zostają w pliku propozycji (`odpowiedzi`) do diagnozy. Decyzja ✓/✕ należy do Suwerena.
   - Ustalenia z budowy 5b: katalog Stada = rekwizyty z Składnicy stojące w pokojach świata (bez postaci z dialogiem, skarbów,
     `ZEPSUTE` i brył > 150 tys.) + kształty proste (0 trójkątów) — dla One Jo-Puso to dziś tylko statek i kształty;
     trasy: `POST /api/swiaty-katedry/stado/zaproponuj {swiat, pokoj}`, `GET …/stado/propozycje`, `GET …/stado/katalog/:swiat`,
     `POST …/stado/:id/przyjmij|odrzuc` (montowane PRZED trasami pokojów); Główny: `katedra.mjs swiaty pokoje|upiekszaj|propozycje`.

**Etap 2:**
- skarby z Fabryki 3D,
- wnętrza z New Era,
- przebieg nocny,
- wejście do Karczmy z mapy One Jo-Puso,
- pamięć gustu z powodów ✕.
