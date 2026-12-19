# 🏃 Playbook Nocnej Zmiany — „pokój z biegu”

> Suweren 2026-12-18: „playbook dla ekipy nocnej, która będzie rozkminiała nowe pokoje na danych z biegu —
> w biegach będą się pojawiały nowe rozwiązania”.
>
> Kod: `services/PokojZBiegu.js` (łańcuch), `services/BudowniczyPokojow.js` → `pokojZProjektu` (Izba),
> `services/NocnyBieg.js` (bieg), `services/KsiegaAI.js` (wpis + projekt), `services/EskapadyZebra.js` (filmy, Impresariat).
> Testy: `tests/pokoj-z-biegu.test.mjs`, `tests/budowniczy-pokojow.test.mjs`.

## Po co

Każdy bieg Towarzysza zostawia dane: które pokoje przeszedł, ile kroków, co było **najciekawsze** i **najtrudniejsze**
(wpis w Księdze AI). Na tych danych Towarzysz projektuje następny pokój. Ekipa nocna zamienia to w pętlę:

```
bieg → wpis + projekt z danych biegu → 📥 Izba zgód → ✓ Suwerena → pokój w projekty-ai → następny bieg startuje w nim → …
```

Nowe pokoje trafiają do kolejnych biegów, więc w biegach pojawiają się nowe układy zagadek i nowe rozwiązania.

## Ogniwo łańcucha (jedna noc = jedno albo kilka ogniw)

1. **Start** — `wybierzStart` (czyste):
   - pokój z `projekty-ai`, w którym jeszcze nie było biegu, ma pierwszeństwo (nowy pokój = test na żywo);
   - potem na zmianę: Mini Katedra (`one-jo-puso/mini-katedra`) i najrzadziej odwiedzany pokój z puli;
   - pusta pula = Mini Katedra. Ręcznie: `swiat` + `pokoj` razem.
2. **Bieg** — `NocnyBieg.zacznij`: świeża przeglądarka (czysta pamięć Towarzysza), nagranie każdego pokoju jako
   eskapada, Zebra montuje 16:9 i 9:16, na koniec Towarzysz wpisuje się do Księgi i zostawia blueprint.
3. **Pokój do Izby** — projekt tego biegu → `Budowniczy.pokojZProjektu`: generator gry (ten sam co Kreator, więc
   pokój da się przejść) → zrzut podglądu → propozycja „🏃 Pokój z biegu” w 📥 Izbie zgód, z „najtrudniejsze w biegu”
   i id biegu w opisie.
4. **✓ Suwerena** (Izba w Hubie albo StoL) → `KsiegaAI.zbudowany` → pokój w `projekty-ai` (+ nakładka EN).
   ✕ = projekt odrzucony. **Bez ✓ nic nie powstaje.**

## Jak puścić

Nocna Zmiana (robota `pokoj-z-biegu`, sondaż — Zmiana czeka, aż łańcuch skończy):

```
POST /api/nocna/dodaj
{ "rodzaj": "pokoj-z-biegu", "parametry": { "silnik": "lokalny", "model": "gemma4:e4b", "limit": 60, "jezyk": "pl" },
  "notatka": "🏃 Pokój z biegu", "powtorzenia": 2 }
```

Ręcznie (od razu): `POST /api/pokoj-z-biegu {silnik, model, limit, jezyk[, swiat, pokoj]}` → `sondaz`;
stan: `GET /api/pokoj-z-biegu` (wszystkie), `GET /api/pokoj-z-biegu/:id`.

Wyniki rano: propozycje w 📥 Izbie, filmy w `_OtakOs_Wymiar/produkcje/eskapady-ai/montaz/`, wpisy w Księdze
(`GET /api/swiaty-katedry/ksiega`), dziennik Nocnej Zmiany.

## Zasady ekipy (obowiązkowe)

- **Jeden bieg naraz.** Bieg zajmuje przeglądarkę, model i nagrywarkę; drugi = 409. Powtórzenia ×N idą po kolei.
- **Nic do gry bez ✓.** Łańcuch kończy się propozycją. Autobudowa w grze (`room-companion:ksiega-autobuduj`) zostaje
  wyłączona w biegach nocnych.
- **Nic publicznie bez ✓.** Filmy z biegu na YouTube: `POST /api/eskapady-zebra/:id/pelne` → `…/pelne/youtube` =
  publikacja czeka w Izbie; dopiero ✓ Suwerena puszcza Impresariat (niepubliczny).
