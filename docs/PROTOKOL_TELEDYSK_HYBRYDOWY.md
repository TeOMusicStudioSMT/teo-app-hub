# 🎄🎬 Szablon produkcji: „Teledysk Hybrydowy — 30 s Ruch + Księga FLUX”

> Zlecenie Suwerena, 2026-12-04: „Zapisz ten pipeline jako gotowy, powtarzalny szablon produkcji
> w Katedrze”. Pierwszy przebieg: **The Simple Light (0.00G Christmas)** — 256,000 s gotowego mp4,
> koszt zewnętrzny **0 zł** (FLUX lokalnie, ffmpeg lokalnie, żadnych kredytów Suno/Meshy).
>
> To NIE jest skill ani endpoint — to przepis produkcyjny. Skill-wskaźnik:
> `TeO_Skille/muzyka/teledysk-hybrydowy/SKILL.md`.

## Idea

Jeden teledysk składa się z **dwóch materii**, bo każda ma inny limit:

| materia | czym jest | limit | ile daje |
|---|---|---|---|
| **Ruch** | żywe wideo (Gemini / Veo, poza Katedrą — robi Suweren) | dzienny limit promptów | ~30 s na dobę |
| **Księga** | rozkładówki ilustrowanej księgi, FLUX.2 lokalnie w ComfyUI | tylko czas GPU | bez limitu |

Ruch otwiera film (hak, pierwsze wrażenie). Księga niesie resztę utworu do końca.
Jeden styl plastyczny spina obie materie w całość.

---

## KROK 0 — ZMIERZ, NIE ZGADUJ

Zanim cokolwiek orzekniesz o plikach (długość, dźwięk, format) — **zmierz**.
Binarki Katedry (nie systemowe):

```
node_modules/ffmpeg-static/ffmpeg.exe
node_modules/ffprobe-static/bin/win32/x64/ffprobe.exe
```

Minimum pomiarów:
- `ffprobe -show_streams` — strumienie, `duration`, `start_time`, `nb_frames`
- `-af volumedetect` — `mean_volume` / `max_volume` (⚠️ z `-hide_banner -nostats`, **nie** z `-v error` — ten zjada wynik filtra)
- `-af silencedetect=n=-50dB:d=2` — czy nie ma dziur ciszy

Lekcja z 2026-12-04: godzina poszła na „nagrania są nieme”, a pliki były zdrowe — wyciszony był odtwarzacz.

## KROK 1 — RUCH (30 s otwarcia)

Dzienny przepływ Suwerena: **3 prompty do modułu Gemini Movie** → jeden klip ~30 s żywego wideo.
Gotowy plik ląduje w katalogu albumu obok mastera, np.
`_OtakOs_Muzyka/OtakOS RADIO Album's/<album>/Start <cokolwiek>.mp4`.

⚠️ Uczciwie: **Katedra nie ma własnej trasy do żywego wideo.** `POST /api/teledysk/scene`
ma tryby `proc` (ffmpeg lavfi), `sd` (lokalny SD) i `gemini`, ale `gemini` to **Imagen — nieruchome
klatki** przerabiane na Ken-Burns, nie film. Trzydziestosekundowy Ruch przynosi Suweren z zewnątrz.

Zmierz go od razu: rozdzielczość, fps, czy ma ścieżkę audio i jak głośną.
(Przykład: `Start christmas song.....mp4` — 30,037 s, h264 1280×720 24 fps, AAC 48 kHz stereo, mean −33,5 dB.)

## KROK 2 — SCENORYS Z TEKSTU UTWORU

Obraz ma iść **za tekstem**, więc scenorys pisze się zwrotka po zwrotce, a nie „na oko”.

1. Rozpisz sekcje: `[Intro] [Verse] [Chorus] [Bridge] [Outro]`.
2. Granice sekcji **zmierz obwiednią RMS**, a nie uchem:
   `-af astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level`
   — spadki poziomu pokazują cezury (w „The Simple Light”: 18 s, 76 s, 162–166 s, 188–192 s).
3. Podziel utwór na 20–26 ujęć o ciągłych czasach `od → do`, bez dziur, do **pełnej długości utworu**.
4. Każde ujęcie = jedno zdanie obrazu w słowniku Wszechświata: Rada 7, Space 0.00G, L·I·B·E
   (Light · Consciousness · Energy), szachownica bez cieni, „from zero to hero”, zielona Orbita Katedry.

⚠️ Czego NIE wiemy bez transkrypcji ze znacznikami słów: w której sekundzie pada które słowo.
Dlatego **nie wstawiamy napisów z tekstem** — rozjechałyby się na sylabach. Mapowanie zwrotek
na sekcje to odczyt obwiedni, nie pomiar.

## KROK 3 — KSIĘGA (FLUX.2 lokalnie)

ComfyUI na `127.0.0.1:8188`, model **FLUX.2 Klein 4B** (destylowany: **bez CFG**, więc
`BasicGuider` zamiast `FluxGuidance`). Graf POST-em na `/prompt`, odpytanie `/history/{id}`,
obraz z `/view`.

