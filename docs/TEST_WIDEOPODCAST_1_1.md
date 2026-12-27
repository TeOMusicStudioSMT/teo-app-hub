# 🎙️ Wideopodcast 1/1 — karta testu „od kliknięcia do gotowego nagrania"

> Stan na 2026-11-28, po restarcie mostu. Co sprawdzone na żywo, a co czeka na Ciebie.
> Zasada nadrzędna: **miks powstaje w karcie przeglądarki Katedry** (kanwa + AudioContext).
> Zamknięta karta = most nie ma czego nadać ani nagrać. Dlatego pilot mówi „Katedra nie słucha",
> a nie udaje, że nadaje.

## ✅ Sprawdzone na żywym moście (bez Ciebie, 2026-11-28)

| Co | Wynik |
|---|---|
| `GET /api/studio/kanaly` | 200 — 0 kanałów, 5 presetów, limit 6 |
| ffmpeg | obecny (`node_modules/ffmpeg-static/ffmpeg.exe`) |
| `POST /api/studio/pilot` przy zamkniętym Hubie | **409** `katedraSlucha: false` ✅ |
| nieznane polecenie | **400** z listą znanych ✅ |
| SSE `GET /api/studio/pilot/strumien` | 200, `text/event-stream`, ramka `witaj` ✅ |
| meldunek stanu → `GET /api/studio/stan` | `katedraSlucha: true`, scena QUAD, recSekundy 12 ✅ |
| polecenie `program → ORB` | doszło do karty przez SSE (`doszlo: 1`) ✅ |
| karta odeszła | `katedraSlucha: false`, `stan: null` — most milczy ✅ |
| zapis kanału + maska | klucz nigdy nie wraca, tylko `••••-TOWA` ✅ |
| zmiana nazwy BEZ klucza | klucz **został** (reguła „pominięty = zostaw stary") ✅ |
| usunięcie kanału | lista pusta, skarbiec przywrócony ✅ |
| rewizor `--zywy` | 1311 tras, 0 dubli, 0 nieznanych wywołań ✅ |
| tunel | `katedra.otakos.wtf`, autostart wł. |
| strona gościa `/gosc/` | 200 |

## 🔴 KROK 1 — nagranie lokalne (5 minut, bez kluczy i bez widowni)

1. Hub → zakładka **Wideopodcast 1/1**. Zgoda na kamerę i mikrofon.
2. Patrz na pasek pod podglądem: ma być `🎛️ pilot: SŁUCHAM` (to dowód, że SSE stoi).
3. Wpisz tytuł odcinka. **⏺ NAGRYWAJ**.
4. Pogadaj ~20 s. Zmień scenę (PROGRAM → QUAD → PIP), przełącz źródło.
5. **⏹ STOP**. Czekaj na `✅ zapisano` — to nie ozdoba, to handshake `stop` z mostem.
6. Sprawdź plik: `F:\5 stars\TeO STUDIO\_Nagrane_Podcasty\`

**Na co patrzeć:** plik ma mieć **rozmiar większy od zera** i dać się odtworzyć.
⚠️ W katalogu leży `2026-08-11_22-14-27_Odcinek.webm` o rozmiarze **0 bajtów** (sierpień) —
jeśli nowy też wyjdzie pusty, to jest nasz pierwszy prawdziwy błąd do naprawy.

## 📡 KROK 2 — multistream (gdy zechcesz wejść na antenę)

1. Panel **📡 KANAŁY NADAWANIA** → preset **YouTube Live** → wklej Stream Key ze Studia YT.
2. Dodaj drugi kanał (Twitch / Kick / własny), jeśli chcesz równolegle.
   ⚠️ **Kick daje KAŻDEMU inny host** — preset to podpowiedź kształtu, prawdziwy adres kopiujesz z panelu Kicka.
3. Przełącz kanał na **ON**. Pasek pokaże „na antenę pójdzie: …".
4. **📡 NA ANTENĘ**. W YouTube Studio ma wejść obraz.
5. Zejdź z anteny. Lokalna kopia nagrania zapisuje się **niezależnie** — strumień idzie do YT,
   plik na dysk, żadne z nich nie przechodzi przez Kwantowy Tunel.

**Na co patrzeć:** padnięty jeden kanał (zły klucz) **nie może** zabrać pozostałych —
pilnuje tego `onfail=ignore` w muxerze `tee`. Zły klucz Kicka = Kick milczy, YouTube nadaje dalej.

## 🎛️ KROK 3 — pilot z telefonu (StoL)

> ⚠️ Apka wymaga zbudowania: na tej maszynie nie ma Javy ani Android SDK.
> Buduje CI `.github/workflows/apk.yml`.

1. StoL → Katedra → **🎙️ Wideopodcast 1/1**.
2. Przy ZAMKNIĘTYM Hubie: przyciski mają być **wygaszone** + „otwórz Hub".
3. Otwórz Hub → telefon w ≤ 5 s pokazuje scenę, źródło i licznik nagrania.
4. Z telefonu: zmień scenę, przełącz źródło, zadaj pytanie ORBA, START/STOP nagrania.
5. **Telefon jako kamera:** sekcja kamery → WebView na `katedra.otakos.wtf/gosc/?pokoj=KOD`
   (kod bierze się z mostu, więc nie trafisz do pokoju-widma). Zgoda na kamerę → wchodzisz jako CAM.

**Na co patrzeć:** obraz z telefonu leci **po LAN-ie** (WebRTC), tunelem idzie tylko uścisk dłoni.
Jeśli telefon nie dostaje kamery po `http://192.168.…` — to nie błąd, przeglądarka wymaga HTTPS.
Idź przez tunel.

## 🚫 Czego NIE sprawdzono

- **Prawdziwej transmisji na YT/Twitch/Kick** — skarbiec nie ma żadnego klucza (`STREAM_KEY` pusty).
- **Nagrania end-to-end z UI** — to Twój Krok 1.
- **Aplikacji StoL** — nie skompilowana tutaj (brak Javy i Android SDK).
- **Telefonu jako kamery na prawdziwym urządzeniu.**
