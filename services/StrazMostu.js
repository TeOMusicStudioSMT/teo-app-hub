/**
 * 🛡️ StrazMostu — autoryzacja i ograniczenie zasięgu Wiesio-Bridge (0.00G)
 *
 * PROBLEM, KTÓRY ROZWIĄZUJE: Most nie miał ŻADNEJ kontroli — każde żądanie było
 * równe, a wystawia `EXEC_SYSTEM_CMD` (dowolna komenda PowerShell) i `WRITE_FILE`.
 * Przy otwartym Kwantowym Tunelu ktokolwiek znający adres miał zdalne wykonanie
 * kodu na maszynie Suwerena — obok `identity.json`, walleta i `.env`.
 *
 * DWIE WARSTWY, CELOWO NIEZALEŻNE:
 *
 *  1. KLUCZ SESJI — żądanie spoza maszyny musi go podać. Odcina skanery,
 *     przypadkowych gości i boty pukające po adresach *.trycloudflare.com.
 *
 *  2. OGRANICZENIE ZASIĘGU — nawet Z POPRAWNYM KLUCZEM żądanie zdalne nie
 *     uruchomi komendy systemowej ani nie zapisze pliku. To jest ta ważniejsza
 *     warstwa: kod QR NIESIE klucz, więc zdjęcie ekranu = wyciek klucza.
 *     Bez drugiej warstwy wyciek QR znaczyłby przejęcie maszyny; z nią znaczy
 *     tyle, że ktoś obcy może przełączyć Suwerenowi utwór w radiu.
 *
 * Maszyna Suwerena (localhost) działa jak dotąd — bez klucza, bez ograniczeń.
 * Kto siedzi przy klawiaturze, ma i tak pełny dostęp do systemu.
 */

import crypto from 'crypto';
import fsSync from 'fs';
import fs from 'fs/promises';
import path from 'path';

/** Plik klucza. Rozszerzenie `.key` jest już objęte `.gitignore` (`*.key`). */
const PLIK_KLUCZA = 'straz_mostu.key';

/** Nazwa nagłówka i parametru — parametr przydaje się dla <audio>/<img>, gdzie nagłówka nie da się dołożyć. */
export const NAGLOWEK_KLUCZA = 'x-teo-klucz';
export const PARAM_KLUCZA = 'k';

/**
 * Akcje, których żądanie ZDALNE nie wykona nigdy — nawet z poprawnym kluczem.
 * Lista jest jawna i konserwatywna: jak coś zapisuje, uruchamia albo kasuje, to tu jest.
 */
export const AKCJE_TYLKO_LOKALNE = new Set([
    'EXEC_SYSTEM', 'EXEC_SYSTEM_CMD', 'EXEC_COMMAND', 'EXEC_OLLAMA_CLI',
    'WRITE_FILE', 'WRITE_FILE_CONTENT', 'APPEND_CHUNK',
    'DELETE_LOCAL_PREMIERE', 'LIST_MOVE',
    'SAVE_KRONIKA', 'SAVE_METADATA', 'SAVE_PODCAT', 'SAVE_SONIC_VECTORS',
    'MCP_UI_BUILD', 'FINISH_PODCAT',
]);

/**
 * Ścieżki REST, których żądanie ZDALNE nie dotknie (dopasowanie po prefiksie).
 * Mechanik stosuje łatki do kodu, kuźnie zapisują pliki, głos klonuje próbki —
 * to wszystko należy do maszyny, nie do tunelu.
 */