- **Lokalnie, za darmo.** Tryb Katedry `lokalnie`, Towarzysz `gemma4:e4b`. Silniki chmury tylko na słowo Suwerena.
- **Uczciwy dziennik.** Bieg bez projektu = `gotowe` z powodem w podsumowaniu (filmy są, projektu nie); padnięty bieg
  albo generator = `blad` z powodem. Nie dopisujemy projektów „ręcznie” za model.
- **Pula nie puchnie bez kontroli.** Każdy pokój przechodzi przez Izbę; pokoje, które nie wnoszą nic nowego, Suweren
  odrzuca ✕ — łańcuch nie buduje drugiego takiego samego projektu (ten sam projekt = ta sama propozycja).

## Co czytać z biegu (dla ludzi i dla następnej wersji promptu)

| Dane | Gdzie | Co mówi |
|---|---|---|
| `najtrudniejsze` | wpis Księgi | gdzie Towarzysz utknął — kandydat na zagadkę, która uczy |
| `najciekawsze` | wpis Księgi | co warto powtórzyć w nowym pokoju |
| `kroki`, `odkrycia`, `pokoje` | wpis Księgi, bieg | czy pokój jest za łatwy / za trudny dla małego modelu |
| `uwagaBlueprintu` / `status` biegu | Księga, `GET /api/nocny-bieg` | czemu projekt nie powstał (np. etykieta zamiast id) |
| start łańcucha | `GET /api/pokoj-z-biegu` | które pokoje z puli były już grane i ile razy |

## Lekcje z pierwszej pętli na żywo (2026-12-18)

- **Projekt z biegu działa.** Bieg w Mini Katedrze (60 kroków, gemma4:e4b) utknął na Ołtarzu Słowa i zaprojektował
  „Archiwum zapomnianych słów” (sanktuarium · lustra + zagadka) — dane biegu przeszły do projektu.
- **Pusty odcinek w cichym pokoju.** Pokój, w którym nic nie gra, dawał „Nagranie puste (mniej niż 1 KB)”: ścieżka
  dźwięku nagrania bez źródła nie ma próbek, a MediaRecorder z obrazem + dźwiękiem czeka i nie oddaje NIC. Poprawka
  w grze (`silnik/szynaDzwieku.ts`: stałe źródło ciszy). Odcinek z błędem widać w `bledyOdcinkow` biegu — rano sprawdź.
- **Pokój z biegu bywa powtórką.** Bieg w „Archiwum” (Towarzysz nie przeszedł pierwszej zagadki) zaprojektował znowu
  sanktuarium · lustra + zagadka. Izba pisze wtedy „⚠️ ten sam wygląd i zagadki co w puli: …” — zwykle ✕.
- **Za trudny pokój = sygnał.** „Jeszcze nie teraz — najpierw rozwiąż pierwszą zagadkę” przez cały bieg i 0 odkryć
  znaczy, że mały model nie przejdzie pokoju; to dane dla generatora, nie powód do budowy następnego takiego samego.

- **Ciche i „zacinające się” pełne nagrania (2026-12-19).** Dwie przyczyny naraz: muzyka pokoju czekała na kliknięcie,
  którego w biegu nikt nie robi (gra: `muzyka.zagrajBezGestu()` przy `?nocny=1`), a przeglądarka bez okna rysowała
  procesorem (swiftshader, ~4 kl./s) — most daje jej teraz kartę (ANGLE D3D11, ~60 kl./s). Rano sprawdź pełne nagranie:
  `ffmpeg -i plik -af volumedetect -f null NUL` (−91 dB = cisza) zanim dasz ✓ publikacji.

## Znane granice

- Projekt pisze mały model na końcu biegu — bywa, że blueprint odpada (wpis zostaje). Gra dopasowuje etykiety do id
  (`dopasujId`), ale nie zgaduje.
- Generator zna listę wyglądów i mechanik gry; „nowe rozwiązania” to nowe połączenia, słowa i rozstawienia z ziarna,
  nie nowe mechaniki — te dopisuje się w grze (`src/silnik/generator.ts`) i w `KsiegaAI.MECHANIKI`.
- Bieg bez okna rysuje procesorem (swiftshader) — 60 kroków gemmy to ok. godziny.
