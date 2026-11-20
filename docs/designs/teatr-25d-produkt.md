# 🎭 Teatr 2.5D — gotowy produkt za 2,99 € (plan Suwerena, 2026-11-20)

> Spisane na prośbę Suwerena pod koniec sesji, żeby nie przepadło.
> „Wszystkie te rzeczy składają się na gotowy produkt za 2,99 euro i każdy będzie miał swój efekt wow.”

## Gdzie jesteśmy

Dziś przeszliśmy drogę: **Box Muzyki → album Jasona → teksty z Suno → storyboard z tekstu → Opodysk**.
Solar Puso (Box 02, Stacja 1) ma: tempo 133,1 BPM / 5:58, Canvas 8 s, Rolowany Pergamin 15000×1200,
tekst z konta Suno (648 znaków), storyboard z **14 ujęć** i **nakręcony Opodysk** — Suweren: „wyszedł świetnie”.

Czego brakuje do produktu: **opowieści**. Storyboard opisuje ujęcia, nie historię.

## Łańcuch do końca (to, co zostało)

1. **Pokój Opowieści** (Hub → 1 Opowieść) — rozmowa z Klatką i doradcą Kronikarzem o Teatrze do utworu.
   Rozmowa niczego nie zapisuje; dopiero „PRZEKUJ W SERIAL” robi projekt: katalog, fakty kanoniczne, odcinki w planie.
2. **Rękopis** (Hub → 2 Rękopis) — „SKRYBA: Z OPOWIEŚCI” spisuje z rozmowy scenariusz z assetami przy kadrach
   i prozę uniwersum, jawnie podpisane jako szkice AI. Tam dochodzą **dodatkowe sceny**, których nie ma w tekście utworu.
3. **Produkcja** → z tego powstaje nasz **Teatr 2.5D**, czyli Żywa Księga w szablonie czytnika:
   Pergamin 2.5D · Fuzja 0.00G (partytura HACT) · TeOfon 0.00G · Actor Voices · EN/PL/DE · Share.
4. **🌿 Żywe Wpisy · Dziennik Rozdziałów** — ciąg dalszy dopisywany po wydaniu (Solar Puso ma już księgę
   `zk-opodysk-01-solar-puso`, na razie **niewystawioną**).
5. **Wypożyczalnia teostory.studio** — wystawienie za **2,99 €**.

## Do zrobienia w kodzie

- **Usunąć przykładowe pozycje z Żywych Ksiąg / Living Library**: Pan Tadeusz, Pride and Prejudice,
  The Hound of the Baskervilles, Mistrz Twardowski, Alice's Adventures in Wonderland, The Time Machine,
  The Adventures of Tom Sawyer. To demo, nie nasz katalog.
- **Kliknięcie NASZEJ księgi** ma otwierać dokładnie ten szablon 2.5D (jak „Velvet Booth for Two” na zrzucie)
  — z pełnymi metadanymi: album, artyści, BPM, strony/linie, języki, głosy aktorów, partytura, pergamin.
- Dopiero wtedy: wystawienie z ceną 2,99 € i „efekt wow” przy pierwszym otwarciu.

## Czeka na restart mostu (już zacommitowane)

- `6b10aab` — biblioteka Suno próbuje każdego słowa tytułu → ostatnia stacja Boxu 03 („Maind Flame” ↔ „Mind Flame”, 147,4 s).
- `30826ff` — storyboard sprzed tekstu składa się od nowa (inaczej „Fresh Tab” zostanie z jednym ujęciem).
- `077cc66` — kręcenie czeka na budzącą się Paletę zamiast spalić wszystkie ujęcia.

## Stan tekstów

- Box 02 „Solar Pulse” — **10/10** z tekstem, stylem i okładką z Suno.
- Box 03 „The Story Of HidenGirl” — **13/14** (Stacja 12 po restarcie).
- Dopasowanie idzie po DŁUGOŚCI utworu; klip nazwany jak inna stacja nie wchodzi na samą długość
  (dwa razy podstawił cudzy tekst, zanim postawiłem strażnika).

## 🎬 Gdzie staliśmy o 20:24 (Suweren prowadził, ja podawałem odpowiedzi przez schowek)

Rozmowa w Pokoju Opowieści (Klatka + doradca Kronikarz) → **PRZEKUJ W SERIAL**:

- projekt **„Solar Puso: Między Zwrotkami”**, katalog `_OtakOs_Wymiar/produkcje/solar-puso-miedzy-zwrotkami`,
- **4 fakty kanoniczne**: noc w StarLight Diner 0.00G w deszczu · kontrast stal/szkło kontra pęknięcie z kwiatem ·
  pierwszy kadr = pęknięcie w posadzce pod stolikiem z podświetlonym neonem źdźbłem · interakcje Kaela i Elary
  BEZ SŁÓW, na gestach (rysowanie na zaparowanej szybie, przesunięcie kubka, dłoń na stole),
- **3 odcinki**: #1 Pierwszy Impuls · #2 Gra Odległości · #3 Równoległe Istnienie (po 3 min).

Reżyser założył serial pod tym tytułem. **Skryba: z opowieści** z tych kilku pytań i odpowiedzi urodził
**6 rozdziałów ×2 (scenariusz + proza) = 12 wpisów, 3573 słowa**: 1. Pęknięcie i Pierwszy Obraz ·
2. Ręce i Ślady · 3. Zaparowane Okno · 4. Mikro-Oddalenie · 5. Przemijający Blask · 6. Cisza Przed Dotykiem.
Scenariusz ma już KADRY z assetami (`[assety: pergamin, partytura, głos]`) — pisany pod Teatr, nie pod film.

**NA ODCINKI** dołożyło 6 do 3 → **9 odcinków**. Odcinek #1 ma na Tablicy **24 kadry**
(BIBLIA 1 · KADR 24 · RUCH 0 · MONTAŻ 0), Biblia „Solar Puso: Między Zwrotkami” z kotwicą spójności
(beton/stal: antracyt, chrom, oksydowana czerń · kontrast organiczny: zgaszona zieleń źdźbła).

### Następne kroki (po resecie limitu)

1. ~~**Kadry odcinka #1 (24) → Nocna Zmiana**~~ — ZROBIONE 2026-11-20 21:0x: w kolejce Nocnej Zmiany leży
   `nz-mwpex1ck-80na` · robota `tablica-rezysera` · serial „Solar Puso: Między Zwrotkami” · silnik FLUX.
   Bierze WSZYSTKIE 9 odcinków po kolei (kadry → ruch → montaż); odcinek #1 ma kadry napisane, reszta dopisze sama.
   Rusza, gdy maszyna będzie bezczynna i karta wolna.
2. **Moduł Żywej Księgi dopisuje dialogi** do prozy Skryby.
3. **VoiceStudio lokalnie nagrywa głosy** (Kalen / ELARA / KAEL — 0 kredytów).
4. Złożenie w szablon 2.5D + wystawienie za 2,99 €.