export const SCIEZKI_TYLKO_LOKALNE = [
    '/api/mechanic/apply', '/api/mechanic/enqueue', '/api/mechanic/reject',
    '/api/forge/', '/api/gameforge/', '/api/voice/clone',
    '/api/teledysk/render', '/api/video/edit',
    '/api/straz/',
    '/api/tunel/',   // tunelu nie odpala się (ani nie gasi) z tunelu
    '/api/system/free',   // zamyka procesy na maszynie
    '/api/choreografie', '/api/taniec/',   // 🩰 choreografie, nagrania występów i zgłoszenia do turniejów — przy maszynie
    '/api/gol-dnia',   // ⚽ Gol Dnia: zwiad w sieci (koszt), FLUX, głos, publikacja — tylko przy maszynie
    '/api/zebrra-taniec',   // 🩰 Taniec w Zebrra Sports: model, głos, nagranie, publikacja — tylko przy maszynie
    '/api/wieczor-tanca',   // 🌙 Wieczór Tańca: zakłada odcinki programów, skleja film, publikacja — tylko przy maszynie
    '/api/mame-leon',   // 🦎 Mame Leon Show: model, głos, nagranie, publikacja — tylko przy maszynie
    '/api/live-animacja',   // 🎥✨ Live + Animacja: nagrania Suwerena i składanie filmu — tylko przy maszynie
    '/api/zywa-ksiega',   // 📖 Żywa Księga: wpisy Suwerena, nagranie twarzy, stado (model, FLUX) — tylko przy maszynie (publiczny odczyt = wizytówka, krok 3)
    '/api/grv/wlasnosc',     // 🌀 Księga własności przedmiotów (portale między grami) — tylko przy maszynie
    '/api/grv/ladownia',   // 💰 Ładownia, wraki i Pula Skarbów: ruch prawdziwych GRV — tylko przy maszynie
    '/api/sklep-statkow',   // ⛵🛒 Sklep Statków: wystawienie i zakup za GRV — tylko przy maszynie
    '/api/grv/statki',       // ⛵ Statki GRV: podpisana księga wodowań, rejsów i rozbić — tylko przy maszynie
    '/api/grv/odcisk',       // 🖐️ Odcisk partii: most odtwarza zapis gry — tylko przy maszynie
    '/api/maszyna-wzorow',   // 🎰 Maszyna Wzorów: model i Stół — przy maszynie
    '/api/twory',            // 📎 Twory Stada: model, FLUX i podpisana księga — przy maszynie; ✓ z telefonu idzie przez Izbę
    '/api/grv/kapitanowie',   // 🛟 Rozbitkowie z innych Katedr na naszym morzu — tylko przy maszynie
    '/api/grv/gry',          // 🪙 Sakiewka gier: GRV znalezione i wydane w grach — tylko przy maszynie
    '/api/teoquest/',        // 🎁 Łupy Stada: talizmany do TeoQuest (model, puppeteer) — przy maszynie; z telefonu decyzje idą przez Izbę zgód
    '/api/grv/przedmioty',   // 🔏 Pieczęć Katedry na przedmiotach gier: podpis kluczem wizytówki — tylko przy maszynie
    '/api/firma/',   // 🏢 Firma: profil biznesu, Skarbnik (przychody/koszty), Mecenas (szkice dokumentów) — tylko przy maszynie
    '/api/zebrra-fashion',   // 👗 Zebrra Fashion: FLUX, model, głos, publikacja — tylko przy maszynie
    '/api/zebrra-news',   // 📰 Zebrra News: nagłówki z sieci, model, FLUX, głos, nagranie, publikacja — tylko przy maszynie
    '/api/game-show',   // 🎪 odcinki TeO Game Show (GPU, ffmpeg) i kanał programu — przy maszynie; ✓ publikacji zostaje w Izbie
    '/api/suno-album',   // 🎵 album Suno pobiera pliki do biblioteki muzyki — przy maszynie
    '/api/jason/',   // 🎛️ Jason: kampanie wydają kredyty Suno i liczą FLUX — przy maszynie; start i odczyt także ze sparowanego telefonu (Stół Narad w StoL)
    '/api/suno/',   // 🎵🔌 Suno MCP: konto Suno Suwerena (OAuth), kredyty, utwory do biblioteki — przy maszynie
    '/api/warsztat-stada',   // 🛠️ Warsztat Stada: propozycje stada (model, puppeteer), przepis świata — przy maszynie; z telefonu decyzje idą przez Izbę zgód
    '/api/brief',   // ☀️ Poranny brief: przegląd całej Katedry (publikacje, sklep, błędy) — przy maszynie
    '/api/obsada',   // 🎭 Stała Obsada Katedry: obrazy aktorów, karty FLUX (GPU) — przy maszynie
    '/api/bieg-sprawnosci', '/api/radio-gier',   // 🏃 benchmark modeli na grach i 📻 dzienny utwór: przeglądarka, model i karta — tylko przy maszynie
    '/api/drzewo',   // 🌳 Żywe Drzewo Katedry: synapsy i historia produkcji — tylko przy maszynie
    '/api/nocny-bieg',   // 🌙 Nocny Bieg RooM: otwiera przeglądarkę, wydaje model — tylko przy maszynie
    '/api/muzyka-flash', // 🎼 ACE-Music Flash: włącza usługę i zajmuje kartę na minuty — tylko przy maszynie
    '/api/budowniczy',   // 🏗️ Budowniczy Pokojów: wydaje model i stawia pokoje — tylko przy maszynie
    '/api/arena-stado',   // 📜🔮 Arena Stada (ACH SQUER C): wydaje model, pisze plik gry — przy maszynie; ✓/✕ z telefonu idzie przez Izbę zgód
    '/api/eskapady',   // 🎬 Studio Eskapad AI: nagrania biegów Towarzysza do kolejki Zebra/montaż/Impresariat — przy maszynie
    '/api/vork',   // ⚡ vork: belki i nakładki renderuje karta graficzna Katedry — przy maszynie
    // Stado należy do Katedry: telefon (StoL) PATRZY — nie publikuje migawki, nie paruje
    // innych urządzeń i nie odłącza ich. Jego jedyne zdalne wejście to /api/stado/paruj.
    '/api/stado/publikuj', '/api/stado/parowanie', '/api/stado/odlacz',
    '/api/stado/projekt/', '/api/stado/model',   // ponawianie zleceń i zmiana silników — decyzje Suwerena przy maszynie
    '/api/stado/powitanie/zrob',   // film powitania liczy się na karcie graficznej maszyny
    '/api/kuznia-soup/',
    '/api/kuznia-colab',   // 🧪 notatnik Colab niesie dane treningowe Katedry — składa się i pobiera tylko przy maszynie
    // 📺 Konto YouTube (klient OAuth, łączenie, rozłączanie) i skarbiec kluczy — tylko przy maszynie.
    // Publikacje (/api/youtube/publikacje*) telefon może zatwierdzać z kluczem (Izba Akceptacji).
    '/api/impresario/youtube/', '/api/impresario/secrets/',
    // 📱 Formaty i sieci: ffmpeg na maszynie, konta TikTok/Instagram (klucze aplikacji, OAuth) i ✓ wysyłki do sieci — tylko przy maszynie
    '/api/formaty', '/api/impresario/tiktok/', '/api/impresario/instagram/', '/api/impresario/spotify/',
    '/api/pliki/upusc',   // zapis upuszczonego pliku do katalogu projektu — tylko przy maszynie   // trening modeli trwa godziny na karcie graficznej i pisze po dysku — tylko przy maszynie
    '/api/zwiadowca/szukaj', '/api/zwiadowca/kandydat/', '/api/zwiadowca/link', '/api/zwiadowca/promocje', '/api/zwiadowca/dystrybucja',   // zwiad i pobieranie modeli (GB na dysk) — decyzja przy maszynie
    '/api/jo-puso',   // 📦 brama paczek One Jo-Puso pisze plik w FOLDERZE GRY na dysku — tylko przy maszynie
    '/api/orb/pamiec',   // 🔮 pamięć ORBA to zapis rozmów Suwerena — nie wychodzi poza maszynę
    '/api/porzadki/usun',   // kasowanie plików i modeli — tylko przy maszynie
    '/api/glowny/',   // Główny (Claude Code) zmienia pliki Katedry — rozmowa i zgody tylko przy maszynie
    '/api/ted/',   // 💹 TeD (prywatny moduł): klucze portfela, zakłady, swapy, zlecenia giełdowe — prawdziwe pieniądze, tylko przy maszynie
    '/api/argo/',   // ⚗️ Neon BoB (Gemini) czyta pliki Katedry i TGS, zmienia je po ✓ — rozmowa i zgody tylko przy maszynie
    '/api/aktualizacja/zastosuj', '/api/aktualizacja/cofnij',   // podmiana kodu Katedry — tylko przy maszynie
    '/api/wizytowka/',   // profil i meldunek wizytówki zmienia Suweren przy Katedrze (sama /api/wizytowka jest publiczna)
    '/api/dyrygent/zastosuj', '/api/modele/karta',   // stałe silniki TeOgochi i karty modeli zmienia Suweren przy Katedrze
    '/api/dyrygent/partytury', '/api/dyrygent/straz',   // 📜 partytury i 🛡️ straż modeli (zmienia przydział silników) — tylko przy Katedrze
    '/api/klub-mistrzow',   // 🏛️ Klub Mistrzów: ogłaszanie eventów globalnych i zwiad po sieci — decyzje przy Katedrze
    '/api/mistrz-gry',   // 🎲 Mistrz Gry Teterhii: orzeczenia na Jev/modelu (koszt) i kronika — gra z mostu Katedry (gość zdalny = etap MRPG)
    '/api/aranz',   // 🎼 Joanna aranżuje szkic: model Joanny, pliki biblioteki, ACE-Step na karcie — tylko przy Katedrze
    '/api/master',   // 🎛️ mastering utworu biblioteki w SoundCraft: pisze master obok oryginału w _OtakOs_Muzyka — tylko przy Katedrze
    '/api/jam',   // 🎹 Jam z Joanną: model Joanny i zapis nagrania do biblioteki muzyki — tylko przy Katedrze
    '/api/baza-wiedzy',   // 📚 Baza Wiedzy: prywatne materiały Suwerena (Shoudy © Crimson Circle IP) — tylko przy maszynie, nigdy przez tunel
    '/api/uprzaz',   // 🧬 Harness²: przebiegi na modelu Katedry, ✓ uprzęży zmienia prompty TeOgochi — tylko przy Katedrze
    '/api/kompozytor',   // 🏛️⚡ JaJo Kompozytor: osie czasu na modelu Katedry, zamówienia u Joanny (GPU) — tylko przy Katedrze
    '/api/mistrz',   // 🥚 JaJo Mistrza: dziennik poprawek Suwerena i lekcje na jego modelu — tylko przy Katedrze
    '/api/modele/zadania',   // 🎯 wybór modeli zadań technicznych — decyzja przy Katedrze
    '/api/postac-katedry',   // 🏛️ postać Katedry: FLUX/TRELLIS, zdjęcie z dysku, publikacja — tylko przy Katedrze (plik postaci publicznie: /wizytowka/postac.glb)
    '/api/bestiariusz',   // 🐾 Bestiariusz Mini — zapis do plików gry, tylko przy Katedrze
    '/api/bohaterowie',   // 🧝 bohaterowie gry: FLUX/TRELLIS na karcie i zapis do plików gry — tylko przy Katedrze
    '/api/merch',   // 🖨️ Pracownia merchu: kredyty Meshy, pliki brył wychodzą z Katedry — tylko przy maszynie
    '/api/game-studio/', '/api/unity/',   // 🎮 MCP Game Studio (test gry w Chrome, tsc na kopii) i 🎲 Unity (uruchamia edytor, buduje, kopiuje bryły) — tylko przy maszynie
    '/api/assety3d/chmura',   // ☁️ Meshy = rachunek za kredyty i bryła wychodzi z Katedry — tylko przy maszynie
    '/api/aktorzy', '/api/wywiady',   // 🎭 obsada wskazuje zdjęcia z dysku, nagranie liczy ffmpeg na maszynie — tylko przy Katedrze
    '/api/studio-podcast',   // 🎙️ Studio Podcastu: zdjęcia z dysku, ffmpeg i klon głosu — tylko przy Katedrze
    '/api/sceny',   // 💬 Sceny dialogowe: kadry z dysku i ffmpeg — tylko przy Katedrze
    '/api/studio/rtmp-key', '/api/studio/kanaly', '/api/studio/pilot', '/api/studio/stan',   // 📡 Wideopodcast: klucze transmisji, kanały, strumień poleceń — przy maszynie; z telefonu tylko WZOR_PILOTA_DLA_SPAROWANYCH
    '/api/studio3d',   // 🧊 Studio 3D z kadru: zdjęcia z dysku, model głębi i Blender — tylko przy Katedrze
    '/api/usta',   // 👄 Usta aktorów: instalacja środowiska i wag — tylko przy Katedrze
    '/api/skladnica', // 📦 Składnica: wspólne assety (zapis, import z dysku, kosz) — tylko przy Katedrze
    '/api/sklep-pokojow',   // 🛒 Sklep Pokojów: wystawienie i ZAKUP za GRV (przelewy między Katedrami) — tylko przy maszynie
    '/api/swiaty-katedry',   // 🌍 Pokoje Światów Katedry: zapis manifestów w folderze gry, historia, cofnięcie — tylko przy maszynie
    '/api/gielda-mocy',   // ⚡ Giełda mocy: oferta tej Katedry ustawia się tylko przy niej
    '/api/vault/status', '/api/vault/set', '/api/vault/sekret/', '/api/vault/resetuj',   // 🔐 Skarbiec 0.00G — tylko przy Katedrze
    '/api/stripe', '/api/sklep-mini', '/api/jukebox', '/api/books', '/api/elevenlabs', '/api/zywe-wpisy', '/api/galezie-ksiag', '/api/zywe-ksiegi', '/api/manuskrypt', '/api/stol-produktowy', '/api/sklep-linki', '/api/printful',   // 💳🐾 płatności Stripe i Sklep Mini (zgody na kredyty Meshy, wystawianie) — tylko przy Katedrze
    '/api/towarzysz/',   // 🤖☁️ silniki chmury Towarzysza RooM — każde zapytanie płaci kluczem Suwerena ze Skarbca
    '/api/kibel/most', '/api/modele/chmura',   // 🔗 klucze Kibla dla mostu i modele z konta dostawcy — tylko przy Katedrze
    '/api/jev',   // ⚖️ Jev (TypeSafe) = rachunek za tokeny — tylko przy Katedrze
    '/api/koherencja',   // 🫀 Koherencja Katedry — nazwy modeli i błędy mostu, tylko przy maszynie
    '/api/mozg',   // 🧠 Mózg Katedry: domyślne modele Katedry — ustawia tylko Suweren przy Katedrze
    '/api/tryb',   // ☁️/🏠 Tryb Katedry (CLOUD/JusT) = rachunek za tokeny — przełącza tylko Suweren przy Katedrze
    '/api/glos/',   // 🎙️ głos ze stemu: zapisuje próbki klonu i profile głosu — tylko przy Katedrze
    '/api/gry',   // 🏝️ paczki gier: udostępnianie, instalacja cudzej paczki (zapis na dysk) — tylko przy Katedrze; publicznie tylko /wizytowka/gra/…
];

