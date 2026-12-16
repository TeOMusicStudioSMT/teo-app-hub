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

### 2a. Zrzuty „teraz / po” (pierwszy krok po v0; v2 po przeglądzie złotych rybek 2026-12-14)

**Po co:** 2026-12-14 Suweren dał ✓ z telefonu tylko po to, żeby ZOBACZYĆ efekt — karta w Izbie była samym tekstem,
a cofnięcie przyszło dopiero po obejrzeniu. Zrzut ma pokazać zmianę PRZED decyzją, na telefonie.

**Co zmienił przegląd (v1 → v2), sprawdzone w kodzie:**
- **Kadr na zmianę, nie na pokój.** StoL kładzie obrazy obok siebie (`StolEkrany.kt` `weight(1f)`) — każdy ma pół karty.
  Karczma ma 12 m: rekwizyt 0,6 m na kadrze całego pokoju to kilka punktów. Pierścienie wypadają — zbliżenie mówi więcej.
- **Manifest w adresie, bez nowej trasy** (jak `przepisJson` Warsztatu): manifest pokoju to ~6 KB po zakodowaniu.
  v1 miała trasę `…/stado/<id>/manifest`, która w trakcie poprawki nie miałaby skąd wziąć kandydata (`manifestPo`
  jest w propozycji dopiero przy `do_zgody`). Bez trasy znika też `manifestPrzed` w propozycji: „teraz” = `m` z `praca`.
- **Sprawdzanie AABB z przeglądarki wypada** (osobny krok: rozmiar bryły liczony z GLB w moście, w `sprawdzZmiane`).
  Wiązało bezpieczeństwo zmiany z tym, czy Chrome wstał. Zostaje tylko UWAGA na karcie, gdy nowa bryła się nie wczytała.
- **Mgła wyłączona w kadrze** — Zimowa Nawa ma `mgla 0.25` (`FogExp2`), z kamery nad pokojem zostałaby szara plama.
- **Tożsamość zrzutu**: stary `dist` zignorowałby nowe parametry i spokojnie dojechał do `stan: 'gra'` z Karczmą
  z pliku. Gra odsyła `znak` z adresu do `__gra.znak`, warunek go żąda — stara gra = timeout z powodem, nie złe zdjęcie.
- **Wyścig**: `stan: 'gra'` i licznik brył są ustawiane w każdej klatce, `__gra.elementy` dopiero po `pokoj.gotowe`.
  Warunek czeka na `elementy`.
- Lokalna strona gry DOSTAJE bryły ze Składnicy (sprawdzone: `GET /api/skladnica/plik/…` z Referer `/apki/…` = 200).
  Komentarz w `WarsztatStada.js` („gra pod puppeteerem nie dostaje /api”) dotyczy Teterhii, nie tej gry.

**Gra (`_OtakOs_Apki/swiaty-katedry`; `npm run build` robi ten krok — most serwuje `dist` pod `/apki/swiaty-katedry/`):**
- `?probaJson=<manifest>&znak=<tekst ≤ 40>` — manifest z adresu zamiast z pliku; ten sam `oczyscManifest`, zły = ekran
  błędu (`stan: 'blad'`). Świat i pokój brane z manifestu (`swiat.json` i `dialogi.json` dalej z plików świata).
  `__gra.znak = znak`. Bez `probaJson` gra działa jak dziś.
- `?kadr=<x>,<z>,<r>` — stała kamera: cel (x, 1, z), `yaw` 0, `pitch` 55°, odległość tak, by koło o promieniu `r`
  mieściło się w pionie kadru przy FOV 55° (`d = r / sin(27,5°)`, min. 3 m); bez podążania za graczem, bez mgły, HUD,
  podpowiedzi i komunikaty ukryte; gracz zostaje (skala). Sterowanie wyłączone.
- Koniec ładowania: `__gra.stan === 'blad'` albo (`stan === 'gra'` i `Array.isArray(__gra.elementy)` i
  `bryly.gotowe + bryly.bledy.length === bryly.wszystkie`).

