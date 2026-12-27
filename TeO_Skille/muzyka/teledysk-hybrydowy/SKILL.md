---
name: teledysk-hybrydowy
description: Szablon produkcji teledysku „30 s Ruch + Księga FLUX” — żywe wideo z Gemini Movie na otwarcie, reszta utworu jako rozkładówki ilustrowanej księgi z FLUX.2 w ComfyUI, montaż ffmpeg, klocki YT na końcu, Karta Wydawnicza u Jasona. Użyj, gdy Suweren chce teledysk do utworu z albumu Katedry.
metadata:
  category: muzyka
  source: pierwszy przebieg „The Simple Light (0.00G Christmas)”, 2026-12-04
---

# Teledysk Hybrydowy — 30 s Ruch + Księga FLUX

**Pełny przepis z liczbami, pułapkami i komendami: [`docs/PROTOKOL_TELEDYSK_HYBRYDOWY.md`](../../../docs/PROTOKOL_TELEDYSK_HYBRYDOWY.md).**

## Skrót

1. **Zmierz** pliki (`ffprobe`, `volumedetect` z `-hide_banner -nostats`, `silencedetect`). Nie orzekaj o dźwięku bez pomiaru.
2. **Ruch** — ~30 s żywego wideo przynosi Suweren (3 prompty dziennie do Gemini Movie). Katedra sama filmu nie generuje.
3. **Scenorys** zwrotka po zwrotce, granice sekcji z obwiedni RMS, 20–26 ujęć do **pełnej długości utworu**.
4. **Księga** — FLUX.2 Klein 4B w ComfyUI (`127.0.0.1:8188`), `BasicGuider` (model destylowany, bez CFG), jeden blok stylu w każdym promptcie.
5. **Montaż** — `zoompan` od `z=1.12`, łańcuch `xfade` 0,8 s (**każdy** klip z ogonem `+T`, też ostatni), dźwięk z mastera .wav.
6. **Klocki YT** — `POST /api/bridge/execute {action:"CONCATENATE_VIDEO", payload:{type:"YT", mainVideoFilename}}`.
7. **Karta Wydawnicza** — Box → `import` → okładka → teledysk → `teo-story` → `ksiega` → `opodysk`.

## Trzy rzeczy, które kosztowały

- **`xfade` bez ogona na ostatnim klipie skraca film o `T`** — utwór wychodzi przycięty. Policz sumę przed renderem.
- **Tytuł stacji Boxu bierze się z nazwy pliku**, nie z konfiguracji. `01. Tytuł (nawias).wav` → „Tytuł”.
- **`POST /api/impresario/enqueue` to WYSYŁKA na YouTube**, nie odłożenie do kolejki — zegar mostu bierze zlecenie po ~15 s, a Katedra nie ma ścieżki kasowania. Wołaj wyłącznie po wyraźnym „tak” Suwerena.