/**
 * Wyjątki od SCIEZKI_TYLKO_LOKALNE (dokładna ścieżka): zdalnie z kluczem sesji wolno, ale sama
 * trasa i tak żąda tokenu SPAROWANEGO telefonu (dostepStada) — sam klucz tunelu nie wystarczy.
 * Suweren (2026-09-24): „tak, pozwól zakładać projekty z telefonu".
 * Suweren (2026-09-29): zwalnianie pamięci „z poziomu Katedry i Stołu" — /api/system/free z telefonu tylko
 * po PID i z tokenem parowania (sprawdza trasa); zamykanie po nazwie zostaje przy maszynie.
 */
/**
 * 🪪 Wizytówka Katedry (services/Wizytowka.js) — JEDYNE, co most pokazuje każdemu bez klucza:
 * GET/HEAD wizytówki i jej plików. Suweren (2026-10-02): wizytówki Katedr przewijane na otakos.wtf.
 * Adres tunelu trafia wtedy do rejestru, więc wszystko poza tą listą dalej żąda klucza sesji.
 * Trasy same oddają 404, gdy Katedra nie ma nicka (wizytówka wyłączona).
 */
export const SCIEZKI_WIZYTOWKI = { dokladne: new Set(['/api/wizytowka', '/wizytowka/postac.glb']), prefiksy: ['/wizytowka/plik/', '/wizytowka/plakat/', '/wizytowka/postac-'] };
/**
 * 🏝️ Paczki gier (services/PaczkiGier.js): manifest, zip i pliki gry dla gościa — z podkatalogami (assets/, assety/),
 * dlatego osobny prefiks. Trasa sama oddaje 404 dla gier, których Suweren nie udostępnił, i nie wychodzi poza dist.
 */