**Most:**
- `AppStudio.zrzutGry(id, { zapytanie, plik, warunek?, czekajMax? = 30 000, zwrocStan? })` — `warunek` = wyrażenie
  dla `waitForFunction` (domyślnie `!!window.__gra`, Warsztat bez zmian); `zwrocStan: true` → `{ plik, gra }`
  (domyślnie dalej sama ścieżka); `__gra.stan === 'blad'` → wyjątek z `__gra.bledy`, bez zdjęcia ekranu błędu.
- `StadoSwiatow` (cfg `zrzut`, w moście `AppStudio.zrzutGry('swiaty-katedry', …)`, `czekajMax` 120 000):
  RAZ, po przejściu walidacji i spójności (po pętli poprawek, przed `do_zgody`) — dwa zrzuty, „teraz” (`m`) i „po”
  (`manifestPo`), z tym samym `kadr`: środek i promień z pozycji nowych obiektów i świateł + 1,5 m marginesu,
  `r` ≥ 2,5 m. Znak = `<id>-teraz` / `<id>-po`.
- Karta Izby: `obrazy: [teraz, po]` (filtr `existsSync`, jak Warsztat), w opisie „podgląd: teraz → po (zbliżenie na
  zmianę)”; nowa bryła w `bryly.bledy` zrzutu „po” → dopisek „⚠ bryła X nie wczytała się — w grze będzie ramka”.
- Zrzut padł (brak puppeteera, brak `dist`, timeout, `stan: 'blad'`) = karta BEZ obrazów, z powodem (`uwagaZrzutu`);
  propozycja i tak idzie do Izby (zrzut to podgląd, nie bramka).
- Pliki `_OtakOs_Wymiar/stado-swiatow/zrzuty/<id>-teraz.png` i `<id>-po.png` (960×640) zostają z propozycją
  (jak w Warsztacie; ~100 KB, bez sprzątania w v0).
- Czas: propozycja jest w `robi` także na czas zrzutów (bramka „jedna naraz” trzyma). Chrome nie jest szeregowany
  z innymi użytkownikami puppeteera (Warsztat, PDF-y Jasona) — rzadkie, przyjęte. Mierzymy na Karczmie i Zimowej Nawie.

**Testy:** most — atrapa `zrzut`: dwa wywołania z tym samym `kadr`, znak w warunku, `probaJson` niesie manifest
„teraz”/„po”, karta ma 2 obrazy; zrzut rzuca → karta bez obrazów z powodem; bryła w `bledy` → dopisek; pętla poprawek
nie woła zrzutu; `zrzutGry` dalej oddaje ścieżkę bez `zwrocStan` (Warsztat). Funkcja kadru (`kadrZmiany`) czysta,
testowana wprost. Gra nie ma uprzęży testów — tryb próby sprawdzany prawdziwym zrzutem z mostu.
Na żywo (miara celu): propozycja na Karczmie z prawdziwymi zrzutami → czy rekwizyt widać na telefonie bez powiększania.

**Poza zakresem:** AABB/rozmiar bryły z GLB (osobny krok), pierścienie, zrzuty w Hubie (panel Światów), porównanie pikseli.

**✅ Zbudowane 2026-12-14.** Gra: `probaJson`/`kadr`/`znak` w `src/main.ts`; most: `zrzutGry {warunek, czekajMax, zwrocStan}`,
`StadoSwiatow` (`kadrZmiany`, `warunekZrzutu`, para zrzutów po walidacji, jedno ponowienie przy zerwanym Chrome).
Zmierzone (samo zdjęcie, SwiftShader 960×640): Karczma 5,7–6,0 s, Zimowa Nawa 7,4 s, Komnata 10,8 s — komplet brył
w każdym. Na żywym moście: propozycja z modelem i dwoma zrzutami 29 s, karta Izby `obrazy: 2`, trasa obrazu 200.
**Lekcje:** (1) pierwszy zrzut w moście padł raz „Target closed” przy zdjęciu, następne 3 przeszły — stąd ponowienie;
przyczyny nie znam. (2) Kadr „na zmianę” bywa całym pokojem: Paleta rozrzuca rzeczy po kątach (−5…3,5 m), więc r ≈ 6 m
i mała rzecz (mapy 0,1 m) to kreska — ale szafę 1,8 m wstawioną tuż przy postaci widać od razu, i o to chodziło.
Czy wystarcza na telefonie — ocena Suwerena w StoL. NIE było: oglądu na telefonie.