Węzły, które działają z Klein 4B:

```
UNETLoader(flux-2-klein-4b-fp8.safetensors) → BasicGuider
CLIPLoader(qwen_3_4b_fp4_flux2.safetensors, type=flux2) → CLIPTextEncode
VAELoader(flux2-vae.safetensors) → VAEDecode
EmptyFlux2LatentImage(w,h) + RandomNoise + KSamplerSelect(euler) + Flux2Scheduler(steps)
  → SamplerCustomAdvanced → VAEDecode → SaveImage
```

Ustawienia pierwszego przebiegu: **1536×864, 22 kroki**, ziarno deterministyczne
(`seed = 7000 + nr_sceny*37`), pomijanie scen, które już są, 2 podejścia na scenę.

Styl trzymaj w JEDNYM bloku tekstu doklejanym do każdego promptu — to on spina film:

```
children's storybook illustration, open picture book two-page spread lying flat,
warm watercolor and soft gouache painting, visible textured paper, painterly brushwork,
<klimat utworu>, <paleta>, gentle cinematic lighting,
no text, no lettering, no words, no letters
```

Plus stała sylwetka bohatera w każdym promptcie (np. „a small lone traveler in a red knitted hat
and teal coat with a backpack”).

⚠️ FLUX nie słucha słów „closed book” / „closing” — zamkniętej księgi na klamrę otwarcia/zamknięcia
nie narysuje. Planuj bez tego albo dorysuj ręcznie.

## KROK 4 — MONTAŻ (ffmpeg, 5 etapów)

**A. Ożyw klatkę (Ken Burns).** Każda scena → klip o długości `(do − od) + T`, gdzie `T` = długość
przenikania (sprawdzone: **0,8 s**):

```
scale=2560:1440:flags=lanczos,
zoompan=z='1.12+0.14*on/(frames-1)':x=...:y=...:d=...:s=1920x1080,
fps=24
```

Zoom **zaczyna się od 1.12**, nie od 1.0 — to obcina białe marginesy strony wokół narysowanej księgi.
Kierunek zoomu i dryf w poziomie zmieniaj co scenę, żeby ruch nie był monotonny.

**B. Przenikania (`xfade`).** Łańcuch, offset klipu *k* = suma czasów scen do *k* **minus T**.

> 🧮 **Pułapka, która skraca utwór.** Jeśli ostatni klip nie dostanie ogona `T`, wyjście ma
> `suma − T` sekund. W „The Simple Light” byłoby 217,16 zamiast 217,96 — czyli film krótszy
> niż piosenka. **Każdy klip, z ostatnim włącznie, dostaje `+T`.** Wtedy wyjście = suma czasów scen
> co do sekundy. Policz to na kartce PRZED renderem.

**C. Dźwięk.** `-map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -shortest` z **masterem .wav**
(nie z mp3 — mp3 ma `start_time` ≠ 0 i rozjeżdża synchronizację).

**D. Wyrównanie klocków.** Ruch (30 s) i klocek YT przeskaluj do tego samego 1920×1080 / 24 fps.
Na końcu Ruchu daj `afade=t=out` ~0,4 s, żeby nie było trzasku na styku.

**E. Zespawanie.** `concat=n=3:v=1:a=1` z `setsar=1` na każdym wejściu, `libx264 -preset slow -crf 18`,
`-movflags +faststart`.

## KROK 5 — KLOCKI YT NA KOŃCU

Wzorzec Katedry: `_OtakOs_Klocki/Klocki do YT/{Start, Adds, End}`, kolejność spawania
**Start → Adds → wkład (main) → End**. Dla teledysku bierzemy sam `End/end.mp4`
(8,043 s, 1280×720 24 fps, AAC 48 kHz) — to jest slot pod końcówkę YouTube.

Trasa Katedry (zamiast ręcznego ffmpeg):

```
POST /api/bridge/execute
{ "action": "CONCATENATE_VIDEO",
  "payload": { "type": "YT", "mainVideoFilename": "<plik w _OtakOs_Move>", "outputFilename": "<nazwa>" } }
```

⚠️ W `Teledyski/` NIE MA wzorca do podejrzenia — wzorzec jest w `_OtakOs_Klocki`.

## KROK 6 — ODBIÓR TECHNICZNY

Film jest gotowy dopiero, gdy **zmierzony**:

- `ffprobe`: wideo i audio mają zgodne `duration` i `start_time = 0.000000`
- `volumedetect` osobno na odcinku Ruchu, na odcinku utworu i na klocku YT —
  odcinek utworu musi mieć **ten sam mean/max, co master .wav** (dowód, że dźwięk nie przeszedł przez konwersję)
- `silencedetect=n=-50dB:d=2` — zero trafień
- długość całości = Ruch + pełny utwór + klocek (w „The Simple Light”: 30,04 + 217,96 + 8,00 = 256,00 s)

## KROK 7 — KARTA WYDAWNICZA (album Jasona)