export const PREFIKS_GIER = '/wizytowka/gra/';
export const SCIEZKA_PLATNOSCI = /^\/wizytowka\/gra\/[a-z0-9-]{2,48}\/platnosc$/;
/** 🛒 Sklep Pokojów (services/SklepPokojow.js): katalog wydawcy (GET), zgłoszenie karty, zapłata i odbiór pokoju (POST, podpisy z rejestru). */
export const SCIEZKA_POKOJOW = /^\/wizytowka\/pokoj(e|e\/zgloszenie|\/po-[0-9a-f]{12}\/(platnosc|odbior))$/;
/** ⛵ Sklep Statków (services/SklepStatkow.js): oferty tej Katedry (GET) oraz zapłata za statek i tantiemy (POST, podpisy z rejestru). */
/** 🌍 Wspólna Pula Skarbów (services/WspolnaPula.js): prośba o mapę, zgłoszenie wykopania i wypłata. Każde z podpisem klucza z rejestru. */
export const SCIEZKA_SKARBOW = /^\/wizytowka\/skarby\/(mapa|wykop|platnosc)$/;
/** 🛟 Kapitanowie z innych Katedr (services/CudziKapitanowie.js): prośba o rozbitka i meldunek o ratunku, z podpisem. */
export const SCIEZKA_KAPITANA = /^\/wizytowka\/kapitan\/(tratwa|ratunek)$/;
export const SCIEZKA_STATKOW = /^\/wizytowka\/(statki|statek\/(statek-[0-9a-f]{12}-[0-9a-f]{8}|tantiemy)\/platnosc)$/;
export const SCIEZKA_PLACU = /^\/wizytowka\/plac\/[a-z0-9-]{2,48}(\/wyjdz)?$/;
/** 💃🥊 Ring taneczny (services/RingTaneczny.js): lista pokoi (GET), meldunki pojedynku (POST) — w pamięci mostu, bez modeli. */
/** 🐾🛒 Sklep Mini (services/SklepMini.js): zakup = sesja Stripe zakładana przez most (cena z rzadkości liczy most). */
export const SCIEZKA_ZAKUPU = /^\/wizytowka\/sklep\/pk-[0-9a-f]{8}\/kup$/;
/** 📚 Wypożyczalnia Żywych Ksiąg (services/WypozyczalniaKsiag.js): portal teostory.studio — katalog, okładka, czytanie, odbiór (GET), wypożyczenie (POST). */
// 🌿 + żywe wpisy księgi: liczniki (`/zywe`), oś wpisów (`/wpisy`), załączniki wpisów (`/wpis/w-….png|jpg|mp3`)
export const SCIEZKA_TEOSTORY = /^\/wizytowka\/teostory(\/odbior|\/zywe|\/suweren|\/[a-z0-9][a-z0-9-]{2,63}\/(okladka|czytaj|wpisy|wpis\/w-[0-9a-f]{8}\.(png|jpg|mp3)|obraz\/obraz-\d{1,3}\.(png|jpg|webp)|audio\/(audio-\d{1,4}|muzyka)\.mp3|media\/(piesn\.mp3|tlo\.mp3|canvas-fuzja\.mp4|pergamin\.pdf|manuskrypt\.pdf|teledysk\.mp4|film\.mp4)))?$/;
export const SCIEZKA_ZGLOSZENIA_KSIEGI = /^\/wizytowka\/teostory\/zgloszenie$/;   // 📚🏛️ federacja: zgłoszenie księgi innej Katedry (podpis z rejestru)
/** 🌌 Gałąź Żywej Księgi z innej Katedry (services/KsiegaWielowymiarowa.js): podpis kluczem z rejestru, ✓ Suwerena w Izbie. */
export const SCIEZKA_GALEZI_KSIEGI = /^\/wizytowka\/teostory\/[a-z0-9][a-z0-9-]{2,63}\/galaz$/;
/** 📻 TeOfon Studio & Jukebox 0.00G (services/JukeboxTiery.js): oferta tierów, zakup przez Stripe, odbiór i dostęp — publicznie, ceny liczy most. */
export const SCIEZKA_JUKEBOX = /^\/wizytowka\/jukebox(\/(kup|dostep|odbior|klucz|lektor|publikuj|konto|boxy))?$/;
/**
 * 📻🎁 Boxy Muzyki: spis utworów, pliki mp3 oraz PACZKA WYDAWNICZA utworu — publiczne, tylko odczyt.
 *   `/wizytowka/jukebox/box/<box>`                    — spis utworów
 *   `/wizytowka/jukebox/box/<box>/<nr>.mp3`           — dźwięk
 *   `/wizytowka/jukebox/box/<box>/wydania`            — co ma Canvas, a co pergamin
 *   `/wizytowka/jukebox/box/<box>/<nr>/canvas.mp4`    — Spotify Canvas
 *   `/wizytowka/jukebox/box/<box>/<nr>/pergamin.svg|png|pdf` — Rolowany Pergamin
 * Te pliki i tak idą na Spotify i do druku, więc nie ma czego chować; sterowanie (zapis, tempo)
 * zostaje przy maszynie Suwerena, pod `/api/jukebox`.
 */
