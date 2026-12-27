# Drift report — CLAUDE.md (wycinek) · 2026-12-14

_Złota rybka: recenzent bez kontekstu rozmowy (EGM drift report)._

Wycinek: osiem kolejnych punktów „Mapy modułów”, których żaden wcześniejszy raport nie sprawdzał (od „Wypożyczalni Żywych Ksiąg” do „Głosów hybrydowych”). Twierdzenia o innych repozytoriach (portal, TeO Story) sprawdzano tylko tam, gdzie ich folder leżał na dysku.

## 📚 Wypożyczalnia Żywych Ksiąg — teostory.studio
- Opis nieścisły: domyślne `OTAKOS_TEOSTORY_ORIGINY` w kodzie to `'https://teostory.studio,https://www.teostory.studio'` (`services/WypozyczalniaKsiag.js:31`). CLAUDE.md podaje samo `https://teostory.studio`.
- Opis niepełny. Kod ma trasy, których CLAUDE.md nie wymienia:
  - publiczne: `GET /wizytowka/teostory/suweren` (`WypozyczalniaKsiag.js:693`) oraz `POST /wizytowka/teostory/:id/oferta` (`:715`; Straż wpuszcza ją przez `SCIEZKA_WYPOZYCZENIA` `(wypozycz|oferta)`, `services/StrazMostu.js:177`);
  - tylko dla maszyny: `GET /api/books/klucz-suwerena` (`:702`), `GET /api/books/:id/pelna|obraz/:plik|dzwiek/:plik` (`:640–652`), `POST /api/books/:id/przeloz-opis` (`:621`), `POST /api/books/:id/audio-strony` (`:623`).

## 📖✍️ Silnik Żywych Ksiąg
- No drift detected.

## 📱🟢🏛️📻 Wielki Floom Spinający — Canvas, Spotify, Wystawa, Szafa
- No drift detected.

## 📻🎁 Boxy Muzyki: paczki publicznie + BOX JAKO ALBUM JASONA
- Opis niepełny: trasa `POST /api/jason/boxy/:box/teksty/zdejmij` istnieje (`services/JasonOrchestrator.js:2529`), ale CLAUDE.md jej nie wymienia.

## 🎭 Okno Opodysku w portalu teostory.studio + media + narracja + ikona
- **BUG?** `mediaOpodysku` szuka Canvasu Fuzja pod nazwą `spotify_canvas_9x16_8s_fuzja.mp4` (`JasonOrchestrator.js:1955`). Tymczasem `zapiszCanvas` zawsze zapisuje plik jako `PLIK_CANVAS` = `spotify_canvas_9x16_8s.mp4` (`:65`, `:2293`). Nazwy z końcówką `_fuzja` nie ma nigdzie indziej w repo. Skutek: `canvas-fuzja.mp4` nie trafia do mediów księgi, więc portal nie dostaje pętli Canvas. Sprawdzone ponownie grepem przy zapisie raportu.
- Opis nieścisły: `MEDIA_KSIEGI` ma 7 nazw, nie 5. Dochodzą `tlo.mp3` i `film.mp4` (`services/WypozyczalniaKsiag.js:46`). Te same nazwy są w `SCIEZKA_TEOSTORY` (`StrazMostu.js:160`) i w `mediaOpodysku` (`JasonOrchestrator.js:1954`, `:1959`).
- Opis nieścisły (portal): w portalu nie ma zmiennej `VITE_SZAFA_URL`. Link do Szafy jest stały: `const SZAFA = '/jukebox'` (`TeOStory.studio-on-demaind/src/Opodysk.tsx:163`, `:182`).
- Opis nieścisły (portal): ikony PNG nie nazywają się `ikona-katedry-*`. W portalu są pliki `favicon-32.png`, `icon-180.png`, `icon-192.png` i `icon-512.png` (`index.html:6–7`). Plik `ikona-katedry.svg` istnieje i jest podpięty.
- Opis niepełny: `POST …/narracja` przyjmuje też pola `zRekopisu` i `serial`, nie tylko `{odNowa?}` (`JasonOrchestrator.js:2613`).

## 📖📜 Księga, Manuskrypt PDF i Rolowany Pergamin z Opodysku + nazewnictwo 0.00G
- Opis nieścisły: według CLAUDE.md księga zaczyna się stroną „Tekst utworu”, a po niej idą akty. W kodzie ta strona jest dopisywana na KOŃCU, po pętli aktów (`JasonOrchestrator.js:1881`, `:1888`).
- Opis nieścisły: strony księgi Wypożyczalni mają tytuły „Akt N · …” (`:1881`). „HACT n” występuje tylko w manuskrypcie PDF (`services/DrukOpodysku.js:35`) i w partyturze. Nazewnictwo 0.00G nie jest więc jednolite.

## 🎙️ ElevenLabs — Voice Cast 0.00G, wieczny cache, Sound Effects
- Opis niepełny. Kod ma trasy, których CLAUDE.md nie wymienia:
  - `GET|PUT /api/elevenlabs/ksiega/:id/obsada`;
  - `POST /api/elevenlabs/ksiega/:id/obsada/preset`;
  - `GET|PUT /api/elevenlabs/wymowa` (`services/ElevenLabs.js:458–462`).
- Opis niepełny: kod ma czwarte miejsce nagrań, `klucz` → `teostory/jukebox/lektor/<odcisk>` (`wiesio-bridge.js:9636`). CLAUDE.md wymienia trzy: opodysk, wpis, ksiega.
- Opis nieścisły: miejsce `wpis` to `_OtakOs_Wymiar/teostory/wpisy/<id>/voices` (`wiesio-bridge.js:9634`). CLAUDE.md opisuje je ogólnie jako „katalog Żywych Wpisów księgi”, co jest zgodne, ale nie podaje ścieżki.

## 🏠 Głosy hybrydowe: ElevenLabs + VoiceStudio
- No drift detected.