1. Dopisz album do `_OtakOs_Wymiar/teostory/jukebox/boxy.json`
   (`id`, `nazwa`, `katalog` w `OtakOS RADIO Album's`, `artysci`, `pomin`, `kolejnosc`).
   ⚠️ **Tytuł stacji bierze się z NAZWY PLIKU** (`01. Tytuł (cokolwiek w nawiasie).wav` → „Tytuł”).
   Zostaw w `pomin` mp3-kę bliźniaczą mastera, inaczej powstaną dwie stacje z jednego utworu.
2. `POST /api/jason/boxy/<id>/import` → stacja + paczka wydawnicza (master.wav 44,1/16/stereo, original.mp3, metadata).
3. `POST /api/jason/kampanie/<id>/przerysuj-okladke {prompt}` → `cover_3000x3000.jpg` (Paleta/FLUX, lokalnie).
4. `POST /api/jason/kampanie/<id>/teledysk {plik}` — **plik musi leżeć w `_OtakOs_Wymiar/produkcje/…`**, inaczej odmowa.
5. `POST /api/jason/kampanie/<id>/teo-story` → storyboard 0.00G + projekt w TeO Story Studio (Teatr).
6. `POST /api/jason/kampanie/<id>/ksiega` → Żywa Księga + `manuskrypt_000g.pdf`.
7. `POST /api/jason/kampanie/<id>/opodysk` → `opodysk_youtube_16x9.mp4`.

### Tekst utworu — jedyna obsługiwana droga

`POST /api/jason/boxy/<id>/teksty {playlista: "<link do PLAYLISTY Suno>", okladki: false}`

Bez tekstu storyboard ma **jedno ujęcie na cały utwór** i Opodysk nie ma czego montować.
Gdy tekst wejdzie, `teo-story` przebuduje storyboard sam (kod wykrywa „1 ujęcie + jest tekst”).

- ⚠️ **Musi to być playlista, nie utwór.** `idPlaylistySuno` wyciąga UUID z czegokolwiek, więc link
  do utworu przejdzie walidację i padnie dopiero na `playlists-list-clips`. Link `suno.com/s/<kod>`
  przekierowuje na `suno.com/song/<uuid>` — to KLIP. Playlistę znajdziesz darmowym
  `POST /api/suno/wywolaj {narzedzie:"playlists-list"}`.
- `okladki: false` zostawia okładkę narysowaną Paletą; `true` podmienia ją na okładkę z Suno.
- Dopasowanie idzie **po długości i tytule** — w pierwszym przebiegu różnica wyniosła 0 s.
- Wpisanie tekstu ręcznie w pliku kampanii to obejście systemu — nie robimy tego bez zgody Suwerena.

### ⚠️ Storyboard Katedry ma JEDEN świat wpisany na sztywno

`services/StoryboardTeledysku.js`:

```js
export const KLIMAT_TELEDYSKU = 'StarLight Diner 0.00G world: a late-night retro diner, rain outside, …';
export const POSTACIE = { Elara: '…', Kael: '…' };
```

Ten łańcuch trafia do **każdego** promptu ujęcia (`prompt169`, `prompt916`, `promptKadru`).
Czyli **każdy album dostaje retro diner z Elarą i Kaelem**, niezależnie od tego, o czym jest utwór.
Dla albumu świątecznego Opodysk narysowałby nocny bar zamiast Bożego Narodzenia.

Dopóki świat nie jest brany z albumu/stacji: **obraz niesie teledysk hybrydowy** (ten protokół),
a Opodysku dla albumów spoza świata Diner nie odpalamy.

## KROK 8 — IMPRESARIAT ⚠️

```
POST /api/impresario/enqueue
```

Opis tej trasy mówi „dodaje nowe zlecenie publikacji do kolejki” i to **wprowadza w błąd**.
`wiesio-bridge.js` (~20256) ma pętlę:

```js
const IMPRESARIO_INTERVAL_MS = 15_000;
setInterval(() => ImpresarioService.getInstance().processNextJob(), IMPRESARIO_INTERVAL_MS);
```

**`enqueue` = WYSYŁKA NA YOUTUBE w ciągu ~15 sekund.** 2026-12-04 film poszedł tą trasą na kanał
Suwerena jako *unlisted*, zanim ktokolwiek zdążył zareagować. Katedra **nie ma** ścieżki kasowania
(`videos.delete` nigdzie nie jest podpięte) — usunięcie wymaga ręcznej roboty w YouTube Studio.

**Zasada: `enqueue` wołamy wyłącznie po wyraźnym „tak” Suwerena na konkretną publikację.**
Chcesz tylko odłożyć plik? Połóż go w `_OtakOs_Move/Teledyski/` i powiedz gdzie.

---

## Rachunek pierwszego przebiegu

| pozycja | wynik |
|---|---|
| scen FLUX | 24 rozkładówki, 1536×864 |
| długość | 256,000 s (30,04 Ruch + 217,96 utwór + 8,00 klocek YT) |
| plik | 1920×1080 h264 24 fps + AAC 48 kHz stereo, 220 435 537 B |
| koszt zewnętrzny | 0 zł |