export const SCIEZKA_BOXU = /^\/wizytowka\/jukebox\/box\/[a-z0-9][a-z0-9-]{1,48}(\/(wydania|\d{1,3}\.mp3|\d{1,3}\/(canvas\.mp4|pergamin\.(svg|png|pdf))))?$/;
export const SCIEZKA_WYPOZYCZENIA = /^\/wizytowka\/teostory\/[a-z0-9][a-z0-9-]{2,63}\/(wypozycz|oferta)$/;
/** Okładka wystawionego pakietu, odbiór i pobranie opłaconego (sprawdzane w Stripe). */
export const SCIEZKA_SKLEPU = /^\/wizytowka\/sklep\/(pk-[0-9a-f]{8}\/okladka\.png|odbior|pobierz)$/;
/** 📱📋 Opis na telefon (services/OpisNaTelefon.js): strona z przyciskiem „Kopiuj” pod losowym tokenem, ważna 6 h, tylko odczyt. */
export const SCIEZKA_OPISU = /^\/wizytowka\/opis\/[0-9a-f]{24}$/;
/** 🖨️ Printful pobiera pliki druku bestsellerów (services/PrintfulSync.js): losowy token, 72 h, tylko PNG z sklep-shopify. */
export const SCIEZKA_PRINTFUL = /^\/wizytowka\/printful\/[0-9a-f]{32}\.png$/;
/** 📖 Żywa Księga dla świata (services/ZywaKsiega.js): lista wpisów „dla świata” i ich ilustracje/nagrania — tylko odczyt. */
export const SCIEZKA_KSIEGI = /^\/wizytowka\/ksiega(\/k-\d{8}-[0-9a-f]{6}\/(zdjecie\.jpg|ilustracja\.png|nagranie\.mp4|film-[0-9a-f]{8}\.(mp4|jpg)))?$/;
/** 🌍 Licznik wejść (services/LicznikWejsc.js): strony Suwerena zgłaszają wejście gościa — kraj z Cloudflare, bez IP. */
export const SCIEZKA_WEJSCIA = '/wizytowka/wejscie';
/** 💃🎟️ Kod tańca kupującego (services/KodyTanca.js): strona, stan i film (GET), zużycie kodu (POST, ≤ 5/min z adresu). */
export const SCIEZKA_KODU_TANCA = /^\/wizytowka\/taniec\/t-[0-9a-f]{12}(\/stan|\/film\.(mp4|webm))?$/;
/** 🎁 Odbiór bonusu GRV z metki przez Katedrę kupującego (services/KodyTanca.js, jednorazowy, podpisany). */
export const SCIEZKA_BONUSU_GRV = /^\/wizytowka\/grv-bonus\/b-[0-9a-f]{16}$/;
export const SCIEZKA_RINGU = /^\/wizytowka\/ring(\/r-[a-z0-9]{6,16}(\/wyjdz)?)?$/;
/** ♟️🌐 Arena ACH SQUER B3 (services/ArenaSieciowa.js): lista pokoi (GET), meldunki graczy (POST) — w pamięci mostu, bez modeli. */
export const SCIEZKA_ARENY = /^\/wizytowka\/arena(\/a-[a-z0-9]{6,16}(\/wyjdz)?)?$/;
/** 🏃 Biegi Sprawnościowe modeli (services/BiegSprawnosci.js): ranking i filmy biegów, które Suweren pokazał światu; zrzut danych dopiero po opłaceniu. */
export const SCIEZKA_BIEGOW = /^\/wizytowka\/biegi(\/odbior|\/pobierz|\/bs-\d{8}-\d{6}-[a-f0-9]{6}\/(skrot\.mp4|film\/[a-z0-9-]{1,64}\.mp4))?$/;
export const SCIEZKA_KUPNA_BIEGU = /^\/wizytowka\/biegi\/bs-\d{8}-\d{6}-[a-f0-9]{6}\/kup$/;
export function czyWizytowka(req) {
    // 💬 Skrzynka TOST (services/TostSiec.js): inne Katedry wrzucają tu koperty — szyfrowane, podpisane,
    // nadawca sprawdzany w rejestrze otakos.wtf. Tylko POST tej jednej ścieżki.
    if (req.method === 'POST' && req.path === '/api/tost/skrzynka') return true;
    // 👥 Plac obecności (services/PlacObecnosci.js): gracze udostępnionej gry meldują pozycję — w pamięci mostu, bez modeli.
    if ((req.method === 'POST' || req.method === 'OPTIONS') && SCIEZKA_PLACU.test(String(req.path || ''))) return true;
    if ((req.method === 'POST' || req.method === 'OPTIONS') && req.path === SCIEZKA_WEJSCIA) return true;
    // 💃🥊 Ring taneczny: pojedynki Mini-TeOgochi między Katedrami (otwarcie pokoju i tak tylko maszyna — sprawdza trasa).
    if (['GET', 'HEAD', 'POST', 'OPTIONS'].includes(req.method) && SCIEZKA_RINGU.test(String(req.path || ''))) return true;
    // ♟️🌐 Arena: pokój otwiera tylko maszyna (sprawdza trasa), meldunki graczy z innych Katedr przez tunel.
    if (['GET', 'HEAD', 'POST', 'OPTIONS'].includes(req.method) && SCIEZKA_ARENY.test(String(req.path || ''))) return true;
    // 💳 Zapłata innej Katedry za grę (services/RozliczeniaKatedr.js): zlecenie podpisane jej kluczem, sprawdzane kluczem z rejestru.
    if ((req.method === 'POST' || req.method === 'OPTIONS') && SCIEZKA_PLATNOSCI.test(String(req.path || ''))) return true;
    if ((req.method === 'POST' || req.method === 'OPTIONS') && SCIEZKA_ZAKUPU.test(String(req.path || ''))) return true;
    if (SCIEZKA_KAPITANA.test(String(req.path || '')) && ['POST', 'OPTIONS'].includes(req.method)) return true;
    if (SCIEZKA_SKARBOW.test(String(req.path || '')) && ['POST', 'OPTIONS'].includes(req.method)) return true;
    if (SCIEZKA_STATKOW.test(String(req.path || '')) && (req.method === 'OPTIONS' || (req.path === '/wizytowka/statki' ? req.method === 'GET' : req.method === 'POST'))) return true;
    if (SCIEZKA_POKOJOW.test(String(req.path || '')) && (req.method === 'OPTIONS' || (req.method === 'GET' ? req.path === '/wizytowka/pokoje' : req.method === 'POST' && req.path !== '/wizytowka/pokoje'))) return true;
    if ((req.method === 'POST' || req.method === 'OPTIONS') && SCIEZKA_WYPOZYCZENIA.test(String(req.path || ''))) return true;
    if (['GET', 'HEAD', 'POST', 'OPTIONS'].includes(req.method) && SCIEZKA_JUKEBOX.test(String(req.path || ''))) return true;
    // 📻🎁 Boxy Muzyki — spis i mp3 albumów Suwerena: tylko odczyt, żadnego zapisu przez tę ścieżkę.
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) && SCIEZKA_BOXU.test(String(req.path || ''))) return true;
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) && SCIEZKA_BIEGOW.test(String(req.path || ''))) return true;
    if ((req.method === 'POST' || req.method === 'OPTIONS') && SCIEZKA_KUPNA_BIEGU.test(String(req.path || ''))) return true;
    if (req.method === 'POST' && SCIEZKA_ZGLOSZENIA_KSIEGI.test(String(req.path || ''))) return true;
    if ((req.method === 'POST' || req.method === 'OPTIONS') && SCIEZKA_GALEZI_KSIEGI.test(String(req.path || ''))) return true;
    if ((req.method === 'GET' || req.method === 'HEAD') && SCIEZKA_KODU_TANCA.test(String(req.path || ''))) return true;
    if (req.method === 'POST' && /^\/wizytowka\/taniec\/t-[0-9a-f]{12}$/.test(String(req.path || ''))) return true;
    if (req.method === 'POST' && SCIEZKA_BONUSU_GRV.test(String(req.path || ''))) return true;
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    const p = String(req.path || '');
    if (SCIEZKA_SKLEPU.test(p)) return true;
    if (SCIEZKA_TEOSTORY.test(p)) return true;
    if (SCIEZKA_OPISU.test(p)) return true;
    if (SCIEZKA_PRINTFUL.test(p)) return true;
    if (p === '/wizytowka/marka-logo') return true;   // 🏷️ logo marki z wizytówki (jeden plik z marki Fashion)
    if (SCIEZKA_KSIEGI.test(p)) return true;
    if (p.startsWith(PREFIKS_GIER) && !p.includes('..') && !p.includes('\\')) return true;
    return SCIEZKI_WIZYTOWKI.dokladne.has(p) || SCIEZKI_WIZYTOWKI.prefiksy.some((x) => p.startsWith(x) && !p.slice(x.length).includes('/'));
}

