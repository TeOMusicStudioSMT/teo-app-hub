# Drift report — CLAUDE.md (wycinek) · 2026-11-15
_Złota rybka: recenzent bez kontekstu rozmowy (EGM drift report)._

## 🏷️ Zwiadowca promocji
- **Nieścisłość opisu: brak trzeciego dostawcy `lokalny`.** CLAUDE.md mówi `dostawca: auto|anthropic|gemini`; w kodzie `DOSTAWCY = ['auto','lokalny','gemini','anthropic']` (`services/ZwiadowcaPromocji.js:22`). Tryb `lokalny` jest zaimplementowany (`szukajLokalnie`, Reddit JSON + Ollama, model `OTAKOS_PROMOCJE_MODEL_LOKALNY` → `OTAKOS_MODEL` → `gemma4:e2b`, `:21`, `:144-197`, gałąź w `wybierz` `:133`). UI (Hub `components/special/DyrygentIKuznia.tsx:719`, tgs `src/views/Assety3D.tsx:210`) oferuje tylko auto/Claude/Gemini.
- **Niespójność w kodzie (komentarz vs implementacja).** Nagłówek pliku (`ZwiadowcaPromocji.js:11-13`) obiecuje, że `auto` po awarii chmury zejdzie na Gemini, a potem na lokalny. `surowy` (`:228-250`) przechodzi tylko Claude → Gemini; bez żadnego klucza `wybierz` (`:139`) rzuca błąd zamiast zejść na lokalny.

## 👕🔭 Zwiadowca kanałów dystrybucji
- No drift detected.

## 🎯 Modele zadań technicznych
- No drift detected.

## 🧹 Porządki na dysku
- No drift detected.

## ☁️/🏠 Tryb Katedry
- No drift detected.

## 💍 Pierścień apek
- No drift detected. (Niesprawdzone: sformułowanie „studia z /api/launch = zakładki okna Terminala »studia«” — właściwość uruchamiania, nie kodu; sama trasa `POST /api/launch` istnieje, `wiesio-bridge.js:4659`.)

## 🎬 Filmy gry
- **Nieścisłość opisu: zakres czasu filmu.** CLAUDE.md: „sekundy 2–5”. Kod: `sekundy: Math.max(2, Math.min(20, …))` (`services/Gdd.js:161`; komentarz `:129` i prompt Reżysera `:498` też 2–20 s). Dłuższy film składa się z wielu ujęć (`UJECIE_MAX` = 5, `ileUjec`, `dopelnijUjecia`, `services/FilmyGry.js:36-37`, `:79-92`). Błąd opisu, nie kodu.
- **Fragment nieopisany w CLAUDE.md:** pola `dzwiek` / `maDzwiek` / `muzykaBrief` / `dzwiekBlad` — dźwięk od Joanny przez ACE-Step (`wpiszDzwiek`, `joanna`, `komponuj`, `FilmyGry.js:19-24`, `:159-171`; wiązanie w `wiesio-bridge.js` ok. `:8780-8790`).

## 🧝 Bohaterowie startowi
- No drift detected.
