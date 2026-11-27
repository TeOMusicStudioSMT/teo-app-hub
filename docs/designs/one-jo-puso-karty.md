# 🃏 One Jo-Puso — karty, plansza i to, co dzieje się po zacumowaniu

> Kierunek od Suwerena, 2026-11-27: „dodajemy motyw gry karcianej i planszówki… zaczynamy sami małym
> statkiem… na wyspie gra w stylu monopoly z rzutem kośćmi, na statkach gra karciana z botem albo
> prawdziwym graczem… stado niech codziennie tworzy nowy pakiet kart".

## Czym to zmienia

Dotąd One Jo-Puso było **żeglugą i odkrywaniem**. Teraz żegluga staje się **mapą między stołami**:
dopłynięcie gdzieś nie jest nagrodą samą w sobie — jest **wejściem do gry**.

```
morze i mgła   →   dopłyniesz do WYSPY   →   plansza z kośćmi (monopoly 0.00G)
               →   dopłyniesz do STATKU  →   stół karciany (bot albo człowiek)
```

Z obu wychodzisz z **kartami** — i to one zmieniają, co potrafisz na morzu.

## Start: sam, małym statkiem

Gracz zaczyna **bez załogi**. Statek Latarni z MVP to nie jest łódź początkującego — to jest cel.
Pierwszy statek ma jeden żagiel, brak latarni, mały zasięg odkrywania (promień 1 zamiast 2) i miejsce
na **jedną kartę załogi**.

Rada 7 nie jest dana. **Rada 7 jest do zebrania.**

## Siedem rodzajów kart

| rodzaj | po co jest | przykład |
|---|---|---|
| `postac` | załoga — zdolność na morzu, ręka przy stole | Bella · Dalekie Spojrzenie |
| `ekwipunek` | przedmiot na statku, zmienia liczby | Luneta · +1 do promienia odkrycia |
| `statek` | kadłub, który można przejąć albo kupić | Szkuner Mgły · +2 prędkości |
| `budynek` | stawiany na wyspie, działa, póki stoi | Latarnia Portowa · mgła nie wraca |
| `skarb` | wartość i waga; przetarg przy stole | Skrzynia Kustosza |
| `mapa` | odsłania konkretne kafelki albo wyspę | Mapa Zatoki Siedmiu Nut |
| `owoc` | moc, która zmienia zasadę gry | Aksamitne Wspomnienie |

**Jedna karta = jeden plik JSON.** Kod nie zna żadnej karty z nazwy — zna tylko rodzaje i pola. Dzięki
temu stado może dosypywać karty bez dotykania logiki, a Suweren poprawiać je w pliku.

```json
{
  "id": "luneta-mglistego-poranka",
  "rodzaj": "ekwipunek",
  "nazwa": "Luneta Mglistego Poranka",
  "opis": "Mosiądz zmatowiały od soli. Widać przez nią dalej, niż powinno być widać.",
  "rzadkosc": "rzadka",
  "obraz": "karty/luneta-mglistego-poranka.png",
  "naMorzu": { "promienOdkrycia": 1 },
  "przyStole": { "sila": 2, "zywiol": "powietrze" },
  "pakiet": "2026-11-27"
}
```

`naMorzu` i `przyStole` to **dwie twarze tej samej karty**: pierwsza działa podczas żeglugi, druga
w rozgrywce. Karta bez jednej z nich po prostu tam nie działa — i tak to mówi.

## Wyspa: plansza z kośćmi

Zacumowanie otwiera planszę **wokół wyspy** (pierścień pól, nie kwadrat — wyspa jest okrągła).
Rzut kośćmi przesuwa pionek, pole robi swoje: port (kup budynek), targ (wymiana kart), wrak (skarb),
cisza (nic — i to też jest ruch), spotkanie (karta postaci do przyjęcia na pokład).

Budynki zostają na wyspie **między wizytami**. To jest powód, żeby wracać.

## Statek: stół karciany

Spotkanie z obcą załogą daje wybór, którego dziś nie ma:
- **Owoc** — starcie przestaje istnieć (to, co już działa),
- **Stół** — siadacie do kart; stawką są karty z obu rąk,
- **Minąć** — płyniesz dalej.

Przeciwnik: bot albo człowiek. **Zasady muszą być te same dla obu** — bot to tylko inny gracz przy tym
samym stole, inaczej gra rozjedzie się na dwie.

## Dzienny pakiet od stada

Stado Katedry raz dziennie składa **pakiet kart** (`pakiet: "2026-11-27"`): kilka kart z każdego rodzaju,
napisanych przez TeOgochi na ich własnych modelach i zilustrowanych przez Paletę.