/**
 * 📺 Powrót z ekranu zgody Google (services/YouTubeKonto.js): przeglądarka Suwerena przechodzi
 * z accounts.google.com na http://127.0.0.1:3001/api/impresario/youtube/zwrot — z Refererem Google,
 * więc zrodloZadania mówi „obce”. Wpuszczamy TYLKO: GET tej jednej ścieżki, z gniazda pętli zwrotnej,
 * bez nagłówków tunelu, z Host = ta maszyna (żadnego DNS rebinding). Podrzucony kod odpada na `state`.
 */
export const SCIEZKA_ZWROTU_YOUTUBE = '/api/impresario/youtube/zwrot';
/** 📱 Te same zasady dla powrotów z TikTok (Login Kit) i Facebooka (Instagram) — services/KontaSieci.js. */
export const SCIEZKI_ZWROTU_OAUTH = new Set([SCIEZKA_ZWROTU_YOUTUBE, '/api/impresario/tiktok/zwrot', '/api/impresario/instagram/zwrot', '/api/suno/zwrot']);
export function czyZwrotYouTube(req) {
    if (req.method !== 'GET' || !SCIEZKI_ZWROTU_OAUTH.has(req.path)) return false;
    if (req.get?.('cf-connecting-ip') || req.get?.('x-forwarded-for') || req.get?.('cf-ray')) return false;
    if (!IP_PETLI.has(String(req.ip || req.socket?.remoteAddress || ''))) return false;
    return HOST_MASZYNY.test(String(req.get?.('host') || ''));
}

/**
 * 🖨️ Drukarnia gałęzi (services/KsiegaWielowymiarowa.js): portal teostory.studio otwiera ją w nowej karcie na maszynie
 * czytelnika. Takie przejście nie niesie Origin ani Referera, tylko „cross-site” — bez wyjątku kończyło się 401.
 * Wpuszczamy WYŁĄCZNIE otwarcie tej strony jako karty (GET, document, nie ramka): sama nic nie robi, druk i wysyłkę
 * uruchamia dopiero kliknięcie, już z origin tej maszyny.
 */
export const SCIEZKA_DRUKARNI = '/api/galezie-ksiag/drukarnia';
export function czyOtwarcieDrukarni(req) {
    if (req.method !== 'GET' || req.path !== SCIEZKA_DRUKARNI) return false;
    if (req.get?.('cf-connecting-ip') || req.get?.('x-forwarded-for') || req.get?.('cf-ray')) return false;
    if (!IP_PETLI.has(String(req.ip || req.socket?.remoteAddress || ''))) return false;
    return HOST_MASZYNY.test(String(req.get?.('host') || '')) && req.get?.('sec-fetch-mode') === 'navigate' && req.get?.('sec-fetch-dest') === 'document';
}

export const SCIEZKI_DLA_SPAROWANYCH = new Set(['/api/stado/projekt/nowy', '/api/system/free',
    '/api/jason/wykonaj-kampanie', '/api/jason/kampanie', '/api/jason/stacje', '/api/jason/glosy',   // ➕ nowa stacja i lista person ze strony Stołu w StoL
    '/api/jason/boxy',   // 📻 Box = album: spis Boxów ze Stołu Narad w StoL (samo wciągnięcie — niżej, bo jest w ścieżce id Boxu)
      // 🎛️ Jason ze Stołu Narad w StoL — trasy same żądają tokenu parowania (dostepStada)
    '/api/mistrz/wiesci',   // 📯 powiadomienia StoL (Suweren 2026-10-30): telefon tylko CZYTA kanał Mistrza — trasa żąda tokenu parowania
]);
/**
 * 📖 Żywa Księga z telefonu (Suweren 2026-10-29: „rób Księgę w StoL… dogrywanie z telefonu”): wpisy, zdjęcie,
 * nagranie, rysunek, ↻ stado i pliki wpisu — trasy same żądają tokenu parowania (dostepStada), usunięcie wpisu
 * zostaje przy maszynie.
 */
export const WZOR_KSIEGI_DLA_SPAROWANYCH = /^\/api\/zywa-ksiega(\/k-\d{8}-[0-9a-f]{6}(\/(zdjecie|nagranie|rysunek|stado|plik\/(zdjecie\.jpg|ilustracja\.png|nagranie\.mp4|film-[0-9a-f]{8}\.(mp4|jpg))))?)?$/;
/** 🎛️ Podgląd jednej kampanii Jasona z telefonu (stan po zleceniu ze Stołu Narad) — tylko odczyt. */
// odczyt kampanii + 🎬 storyboard teledysku (liczy go kod, bez kosztu); klatki FLUX i pobrania zostają przy maszynie
export const WZOR_JASONA_DLA_SPAROWANYCH = /^\/api\/jason\/kampanie\/j-[0-9a-f]{8}(\/(teo-story|storyboard))?$/;
/**
 * 📻 Box jako album Jasona ze sparowanego telefonu (Suweren 2026-11-20). Wciągnięcie pracuje tylko na plikach
 * z dysku Katedry — ffmpeg przepisuje master.wav i mp3 — więc NIE wydaje ani kredytu Suno, ani kroku FLUX.
 * Dlatego wolno je zlecić z StoL i Delegatem; wszystko, co kosztuje (klatki, pobrania, publikacje), zostaje przy maszynie.
 */
export const WZOR_IMPORTU_BOXU_DLA_SPAROWANYCH = /^\/api\/jason\/boxy\/[a-z0-9][a-z0-9-]{1,48}\/import$/;
/**
 * 🎛️ Pilot Wideopodcastu 1/1 ze sparowanego telefonu (StoL). Trzy ścieżki, każda żąda
 * tokenu parowania (`dostepStada`):
 *   ▸ POST /api/studio/pilot  — polecenie (START/STOP, scena, źródło, ORB). Most niczego
 *     nie nadaje sam: przekazuje je przeglądarce Katedry, która trzyma miks (PilotStudiaService).
 *   ▸ GET  /api/studio/stan    — prawda o tym, co leci (meldunek z tej przeglądarki).
 *   ▸ GET  /api/studio/kanaly  — spis kanałów nadawania, klucze WYŁĄCZNIE jako maski.
 *
 * ⚠️ ZAPIS kanału (POST/DELETE /api/studio/kanaly…) świadomie TU NIE WCHODZI: wklejenie
 *    klucza transmisji zostaje przy maszynie Suwerena, bo to sekret, a nie sterowanie.
 */