### 2b. Obrys brył z GLB ✅ (2026-12-14, wynik przeglądu §2a)

Stado sprawdzało tylko ŚRODEK nowej rzeczy; szafa 1,8 m (2,6 × 1,9 m na podłodze) przeszła, choć weszła w stół kapitana
i dotykała kapitana. Teraz `bledyMiejsca` (jedna funkcja dla `sprawdzZmiane` i wzoru w prompcie) liczy prostokąt na
podłodze jak gra: bryła — `GlbTekstury.obrysGlb` (narożniki min/max akcesorów POSITION przez macierze węzłów sceny,
z dekwantyzacją; bez min/max = null = odmowa „wybierz inną”), kształt — `OBRYS_KSZTALTOW` (bliźniak `ksztalty.ts`);
skala równa do `wysokosc`, obrót w STOPNIACH. Reguły (`LIMITY_ZMIANY`): krawędź ≥ 0,05 m od ściany, ≥ 0,6 m od startu,
≥ 0,3 m od postaci/drzwi/rzeczy do oglądania, nie wchodzi (> 5 cm) w istniejące ani w inne nowe rzeczy, nie sięga sufitu.
Komunikat niesie rozmiar („ma 3,96 × 0,96 m na podłodze i wchodzi w ścianę o 0,53 m”), prompt — rozmiary kształtów i brył.
**Sprawdzone:** obrys mostu vs `__gra.elementy` gry w trzech pokojach (49 elementów, obroty 25°/−30°/180°) — ≤ 3 cm,
poza `plyta` (most o 9 cm grubszy, ostrożniej). Przyjęta szafa `s-e78a606a` — nowe reguły ją odrzucają. Na żywo:
propozycja z tablicą 3,96 m odpadła z rozmiarem w powodzie, następna przeszła po poprawce.
**Przy okazji:** prompt mówił „obrot w radianach”, a gra liczy STOPNIE (wzór dawał `1.57` = 1,57°) — poprawione.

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

## 3. Escape Room — mechanika ✅ (2026-12-14, Suweren: „7-pokojowy Escape Room”, „Najpierw mechanika”)

Wygląd z obrazu Nano Banana = wzór klimatu, NIE tekstura (rzut z kamery psuje się przy ruchomej kamerze, wpala
postacie i światło, a napisy AI są zmyślone) → plan B (PBR + latarnie + plansze z napisem z manifestu) — osobny krok.

