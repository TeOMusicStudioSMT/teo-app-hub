# 🏴‍☠️ One Jo-Puso — architektura MVP

> Projekt założony w TeO Games Studio 2026-11-26 jako `one-jo-puso` (typ: gra).
> Katalog: `_OtakOs_Apki/one-jo-puso` · szablon: three.js + Vite + TypeScript, `node_modules` podpięte junction.

## Czym to jest

Kafelkowa plansza piracka (odkrywanie oceanu kafelek po kafelku) **połączona z płynną żeglugą z góry**.
Nie turowa plansza i nie symulator — plansza daje *strukturę odkrywania*, żegluga daje *ruch*.
Autorskie uniwersum 0.00G: zero zastrzeżonych nazw.

**Rdzeń, który odróżnia tę grę od innych pirackich:** Owoc **Aksamitne Wspomnienie**
(*Kioku Kioku no Mi — Model: Velvet Dawn*). Nie służy do wygrywania bitew — sprawia, że **bitwy przestają
istnieć**. To nie jest jedna umiejętność w menu. To jest czasownik tej gry.

## Decyzja techniczna: bez React

Brief mówił „React + Three.js". Proponuję **czysty TypeScript + three.js**, bez Reacta:

- szablon gier TGS jest właśnie taki (three.js + Vite), więc Kodeks buduje na tym, co zna;
- ocean, mgła i statek żyją w pętli renderu 60 Hz — React nic tu nie wnosi, a dokłada warstwę;
- panel kart załogi to pasek DOM pod canvasem: osiem kart, które zmieniają się rzadko. Zwykły DOM wystarczy.

React wchodzi, dopiero gdy pojawi się prawdziwy interfejs (sklep, dziennik, drzewko załogi).

## Warstwy

```
src/main.ts              pętla, scena, kamera 2.5D (rzut z góry, lekkie pochylenie)
src/swiat/siatka.ts      model kafelków + mgła wojny
src/swiat/wyspy.ts       wyspy: teren proceduralny + rekwizyty z Tetherii
src/statek/statek.ts     ruch statku, ster, ślad na wodzie, latarnia
src/zaloga/karty.ts      dane ośmiu kart + pasek DOM
src/zaloga/owoc.ts       Aksamitne Wspomnienie — zamiana starcia w żywą ciszę
src/dane/zaloga.json     załoga Latarni (Kapitan + Rada 7)
```

## Siatka i mgła wojny

Kafelki **kwadratowe**, bok = 1 jednostka świata. Świat to mapa `Map<"x,z", Kafelek>` — rośnie leniwie,
nie ma sztywnych granic planszy.

```ts
type Kafelek = {
  x: number; z: number;
  rodzaj: 'ocean' | 'wyspa' | 'rafa' | 'wir' | 'latarnia';
  odkryty: boolean;
  wyspaId?: string;        // który model/wariant wyspy
};
```

**Mgła:** kafelek nieodkryty to ciemna płyta nad wodą (jedna instancjonowana geometria, `InstancedMesh` —
tysiąc kafelków to jeden draw call). Statek odkrywa kafelek, na który wpływa, plus pierścień wokół
(promień 2). Odkrycie = płyta opada i gaśnie w 0,4 s. **To ma być przyjemne.** Odkrywanie jest nagrodą.

## Statek

Ruch **płynny, nie skokowy** — statek nie przeskakuje między kafelkami, tylko po nich płynie.
Sterowanie dwiema drogami naraz: klik myszą = „płyń tam" (statek skręca łukiem), WASD = ręczny ster.
Bezwładność: statek dochodzi do prędkości i wytraca ją — to piracki żaglowiec, nie dron.

Kamera nad statkiem, pochylona ~55°, podąża miękko (lerp), zoom kółkiem.
Latarnia na maszcie rzuca światło w mgłę — **to jest sygnatura tej załogi i widać ją na wodzie**.

## Wyspy

⚠️ **Sprawdzone, nie założone:** Tetheria ma 62 assety, ale to **rekwizyty i postacie**
(drzewa, trawy, Katedra-biblioteka, bohaterowie), **nie ma gotowych modeli terenu wysp**.

Dlatego MVP robi wyspy tak:
1. teren proceduralny — niska wyspa z szumu, kilka wariantów sylwetki (atol, skała, wzgórze);
2. na nim rozstawione **rekwizyty z Tetherii** (`.glb` z `teterhia-wieczna-saga/public/assety`);
3. wyspy ładowane leniwie — dopiero gdy kafelek zostanie odkryty, i zwalniane, gdy statek odpłynie daleko.

Gdy w Blenderze powstaną prawdziwe modele wysp, podmienia się punkt 1 — reszta zostaje.

## Panel załogi

Pasek ośmiu kart pod ekranem: **Kapitan Arkadiusz + Rada 7** (Bella, Flash Bob, Mistrz Pauzy, ISTed,
Oddi, Wiesio, Jadziunia). Każda karta: portret, imię, rola, jedna zdolność, czas odnowienia.
Dane w `src/dane/zaloga.json`, nie w kodzie — Suweren poprawia imiona i opisy bez dotykania logiki.

## Owoc: Aksamitne Wspomnienie

Mechanika, nie opis z karty:

- Wroga załoga zbliża się → nad wodą narasta napięcie (dźwięk, kontra światła).
- Klawisz **F** w zasięgu → z latarni rozchodzi się **aksamitna fala** w głębokim indygo i złocie,
  z pulsującymi neonowymi spiralami (wygląd owocu z narady Rady 7).
- Starcie **nie kończy się zwycięstwem — kończy się tym, że przestaje być starciem**: wroga załoga
  zwalnia, opuszcza działa, a gracz dostaje „żywą ciszę" — chwilę, w której można z nimi pogadać,
  wymienić się, albo po prostu przepłynąć obok.
- Koszt: owoc ma odnowienie i **nie działa dwa razy na tę samą załogę w tej samej scenie** — inaczej
  byłby przyciskiem „wygraj", czyli dokładnie tym, czym nie jest.

## Czego w MVP NIE MA

Żadnego multiplayera, ekonomii, drzewek rozwoju, systemu walki. Jedno morze, mgła, żegluga, odkrywanie,
osiem kart i jeden owoc, który rozbraja. **Jeśli to nie jest przyjemne przez dziesięć minut, reszta nie pomoże.**

## Kolejność robienia (każdy krok działa sam)

1. **Morze i statek** — woda, kamera 2.5D, płynny ruch, ślad. *Da się pływać.*
2. **Siatka i mgła** — kafelki, odkrywanie z pierścieniem, opadające płyty. *Da się odkrywać.*
3. **Wyspy** — teren proceduralny + rekwizyty Tetherii, leniwe ładowanie. *Jest po co płynąć.*
4. **Załoga** — pasek kart z danych. *Wiadomo, z kim się płynie.*
5. **Owoc** — fala, rozbrojenie, żywa cisza. *Gra zaczyna mówić, o czym jest.*

Punkty 1–2 to zadanie dla Kodeksa od razu. 3–5 po obejrzeniu, jak pływa.

## Druga załoga (Załoga Przymierza)

W MVP obecna jako **napotkana załoga**, na której działa owoc — nie jako grywalna. Grywalna wchodzi,
gdy pierwsza będzie się dobrze prowadzić.