export const WZOR_PILOTA_DLA_SPAROWANYCH = /^\/api\/studio\/(pilot|stan|kanaly)$/;
/** Pilot patrzy też na METODĘ: `/api/studio/kanaly` wolno czytać, ale nie zapisywać (tam leży klucz transmisji). */
const METODA_PILOTA = { pilot: 'POST', stan: 'GET', kanaly: 'GET' };
const pilotDlaSparowanych = (sciezka, metoda) => {
    const m = WZOR_PILOTA_DLA_SPAROWANYCH.exec(sciezka);
    return !!m && (metoda === undefined || METODA_PILOTA[m[1]] === metoda || (metoda === 'HEAD' && METODA_PILOTA[m[1]] === 'GET'));
};
export const czyDlaSparowanych = (sciezka, metoda) => SCIEZKI_DLA_SPAROWANYCH.has(sciezka) || WZOR_KSIEGI_DLA_SPAROWANYCH.test(sciezka) || WZOR_JASONA_DLA_SPAROWANYCH.test(sciezka) || WZOR_IMPORTU_BOXU_DLA_SPAROWANYCH.test(sciezka) || pilotDlaSparowanych(sciezka, metoda);

/**
 * Publiczne strony Suwerena, które w JEGO przeglądarce czytają żywe dane z mostu
 * (teo.center: stan Katedry i playlista radia; otakos.wtf: mapa AGI na żywo).
 * Dostają ZASIĘG ZDALNY bez klucza: czytać tak, uruchamiać i zapisywać nie.
 * Dopisanie kolejnej: zmienna środowiskowa OTAKOS_ZAUFANE_ORIGINY="https://a.pl,https://b.pl".
 */
export const ZAUFANE_PUBLICZNE = ['https://otakos.wtf', 'https://www.otakos.wtf', 'https://teo.center', 'https://www.teo.center'];

/**
 * Strona publiczna nie niesie klucza, więc dostaje BIAŁĄ listę, nie czarną: odczyt (GET/HEAD)
 * i te akcje Śluzy, których te strony naprawdę używają. Czarna lista zasięgu zdalnego jest dobra
 * dla tunelu z kluczem — tu byłaby o jedno przeoczenie od dziury (patrz /api/system/free).
 */
export const AKCJE_STRON_PUBLICZNYCH = new Set(['GET_LOCAL_PLAYLIST']);

const HOST_MASZYNY = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const IP_PETLI = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1', 'localhost']);

/** Origin z nagłówka Origin, a gdy go brak (np. <audio src>, <img>) — z Referera. */
function originZadania(req) {
    const o = req.get?.('origin');
    if (o) return o;
    const ref = req.get?.('referer');
    if (!ref) return null;
    try { return new URL(ref).origin; } catch { return null; }
}

/**
 * Skąd przyszło żądanie:
 *  · 'maszyna'   — Hub i substrony z localhost/127.0.0.1 albo narzędzia bez przeglądarki
 *                  (curl, serwisy Node, agenci). Pełny dostęp, bez klucza — jak dotąd.
 *  · 'publiczne' — zaufana publiczna strona Suwerena w jego przeglądarce: bez klucza,
 *                  ale tylko zasięg zdalny (bez komend i zapisu).
 *  · 'obce'      — przeglądarka na TEJ maszynie, ale żądanie wysłała obca strona.
 *  · 'zdalne'    — spoza maszyny (tunel, sieć lokalna).
 *
 * ⚠️ DZIURA ZAŁATANA 2026-09-24: dotąd „lokalne" znaczyło „gniazdo 127.0.0.1", a CORS odbijał
 * każdy origin. Dowolna strona otwarta w przeglądarce Suwerena mogła więc wołać most jak
 * właściciel — łącznie z EXEC_SYSTEM_CMD — a formularz HTML wysyła POST nawet bez preflightu,
 * więc samo CORS niczego tu nie broni. Teraz o „maszynie" decyduje też, KTO wysłał żądanie.
 * Przy okazji: nagłówek Host musi wskazywać maszynę — inaczej to DNS rebinding
 * (obca domena przestawiona na 127.0.0.1 udaje ten sam origin).
 */
export function zrodloZadania(req, { zaufane = ZAUFANE_PUBLICZNE } = {}) {
    // cloudflared działa NA TEJ MASZYNIE i łączy się z mostem z 127.0.0.1 — ale dokłada
    // nagłówki Cloudflare. Kto je ma, jest zdalny, choćby gniazdo mówiło 127.0.0.1
    // (zmierzone 2026-09-17: /api/tunel/stan z internetu → 200 zamiast 403).
    if (req.get?.('cf-connecting-ip') || req.get?.('x-forwarded-for') || req.get?.('cf-ray')) return 'zdalne';
    const ip = String(req.ip || req.socket?.remoteAddress || '');
    if (!IP_PETLI.has(ip)) return 'zdalne';
    const host = req.get?.('host');
    if (host && !HOST_MASZYNY.test(host)) return 'obce';
    const origin = originZadania(req);
    if (!origin) {
        // Brak Origin i Referera: curl, Node, agenci — chyba że przeglądarka sama mówi „cross-site".
        return req.get?.('sec-fetch-site') === 'cross-site' ? 'obce' : 'maszyna';
    }
    let url;
    try { url = new URL(origin); } catch { return 'obce'; }   // „null" (file://, sandbox) też tu ląduje
    if (/^https?:$/.test(url.protocol) && HOST_MASZYNY.test(url.host)) return 'maszyna';
    if (zaufane.includes(url.origin)) return 'publiczne';
    return 'obce';
}

/**
 * Gniazda WebSocket omijają Expressa, więc i Straż — każde, które coś uruchamia albo zapisuje, pyta o źródło tutaj.
 * `req` z nasłuchu 'upgrade' to surowe żądanie Node (nagłówki małymi literami, bez `get`).
 */
export function gniazdoZMaszyny(req) {
    return zrodloZadania({ get: (n) => req.headers?.[String(n).toLowerCase()], ip: req.socket?.remoteAddress }) === 'maszyna';
}

/** Czy żądanie ma pełne prawa maszyny Suwerena (zgodność wstecz — tak jak dawniej `req.lokalny`). */
export function czyLokalny(req, o) {
    return zrodloZadania(req, o) === 'maszyna';
}

