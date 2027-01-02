# 📎 Twór Stada: artefakt z odcisku partii (Asset GRV)

_Suweren, 2 stycznia 2027: „Spinacz = Stado Katedry”. Status: kroki 1 (odcisk) i 2 (artefakt: `services/TworyStada.js`) są w kodzie, reszta to 🗺️ projekt. Pierwsza gra: Złota Pauza._

## Pomysł w trzech zdaniach

Partia kończy się jednym złotym spinaczem. Jeśli gracz ma własną Katedrę, spinacz niesie **odcisk** tej właśnie rozgrywki, a Stado robi z niego jedną, niepowtarzalną rzecz. Katedra ją podpisuje, wpisuje do księgi i od tej chwili rzecz ma właściciela, historię i twórcę, który dostaje 10% z każdej odsprzedaży.

## 1. Odcisk partii

Gra zapisuje partię jako listę zmian klawiszy i jest w pełni deterministyczna. Dlatego odcisku nie trzeba brać na słowo: **most odtwarza zapis tymi samymi zasadami** (`src/rdzen` gry, tak jak dziś czyta zasady statków) i sam liczy, co się wydarzyło. Zapis, który nie kończy się wygraną, odpada.

| Cecha partii | Na co wpływa w tworze |
|---|---|
| Plansza i piętra, na których padły pieczęcie | Kraina i materiał: mosiądz warsztatu, turkusowy mech, purpurowa skała |
| Użyte pułapki i łączenia | Rodzaj i działanie |
| Liczba zadań | Skala: od drobiazgu po machinę |
| Pudła i wpadki | Skaza z humorem: wgniecenie, krzywa śruba, ślad skrzyni |
| Długość i spokój trzech Złotych Pauz | Blask i nastrój |
| Skrót SHA-256 całego zapisu | Ziarno, które rozstrzyga resztę |

Cechy i zakresy liczy kod. Ten sam zapis zawsze daje ten sam odcisk, a jeden odcisk może dać tylko jeden twór.

## 2. Co robi Stado

1. **Kod** zamienia odcisk na metrykę tworu: rodzaj z zamkniętej listy, statystyki w widełkach, barwy, skazę.
2. **Pionek** (lokalny model) proponuje nazwę i dwa zdania historii po polsku i angielsku. Wolno mu opisywać tylko to, co jest w metryce.
3. **Paleta** rysuje wygląd lokalnie (FLUX). Gdy karta jest zajęta, twór czeka w kolejce.
4. **Suweren** widzi go w 📥 Izbie zgód: ✓ albo ✕. Bez ✓ nic nie trafia do księgi.

Rodzaje na start: **artefakt** (talizman do gier), **zabawka** (wygląd pułapki), **moduł** (skała albo urządzenie do Kanionu). Moduł zmienia grę, więc wchodzi ostatni i tylko jako dane w widełkach, nigdy jako kod.

## 3. Podpis, własność i sprzedaż

Korzystamy z tego, co już działa:

| Potrzeba | Co już jest |
|---|---|
| Podpis | klucz ed25519 Wizytówki |
| Jeden właściciel, jedna historia | księga z łańcuchem skrótów, wzór: `WlasnoscPrzedmiotow.js` i `StatkiGrv.js` |
| 10% dla twórcy | `podzialCeny` ze `StatkiGrv.js`; twórca sprzedający sam sobie tantiem nie płaci |
| Zapłata między Katedrami | `RozliczeniaKatedr.js`, akt własności wraca z pokwitowaniem |
| Metryka płynie z rzeczą | wpis narodzin podpisany przez twórcę, wzór: metryka statku |

Nowe są: rodzaj `twor` w księdze, oferta w Marketplace i ekran finału w grze.

## 4. Finał w grze

- **Gracz z Katedrą:** złoty spinacz świeci, pod nim pojawia się wzór odcisku i przycisk „Oddaj Stadu”. Odpowiedź brzmi „Stado pracuje”, a nie „gotowe”, bo rysowanie trwa minuty.
- **Gość bez Katedry:** widzi ten sam wzór i może zapisać partię do pliku. Gdy założy Katedrę, odda go Stadu później.
- Partia z pokazu (gra autopilot) odcisku nie daje.

## 5. Granice, które mówimy wprost

- Odcisk dowodzi, że partia jest **prawidłowa**. Nie dowodzi, że grał człowiek: bot może nagrać poprawny zapis. Hamują to limit dzienny i ✓ Suwerena.
- Ten sam plik można zanieść do dwóch Katedr. Dlatego zapis wiąże się z nickiem Katedry już w chwili grania, a dla gości pierwszy, kto go zarejestruje, wygrywa tylko w swojej księdze. Wspólnego rejestru wszystkich tworów nie ma.
- Tantiemy działają między uczciwymi Katedrami. Sprzedający, który przerobi własny most, może ich nie wysłać. Twórca ma wtedy podpisany dowód, nie blokadę.
- Twór nie dostaje wyceny z automatu. Cenę podaje sprzedający.

## 6. Kolejność

1. **Odcisk** (jest): liczenie w grze i w moście z tej samej reguły, wzór na ekranie końca. Gotowe, gdy oba wyniki są równe co do znaku.
2. **Twór:** metryka, nazwa, obraz, Izba zgód, wpis narodzin. Tylko artefakty. _W kodzie od 2 stycznia 2027. Odrzucony odcisk nie wraca, a odrzucony twór liczy się do trzech dziennie. Gdy pędzel zawiedzie, twór czeka bez obrazu i można go namalować od nowa._
3. **Sprzedaż:** oferta, akt własności, 10%. Gotowe po teście na dwóch Katedrach.
4. **Zabawki i moduły** wracają do gry.

## Decyzje Suwerena (2 stycznia 2027)

- **Trzy twory dziennie**, każdy po ✓ Suwerena.
- **Narodziny nie kosztują GRV.** Ceną jest wygrana partia.
