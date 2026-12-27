# Drift report — CLAUDE.md (wycinek) · 2026-11-22

_Złota rybka: recenzent bez kontekstu rozmowy (EGM drift report)._

Wybór: 8 punktów „Mapy modułów” z emoji, których jeszcze nigdy nie sprawdzano, w kolejności z CLAUDE.md (zaraz po „🧝 Bohaterowie startowi” z raportu 2026-11-15). Recenzent tylko czytał kod, niczego nie uruchamiał.

## 🏛️ Postać Katedry w MRPG
- [OPIS] CLAUDE.md pisze: „Rejestr otakos.wtf pola `postac` jeszcze nie przenosi (mapa Katedr z avatarami = następny krok)”. To już nieaktualne: rejestr przenosi to pole. Funkcja `postacZWizytowki` jest w `katedra-otakos_-v_zero/server/rejestr.mjs:234` (biała lista pól, tylko adres `/wizytowka/postac.glb?v=…[&ruch=chod|bieg]`). Linie `:444` i `:463` dokładają `postac` do wpisu Katedry i do `/api/katedry`.
- [OPIS] Przy okazji: rejestr nie przenosi pola `ruchy` (pliki `postac-<ruch>.glb`), które wysyła `services/PostacKatedry.js:133-134`. Cudza Katedra zobaczy więc postać z rejestru bez dodatkowych ruchów.

## 🧬 Łańcuch modeli uczy się na poprzednikach + sędzia martwego modułu po grafie
- No drift detected.

## 🎞️ Akcje Meshy ponad 10 + auto-zestawy
- [OPIS] CLAUDE.md wymienia w `ZESTAWY_AKCJI` tylko zestawy gra, walka, taniec, codzienne i cialo. W kodzie są jeszcze dwa: `studio` (dokładne nazwy akcji) i `kanapa` (klucze biblioteki), a `dobierzAkcje` ma dla nich osobne gałęzie (`services/ChmuraBryl.js:42-54`, `:62-71`). Oba opisuje CLAUDE.md, ale w punktach o Studiu Zebrra i Mame Leon, nie tutaj.

## 🔺 Rig dużej bryły + 🔗 gotowe zasoby dla bohaterów + 🕹️ ruchy sterowania
- [BŁĄD W KODZIE] (niepewne) Możliwe podwójne przekolorowanie. CLAUDE.md mówi, że kolor tekstur Suwerena trzeba nałożyć na wynik riga i Remeshu, bo „Meshy liczy z ORYGINAŁU”. To samo mówi komentarz w `services/Assety3D.js:595`. Jest to prawdą tylko wtedy, gdy wejściem do Meshy jest id zadania retekstury albo Image-to-3D (`ChmuraBryl.js:202`). W dwóch przypadkach Meshy dostaje już przekolorowany plik:
  - Remesh zawsze wysyła `model.glb` (`ChmuraBryl.js:204-205`). Na wersji po „🎨 kolor tekstur” ten plik jest już przekolorowany (`Assety3D.js:534-537`).
  - Rig wersji, której `chmura.rodzaj` to `remesh` albo `rig`, też wysyła `model.glb`. Przekolorowana wersja dziedziczy pole `chmura` (`Assety3D.js:542`).

  Mimo to `wersjaZChmury` dla riga i Remeshu (`Assety3D.js:607`) oraz `ruchZChmury` dla akcji (`:649`) nakładają te same poprawki koloru jeszcze raz. Niepewne, bo zależy od tego, czy Meshy przy wejściu przez `model_url` oddaje tekstury z przesłanego pliku. Logika kodu na to wskazuje.

## 🎨 Kolor brył z teksturami
- No drift detected.

## ✨ Pracownia obrazów: nowe propozycje i 🐾 Mini-TeOgochi
- No drift detected.

## 🧱 Klocki przed budową
- No drift detected.

## 📚 Jadziunia w Game Studio
- [OPIS] CLAUDE.md opisuje próg jako „WZGLĘDNY `PROG_Z` 2 (z-score kosinusa wśród kandydatów zadania)”. W kodzie do z-score dochodzi premia słownikowa `PREMIA_POJECIA` 0,35 za każde trafione pojęcie, najwyżej trzy (razem +1,05), i dopiero ta suma idzie pod próg (`services/JadziuniaGier.js:31`, `:208-210`). Skill może więc wejść, choć jego kosinus jest poniżej 2 odchyleń. CLAUDE.md tego nie mówi.
- [OPIS] (drobne) `MODEL_WEKTOROW` nie jest zdefiniowany w `JadziuniaGier.js`, tylko w moście (`wiesio-bridge.js:364`, przez `OTAKOS_WIEDZA_EMBED`, tę samą zmienną co Baza Wiedzy). Stamtąd trafia do `osadz` (`wiesio-bridge.js:8604-8611`).

### Uwaga recenzenta (niezweryfikowana przez Klaudiusza)
Recenzent znalazł grę Teterhia katalog wyżej niż wskazuje CLAUDE.md: `ToO APP/_OtakOs_Apki/teterhia-wieczna-saga`, a nie `TeO_Genesis/_OtakOs_Apki/…`. Nie sprawdziłem, czy `_OtakOs_Apki` w repo to dowiązanie (junction) do tego katalogu. Do potwierdzenia.

### Liczby
| Punkt | Rozbieżności |
|---|---|
| 🏛️ Postać Katedry w MRPG | 2 (opis) |
| 🧬 Łańcuch modeli | 0 |
| 🎞️ Akcje Meshy ponad 10 | 1 (opis) |
| 🔺 Rig dużej bryły | 1 (kod, niepewne) |
| 🎨 Kolor brył z teksturami | 0 |
| ✨ Pracownia obrazów | 0 |
| 🧱 Klocki przed budową | 0 |
| 📚 Jadziunia w Game Studio | 2 (opis) |