Zasady, bez których to zepsuje grę:
1. **Pakiet dnia jest niezmienny.** Raz złożony nie zmienia się — inaczej gra zmienia się pod graczem.
2. **Stado proponuje, Suweren przyjmuje.** Pakiet wchodzi do gry dopiero po ✓ w Izbie zgód; karta,
   która psuje równowagę, nie wchodzi tylko dlatego, że model ją napisał.
3. **Liczby mają widełki.** Model wpisuje wartości w zakresach z kodu (np. `sila` 1–5), a kod sprawdza
   każdą kartę przed przyjęciem. Model, który napisze „+99 prędkości", dostaje odmowę z powodem.
4. **Obraz nie jest obowiązkowy.** Karta bez ilustracji gra dalej z zastępczą ramką — nie czekamy
   z mechaniką na Paletę.

## Co już stoi (2026-11-27, sprawdzone na ekranie)

| krok | stan | gdzie |
|---|---|---|
| 1. Model kart i talia | ✅ gotowe | `src/karty/model.ts`, `talia.ts`, `pasekTalii.ts` |
| 2. Mały statek i koje | ✅ gotowe | `src/statek/statek.ts` (kadłub z karty), pasek załogi = pokład |
| 3. Stół karciany z botem | ✅ gotowe | `src/stol/` — te same zasady dla bota i człowieka |
| 4. Plansza wyspy z kośćmi | ✅ gotowe | `src/wyspa/plansza.ts` + `planszaUi.ts`: pierścień 16 pól z ziarna wyspy, 2k6, wizyta 3 rzuty, port/targ/wrak/spotkanie/cisza, budynki zostają |
| 5. Dzienny pakiet od stada | ❌ nie zrobione | widełki i walidacja pakietu są gotowe, generatora po stronie Katedry nie ma |
| 6. Portrety załogi | ✅ Rada 7 | 8 obrazów FLUX `postac3d` w `public/karty/`, 0 kredytów; bryły i rig — nie |

Zasady, które wyszły z robienia i obowiązują dalej:
- **Statek nie ma własnych liczb poza bazowymi.** Prędkość = BAZA 4 + karty na pokładzie,
  promień odkrycia = BAZA 1 + karty, zasięg Owocu = BAZA 14 + karty. Jedno miejsce na każdą liczbę.
- **Jeden kadłub naraz.** Druga karta `statek` na pokładzie liczyła bonusy obu, a gra płynęła pierwszą
  z brzegu. Nowy statek wchodzi, stary wraca do plecaka.
- **Z jedną załogą gra się raz.** Bez tego stół jest automatem do monet.
- **Ręka obcych jest deterministyczna** (ziarno = id załogi) — kto raz przegrał, wie, z czym wraca.
- **Pole, które samo zabiera karty, nie jest polem, tylko podatkiem.** Wrak i spotkanie dzieją się same;
  port i targ czekają na decyzję gracza.
- **Oferta portu filtruje się przy rysowaniu**, nie przy rzucie — inaczej kupiony budynek zostaje na liście.
- **Wizyta na wyspie kończy się po 3 rzutach**, a wyspa zwalnia się dopiero po odbiciu na morze
  (> promień + 7). Kręcenie się przy brzegu nie da drugiej wizyty bez wypłynięcia.
- **Ścieżki z pakietu przechodzą przez widełki.** `obraz` i `bryla.plik` to pliki W GRZE, bez „..",
  bez adresu sieciowego: pakiety pisze model językowy, a `../../.env` też jest napisem.

Czego NIE ma i nie udajemy, że jest: gracza-człowieka przy stole
(zasady są wspólne, ale nie ma sieci), dziennego generatora pakietów, brył i rigów załogi,
zapisu stanu gry między odświeżeniami.

## Kolejność robienia

1. **Model kart i talia gracza** — siedem rodzajów, wczytywanie z plików, ręka i plecak. *Bez tego reszta nie ma czym grać.*
2. **Mały statek na start i miejsce na karty** — gracz zaczyna sam. *Gra dostaje początek.*
3. **Stół karciany z botem** — najprostsze zasady, które da się wygrać i przegrać.
4. **Plansza wyspy z kośćmi** — pierścień pól, budynki, które zostają.
5. **Dzienny pakiet od stada** — generator po stronie Katedry + Izba zgód.
6. **Portrety załogi** — Paleta rysuje osiem twarzy Rady 7, potem resztę pakietami.

Punkt 1 jest fundamentem; 5 i 6 mogą iść równolegle, bo nie dotykają logiki.