/** Wczytaj klucz z dysku albo utwórz nowy przy pierwszym starcie. */
export function wczytajLubUtworzKlucz(katalog) {
    const sciezka = path.join(katalog, PLIK_KLUCZA);
    try {
        const k = fsSync.readFileSync(sciezka, 'utf8').trim();
        if (k.length >= 32) return k;
    } catch { /* brak pliku — tworzymy niżej */ }

    const nowy = crypto.randomBytes(24).toString('hex');   // 48 znaków
    fsSync.mkdirSync(katalog, { recursive: true });
    fsSync.writeFileSync(sciezka, nowy, 'utf8');
    console.log(`[Straż] 🔑 Utworzono nowy klucz sesji (${PLIK_KLUCZA}). Poza repozytorium.`);
    return nowy;
}

/** Wymiana klucza — unieważnia wszystkie stare linki i kody QR. */
export async function przekujKlucz(katalog) {
    const nowy = crypto.randomBytes(24).toString('hex');
    await fs.mkdir(katalog, { recursive: true });
    await fs.writeFile(path.join(katalog, PLIK_KLUCZA), nowy, 'utf8');
    console.log('[Straż] 🔄 Klucz przekuty — poprzednie kody QR i linki są martwe.');
    return nowy;
}

/**
 * Czy ścieżka należy tylko do maszyny. Express dopasowuje trasy BEZ względu na wielkość liter, więc Straż też musi —
 * inaczej „/Api/aktualizacja/zastosuj” omijało listę (znalezione w przeglądzie dryfu 2026-12-27, załatane tego samego dnia).
 */
export function czyTylkoLokalna(sciezka) {
    let s = String(sciezka || '');
    try { s = decodeURIComponent(s); } catch { /* zepsute kodowanie — sprawdzamy surową */ }
    s = s.toLowerCase();
    return SCIEZKI_TYLKO_LOKALNE.some((p) => s.startsWith(p));
}

/** Porównanie odporne na atak czasowy. */
function rowneStale(a, b) {
    const x = Buffer.from(String(a || ''), 'utf8');
    const y = Buffer.from(String(b || ''), 'utf8');
    if (x.length !== y.length) return false;
    return crypto.timingSafeEqual(x, y);
}

/**
 * Middleware Straży. Wpiąć PO parserach ciała, PRZED trasami.
 * @param {{ klucz:() => string, pelnyTunel?:boolean }} opcje
 */
export function strazMostu({ klucz, pelnyTunel = false, zaufane = null }) {
    const lista = zaufane ?? [...ZAUFANE_PUBLICZNE, ...String(process.env.OTAKOS_ZAUFANE_ORIGINY || '').split(',').map((x) => x.trim()).filter(Boolean)];
    return (req, res, next) => {
        req.zrodlo = zrodloZadania(req, { zaufane: lista });
        req.lokalny = req.zrodlo === 'maszyna';
        if (req.lokalny) return next();          // własna maszyna — bez zmian
        if (czyWizytowka(req)) return next();     // 🪪 publiczna wizytówka — tylko odczyt, każdy
        if (czyZwrotYouTube(req)) return next();  // 📺 powrót z ekranu zgody Google — patrz niżej
        if (czyOtwarcieDrukarni(req)) return next();   // 🖨️ sama strona Drukarni, otwarta jako karta

        // ── Żądanie spoza maszyny (albo od obcej strony): najpierw klucz ──
        // Zaufana publiczna strona Suwerena klucza nie niesie — przechodzi dalej, ale tylko
        // w zasięgu zdalnym (niżej): czytać może, uruchamiać i zapisywać nie.
        const podany = req.get(NAGLOWEK_KLUCZA) || req.query?.[PARAM_KLUCZA];
        if (req.zrodlo !== 'publiczne' && !rowneStale(podany, klucz())) {
            console.warn(`[Straż] ⛔ Odrzucone ${req.zrodlo === 'obce' ? 'żądanie obcej strony' : 'zdalne żądanie'} bez klucza: ${req.method} ${req.path}${req.get('origin') ? ` (origin ${req.get('origin')})` : ''}`);
            return res.status(401).json({
                success: false,
                blad: 'BRAK_KLUCZA',
                message: 'Żądanie spoza maszyny Suwerena wymaga klucza sesji. ' +
                         'Otwórz Katedrę linkiem dispatchowym z Kwantowego Tunelu.',
            });
        }

        // ── Zaufana strona publiczna: tylko biała lista ──
        if (req.zrodlo === 'publiczne') {
            const odczyt = req.method === 'GET' || req.method === 'HEAD';
            const akcja = String(req.body?.action || '').toUpperCase();
            const sluzaDoOdczytu = req.method === 'POST' && req.path === '/api/bridge/execute' && AKCJE_STRON_PUBLICZNYCH.has(akcja);
            if (!odczyt && !sluzaDoOdczytu) {
                console.warn(`[Straż] ⛔ Strona publiczna ${req.get('origin') || ''} chciała ${req.method} ${req.path}${akcja ? ` (${akcja})` : ''} — tylko odczyt.`);
                return res.status(403).json({
                    success: false, blad: 'TYLKO_ODCZYT',
                    message: 'Strona publiczna może z mostu tylko czytać. Zmiany robi się z Katedry na maszynie Suwerena.',
                });
            }
        }

        // ── Klucz poprawny (albo zaufana strona), ale zasięg zdalny jest węższy niż lokalny ──
        // Pełny tunel (OTAKOS_TUNEL_PELNY=1) dotyczy tylko tunelu z kluczem — nie stron publicznych.
        if (!pelnyTunel || req.zrodlo === 'publiczne') {
            const sciezkaZakazana = czyTylkoLokalna(req.path)
                && !(req.zrodlo !== 'publiczne' && czyDlaSparowanych(req.path, req.method));
            if (sciezkaZakazana) {
                console.warn(`[Straż] ⛔ Ścieżka tylko lokalna, żądanie zdalne odrzucone: ${req.path}`);
                return res.status(403).json({
                    success: false, blad: 'TYLKO_LOKALNIE',
                    message: `Ścieżka "${req.path}" działa wyłącznie z maszyny Suwerena.`,
                });
            }
            const akcja = String(req.body?.action || req.body?.command || '').toUpperCase();
            if (akcja && AKCJE_TYLKO_LOKALNE.has(akcja)) {
                console.warn(`[Straż] ⛔ Akcja tylko lokalna, żądanie zdalne odrzucone: ${akcja}`);
                return res.status(403).json({
                    success: false, blad: 'TYLKO_LOKALNIE',
                    message: `Akcja "${akcja}" zapisuje lub uruchamia rzeczy na maszynie — ` +
                             'z tunelu jest niedostępna, nawet z poprawnym kluczem.',
                });
            }
        }
        return next();
    };
}

export default { strazMostu, czyLokalny, czyWizytowka, czyZwrotYouTube, SCIEZKI_WIZYTOWKI, zrodloZadania, ZAUFANE_PUBLICZNE, AKCJE_STRON_PUBLICZNYCH, wczytajLubUtworzKlucz, przekujKlucz, NAGLOWEK_KLUCZA, PARAM_KLUCZA };