**Dane (bliźniak walidatora gra/most):** akcje `wskazowka {tytul, tekst, obraz: obrazy/<plik>}` i
`zagadka {pytanie, odpowiedzi ≤ 5, podpowiedz, po, daje (obowiązkowe)}`; każda akcja może mieć `wymaga` (≤ 6 flag)
i `zamkniete` (tekst przy zamkniętym, tylko z `wymaga`), `daje` mają dialog/opis/wskazówka/zagadka i skarb
(przejście nie). Puste pola znikają — stare pokoje mają ten sam kanoniczny JSON. Odpowiedź: `naOdpowiedz`
(bez wielkich liter, polskich znaków, nadmiarowych spacji) — jawnie w JSON-ie, to gra lokalna.
**Gra:** flagi świata w przeglądarce (`swiaty-katedry:flagi:<świat>`, `flagi.ts`), karta 2D (`karta.ts`: obraz,
tekst, pole odpowiedzi, 💡, Esc/Enter), 🔒 na podpowiedzi i komunikat `zamkniete`, HUD „🗝️ Odkrycia”, „↺ Od nowa”
(flagi + skarby świata). Próba Stada (zrzuty) zaczyna bez flag i nic nie zapisuje.
**Most:** `sprawdzLancuch` (czysta: od pokoju startowego zbiera flagi do skutku) → `PokojeSwiatow.zapisz` odmawia
400, gdy zmiana dokłada zagadkę bez wyjścia (stare usterki nie blokują niezwiązanych zmian), cofnięcie mówi to w
`uwagi`; spójność sprawdza obraz wskazówki; `GET /api/swiaty-katedry/lancuch/:swiat`. Stado nie dodaje akcji,
a rzeczy z akcją (też zagadki) omija z odstępem.
**Karczma v8 (SZKIC treści Klaudiusza, do oceny Suwerena):** mapa na stole kapitana (3 latarnie) + burta modelu
statku (4 nacięcia) → szuflada pod ladą, szyfr 34 → klucz z kotwicą → Drzwi na Pokład (opis: Pokład czeka jako
następny pokój). Przejście z ręki w przeglądarce: zamknięte → wskazówki → zła/dobra odpowiedź z klawiatury →
drzwi, flagi po przeładowaniu, „Od nowa”. **Uwaga:** klik-ruch idzie prosto (bez omijania) — przy ladzie stoi
Wiesio, przy stole kapitana ława; gracz obchodzi WASD. Testowe `?test`: `__gra.podejdz|idzNa|odpowiedz|zamknijKarte`.
**Dalej:** treść 7 pokoi (Suweren), wygląd B, ewentualnie szukanie drogi przy kliku.

## 4. Wygląd B — Karczma jako wzorzec ✅ (2026-12-14, Suweren: „Wygląd B (Hybryda PBR)… wzorcem pod pozostałe 6 pokoi”)

Render Nano Banana (`_OtakOs_Assety/budowle/karczma wnetrze.jpeg`) = wzór klimatu; nic z niego nie jest rzutowane.
**Manifest `motyw`** (bliźniak gra/most, opcjonalny — brak = stary gładki wygląd, stare pokoje bez zmian w JSON):
`{podloga, sciany: gladka|deski|kamien|tynk, cokol: materiał|null, cokolWys, belki, cienie, ekspozycja 0,3–3}`.
Kolory zostają w `wyglad` — motyw mówi, Z CZEGO jest pokój. Światło `punkt` może mieć `latarnia: true` (oprawa
z płomieniem, ramię do ściany albo łańcuch do sufitu, migotanie, cień przy `cienie`). Kształt `tablica` (1,5 × 1
× wysokość) = plansza na ścianie: tytuł wskazówki (albo nazwa) + jej tekst na pergaminie (`plansza.ts`) — ten sam
obraz na ścianie i w karcie „Przeczytaj” (szersza karta, bez powtórzonego tekstu; `alt` niesie całą treść).
**Gra:** `tekstury.ts` — tekstury PBR liczone na płótnie z ziarna (barwa sRGB, szorstkość, bump; 2 × 2 m na płytkę,
UV w metrach): deski (styki, słoje, sęki, plamy), kamień (bloki, zaprawa, mech), tynk. Proste kształty z drewna
dostają fakturę desek. Ściana = grupa (płaszczyzny + belki z grubością) chowana, gdy kamera widzi ją od zewnątrz
(`pokoj.aktualizuj`), bo belki bliskiej ściany zasłaniałyby pokój. Cienie: PCF soft, 512 px na latarnię.
**Karczma v10:** deski + kamienny cokół 1 m + belki, 5 latarni (cienie), 3 tablice: Mapa Wyspy Piratów,
Znaki i Klucze, List gończy (treść = szkic Klaudiusza, flag nie dają; łańcuch v8 nietknięty, `problemy: []`).
List gończy przesunięty w v10 — ukryta Nuta Sosu stała bliżej i zabierała mu [E].
**Zrzuty przed / po:** `docs/designs/swiaty-katedry-zrzuty/karczma-przed-po-{gora,gracz}.png` (puppeteer, 1280×800).
**Dla pokoi 2–7:** skopiuj blok `motyw` i latarnie, zmień materiały i kolory `wyglad` (Zimowa Nawa: kamień +
tynk, chłodne latarnie, mgła; Ładownia: deski bez cokołu; itd.). Uwaga: `room6.jpeg` i `room7.jpeg` w `budowle/`
to TEN SAM plik (bajt w bajt) — jednego obrazu brakuje.
**Uczciwie:** tekstury są proceduralne (nie skany); wydajność na słabym telefonie niesprawdzona (5 cieni punktowych
= 30 przebiegów cienia na klatkę — przy problemach `cienie: false`).


