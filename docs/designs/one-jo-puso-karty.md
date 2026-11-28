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
| 4. Plansza wyspy z kośćmi | ✅ gotowe | `src/wyspa/plansza.ts` + `planszaUi.ts`: pierścień 16 pól z ziarna wyspy, 2k6, wizyta 3 rzuty, port/targ/wrak/spotkanie/cisza/sztorm, budynki zostają |
| 4b. Efekty kart, fale 1–4 | ✅ 32 z 32 | `pakiet.ts` (rejestr), `stol.ts` (premie), `plansza.ts` (sztorm). Rejestr wykonany w całości; mechanizm `dziala: false` zostaje dla następnych paczek |
| 4c. Sztorm i Światło | ✅ gotowe | 2 pola sztormu na pierścień, łamanie kart na pokładzie, Światło z ciszy ucisza burzę |
| 4d. Ręka, Składnica i dobieranie | ✅ gotowe | ręka 4 karty (pokład → plecak), stos ze Składnicą, wymiana, karta z puli za pokój |
| 4e. Mapa, cumowanie, pierścień i tunel | ✅ gotowe | opłata za cumowanie 8–24 z ziarna, przeskok na Port, zawracanie pierścienia, mapa Jo-Puso 4 fragmenty, Kwantowy Tunel |
| 4f. Zdjęty efekt i efekty obcych załóg | ✅ gotowe | `starcie()` oddaje kody PO zdjęciu; 4 z 10 kart obcych noszą efekt (tylko `obustronny`), bot sięga po nie z tego, co widział |
| 4g. Zapis gry | ✅ gotowe | `src/zapis/` — localStorage, mgła jako bity, wchodzi cały albo wcale (inny świat / inna wersja / zepsuty = odmowa z powodem) |
| 5. Dzienny pakiet od stada | ✅ gotowe | `TeO_Genesis/services/PaczkaJoPuso.js`: Katedra składa SZKIC, sprawdza widełkami SAMEJ GRY (czyta `src/karty/*.ts`) i prowadzi paczkę przez 📥 Izbę zgód; ✓ zapisuje plik w grze. UI w Hubie — nie ma |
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
- **Siła 0 to nie „nic".** Aksamitne Wspomnienie ma siłę 0 w każdym odbiciu, a stary warunek `sila > 0`
  wyrzucał je z ręki — serce gry było nie do zagrania. Karta z zerem wchodzi, jeśli JEST ciszą albo nosi efekt.
- **Sztorm nie wykonuje się sam.** Staje nad polem i czeka: przyjmij albo ucisz Światłem. Póki czeka,
  nie ma rzutu ani końca wizyty — gra nie wypycha na morze człowieka, który stoi w burzy.
- **Tarcza czeka na sztorm, nie na wizytę.** Premia do kości zużywa się na najbliższej wyspie, ale
  tarcza na sztorm wraca ze spokojnej wyspy — inaczej Kotwica Obecności ginie, nie zrobiwszy nic.
- **Światło rodzi się tylko z ciszy** (żywa cisza Owocu, `cancel_round_light_1`) i służy do jednego:
  ucisza sztorm. To jedyna waluta, której nie zdobywa się wygrywaniem.
- **Ręka ma rozmiar, a Składnica dno.** Gracz siada do stołu z czterema kartami (pokład, potem
  plecak), reszta czeka na stosie i NIE dopełnia się sama. Inaczej „dobierasz 1 kartę” nie znaczy nic.
- **Ręka obcej załogi ma własny rozmiar (3–5 z jej ziarna).** Przy równych rękach karta od
  równoważenia zasobów byłaby martwa z definicji.
- **Karta nie wskrzesza samej siebie.** Wracanie z odrzuconych bierze ostatnią INNĄ zagraną kartę —
  inaczej jedna karta rozgrywałaby cały stół.
- **Cumowanie kosztuje, ale nie zamyka wyspy.** 8–24 dublony z ziarna wyspy; pusta sakiewka =
  cumowanie na dziko (oddajesz, co masz, i masz o jeden rzut mniej). Gra, która nie wpuszcza
  spłukanego gracza na brzeg, zatrzymuje się na dobre.
- **Rozbrojenie spotkania NIE JEST wygraną.** Aksamitne Wspomnienie · 0.00G kończy stół pokojem,
  choćbyś prowadził — i dlatego stawki nie bierze nikt. To wyjście z walki, nie skrót do zwycięstwa.
- **Mapa Jo-Puso ma cztery fragmenty, bo załóg jest sześć.** Siedem byłoby obietnicą bez pokrycia.
- **Tunel nie odkrywa mgły po drodze.** Wychodzisz tam, nie płyniesz tam — to jest cena skrótu.
- **Zdjęty efekt nie wynosi NIC poza stół.** `starcie()` oddaje kody PO zdjęciu, a stół
  wykonuje tylko to, co się utrzymało. Wcześniej „zdejmuję efekt" było prawdą tylko w tej
  połowie, którą gracz widzi.
- **Obce załogi grają efektami — ale tylko `obustronny`.** Cztery z dziesięciu kart. Wolno im
  dać wyłącznie to, co rozstrzyga się w samym starciu: premie wykonuje gra DLA GRACZA, więc
  w ręce bota byłyby napisem na kartonie.
- **Bot ocenia efekt z tego, co WIDZIAŁ.** Zdejmowanie efektu jest warte przewagę żywiołu, ale
  dopiero gdy gracz pokazał, że gra efektami. Złota Pauza nie dostaje nic — opłaca się
  przegrywającemu, a tego z zagranych kart nie widać.
- **Zapis gry wchodzi CAŁY albo wcale.** Zapis z innego ziarna świata, z innej wersji
  albo zepsuty — odmowa z powodem, nigdy pół stanu. Karty z zapisu przechodzą przez te
  same widełki, co paczka dnia: magazyn przeglądarki to plik, który da się przepisać.
- **Nie zapisujemy otwartych okien.** Z jedną załogą gra się raz i odświeżenie tego nie
  cofa — inaczej byłby to sposób na powtarzanie rozdania do skutku.
- **Katedra jest BRAMĄ paczek, nie poetą.** Składa szkic i sprawdza, ale zasady czyta WPROST z kodu
  gry — kopia widełek po stronie Katedry rozjechałaby się z grą w tydzień. Gry nie ma pod ręką =
  odmowa; brama, która przepuszcza, gdy nie ma czym sprawdzać, nie jest bramą.
- **Szkic nie jest paczką.** Szkielet nosi znacznik `DO NAPISANIA` i Izba zgód go nie przyjmie —
  inaczej poprawny i pusty szkielet wszedłby do gry jako karty.
- **Ścieżki z pakietu przechodzą przez widełki.** `obraz` i `bryla.plik` to pliki W GRZE, bez „..",
  bez adresu sieciowego: pakiety pisze model językowy, a `../../.env` też jest napisem.

Czego NIE ma i nie udajemy, że jest:
gracza-człowieka przy stole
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