## 5. RooM Companion — Faza 2: Towarzysz gra sam (projekt 2026-12-15, Suweren: „Tak, zaczynaj 2a”)

Gra nazywa się **RooM Companion** (Faza 1: ekran startowy, Panel Katedry AI, Drzewko z Nasiona — w grze od `5059ca1`).
Faza 2: człowiek patrzy, jak gra jego Katedralna AI (lokalna przez most albo z klucza: Gemini / Groq / GPT / własny adres).

**Zasada uczciwości.** Agent nie czyta manifestu (odpowiedzi, dobre położenia, kolejność kul, receptura). Dostaje
obserwację — to, co widać na ekranie i co przeczytał — i odpowiada JEDNYM ruchem z białej listy:
`uzyj(id)`, `podejdz(id)` (także do nazwanej ozdoby — kryjówki skarbów mówią „przy: Beczka piwa”), `idz(strona)` (pod ścianę / w kąt:
północ = −z, wschód = +x), `odpowiedz(tekst)`, `podpowiedz()`, `ustaw_tarcze([…])`, `warz([…])`, `wybierz(n)` (opcja rozmowy albo cel
Bramy — tylko pokoje, nigdy apki), `zanotuj(tekst)`, `zamknij()`.
Wszystko inne gra odrzuca. Tekst pokoju (także z linku gracza) to dane: może co najwyżej zmarnować kroki, a te mają twardy limit.

**Etapy.**
- **2a — zasady + API agenta + droga + Wyrocznia.** `src/silnik/zasady.ts`: reguły akcji (hasło, kurs, receptura, kule,
  pokrętła) wspólne dla gracza i agenta. `src/towarzysz/agent/`: obserwacja i wykonanie ruchu nad stanem świata;
  `trasa()` po siatce `dojscie.ts` (dziś klik idzie prosto i utyka). **Wyrocznia** — skryptowy agent, który zna
  rozwiązania, ale gra WYŁĄCZNIE przez API: przechodzi Prolog i pokoje Kreatora w Node. Nie przejdzie = błąd API, nie modelu.
- **2b — pętla z modelem.** Lokalny: `POST /api/towarzysz/krok` w moście (bez strumienia, schemat JSON dla Ollamy, model
  z listy Ollamy). Chmura: z przeglądarki kluczem z Panelu. Budżet: 60 kroków/pokój, 250/sesję; 2 złe ruchy → podpowiedź;
  10 bez postępu → pauza. Pamięć: notatki agenta + 8 ostatnich kroków. Testy z udawanym modelem.
- **2c — tryb oglądania.** `?towarzysz=1`: kamera za postacią, dymek `mysl`, dziennik, ⏸ ⏭ ⏹, 1×/2×/4×, „Przejmij
  sterowanie”. Przejście między pokojami przeładowuje stronę → stan biegu w `sessionStorage`, wznawia się sam.
- **2d — drzewko = zdolności.** Umiejętności poszerzają obserwację i pamięć (np. Runa: tekst rozpisany znak po znaku,
  Zębatka: pamięć wypróbowanych położeń, Klucz: czego wymagają drzwi, Zegar: więcej kroków), nigdy nie dają odpowiedzi.
  Odkrycia agenta karmią Nasiono. Potem **Arena**: te same pokoje z Kreatora dla kilku modeli.

**Otwarte decyzje Suwerena:** (1) czy odkrycia agenta liczą się do tego samego Nasiona (propozycja: tak, z dopiskiem
źródła 🤖/🧍); (2) chmura z przeglądarki czy przez most (propozycja: przeglądarka); (3) pokoje startowe agenta
(propozycja: najpierw Kreator, potem Prolog).

**2a ✅ (2026-12-15).** `src/silnik/zasady.ts` (karta, kule, pokrętła i agent mają jedne reguły i jedne komunikaty);
`dojscie.ts`: `zbudujSiatke` + `trasa()` — gracz w grze chodzi trasą (klik w rzecz i w podłogę obchodzi przeszkody;
siatka z prawdziwych brył); `src/towarzysz/agent/`: `ruchy.ts` (parser odpowiedzi modelu, biała lista), `widok.ts`
(uczciwy widok + tekst dla modelu), `miejsca.ts` (strony pokoju), `symulator.ts` (escape room w Node), `wyrocznia.ts`
(+ wspólna pętla `bieg`). Testy gry `npm test`: Wyrocznia przechodzi Prolog (7 pokoi, 3 światy, 14/14 skarbów,
139 kroków, 0 odmów) i 1029 pokoi z Kreatora (każdy motyw × mechanika/para × 3 ziarna, śr. 13 kroków, 0 odmów).
Dwie luki API znalezione przez Wyrocznię i zamknięte: kryjówki opisane stroną pokoju (`idz`) i ozdobą (`OTOCZENIE`).
Świat agenta W GRZE (adapter nad kartą i trasą, ruch czeka na dojście) przechodzi do 2c — tam jest tryb oglądania.

**2b + 2c zrobione (2026-12-15, Suweren: „Ruszaj dalej z 2b i 2c”).** Mózg `model.ts`: lokalny przez istniejący
`POST /api/ollama/pisz` (bez zmian mostu), Gemini/Groq/GPT/własny adres prosto z przeglądarki; jedna poprawka po złej
odpowiedzi, potem odmowa; po dwóch nieudanych „UWAGA” z ruchami, które mają sens. Parser wybacza to, co małe modele
robią naprawdę: JSON w gadaniu, synonimy pól (`opcja`→`n`, `id`→`cel`) i ruchów (`zabierz`→`uzyj`), cel z doklejoną
nazwą („kapitan "Kapitan Arkadiusz"”). `wGrze.ts`: ten sam kontrakt co symulator nad prawdziwą sceną (trasa, `dzialaj`,
karta, okno rozmowy); utknięcie = 4 s bez ruchu (nie zegar — w tle przeglądarka daje kilka klatek na sekundę).
`ogladanie.ts`: `?towarzysz=1`, osobny zapis `towarzysz.<świat>` (bez Paszportu, ostatniego pokoju i Nasiona), bieg
w sessionStorage (ruch zapisany przed wykonaniem — drzwi przeładowują stronę), dymek z myślą nad postacią, dziennik
(na telefonie pasek u dołu), ⏸ ⏭ 1×/2×/4× 🎮 Przejmij ↺ ⏹, budżety 60/pokój · 250/bieg · 10 bez odkrycia = pauza
z pytaniem. Panel: „▶ Towarzysz wchodzi do pokoju” (Karczma / Mini Katedra / ostatni pokój) i „🔗 Paruj z własną
Katedrą” (most + Ollama + model do gry wybrany sam: ulubione gemma4:e4b → 12b → …, bez `:cloud`, obrazów i embeddingów;
start lokalnego biegu paruje sam). Wynik gemma4:e4b w symulatorze Karczmy: 40 kroków / 27 odmów → po poprawkach
60 kroków / 8 odmów, kłódka „3-4” sama, 3 odkrycia; w grze: chodzi, czyta, zbiera skarby, na „szepcie zza beczek”
krąży i prosi o pomoc. Następny krok jakości: mocniejszy model albo podpowiedź „obejdź” w opisie strony pokoju.
