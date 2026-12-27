#!/usr/bin/env node
/**
 * 🎬 DOKLEJENIE WSTĘPU NA POCZĄTEK OPODYSKU — droga powtarzalna, do użycia pięć razy w pięć różnych dni.
 *
 * Suweren 2026-12-07: wstępy przychodzą po JEDNYM NA DOBĘ (limit generatora), więc album nie czeka.
 * Opodysk powstaje bez wstępu i gra; wstęp dochodzi później, doklejany NA POCZĄTEK, i to ta wersja
 * idzie w wydaniu na teostory.studio. Stacje 01 i 02 mają wstęp wbudowany w teledysk — ICH NIE RUSZAJ.
 *
 * UŻYCIE:
 *   node scripts/doklej-wstep-opodysku.mjs --wstep "_OtakOs_Move/3. ... start video.mp4" --stacja 3
 *   node scripts/doklej-wstep-opodysku.mjs --wstep <plik> --stacja 5 --album "0.00G Christmas"
 *   dodaj --ksiega, żeby odświeżyć też kopię w Wypożyczalni (domyślnie tylko mówi, co trzeba).
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * ⚠️  TRZY PROGI MONTAŻU — KAŻDY KOSZTOWAŁ PRZEBUDOWĘ, KAŻDY WCZEŚNIEJ PRZEPUSZCZAŁ KOMPLET
 *     ZIELONYCH POMIARÓW. Czytaj je razem, bo dopiero razem mają sens.
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 *   1. **DŁUGOŚĆ NIE DOWODZI SYNCHRONU.** Zgodna liczba klatek i `start_time` 0 na obu strumieniach
 *      mówią tylko, że odcinki są właściwej DŁUGOŚCI — nie, że są we właściwym MIEJSCU.
 *   2. **DOWODZI GO KORELACJA ZE ŹRÓDŁEM.** Jedyny pomiar, który łapie przesunięcie. Jest tu
 *      WARUNKIEM WYJŚCIA, nie linijką w raporcie.
 *   3. **DŹWIĘK ODCINKA MUSI KOŃCZYĆ SIĘ TAM, GDZIE JEGO OBRAZ.** Najmniej oczywisty z trójki.
 *      Dźwięk Opodysku po zdekodowaniu wybiega ZA jego ostatnią klatkę (zmierzony skutek: klocek
 *      spóźniony o 13,75 ms). Przez dwa dni nikomu to nie przeszkadzało, bo nic po Opodysku nie szło;
 *      doklejenie na KOŃCU zamieniło ogon w przesunięcie. Przycinamy więc dźwięk ciała do obrazu.
 *      ⚠️ ZASIĘG, ZMIERZONY 2026-12-09, NIE DOMYŚLANY: `services/Spawacz.js` (sklejanie klocków
 *      z materiałem) też NIE przycina dźwięku odcinka do jego obrazu — jest na tę wadę ODSŁONIĘTY.
 *      Ale próba na end.mp4 przez jego filtr NIE rozjechała (cisza drugiego klocka wypadła równo
 *      na 8,000 s), bo ten klocek dekoduje się dokładnie do swojego obrazu. Czyli: brak
 *      zabezpieczenia — potwierdzony; wada — zależna od źródła. Sprawdzaj pomiarem, nie wnioskiem.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────
 * SZCZEGÓŁY PROGU 1 i 2 (zmierzone 2026-12-09 na teledysku Stacji 02):
 *
 * **LICZBA KLATEK I `start_time` NIE DOWODZĄ SYNCHRONU. DOWODZI GO KORELACJA Z ORYGINAŁEM.**
 *
 * Przy teledysku Stacji 02 pierwsza wersja przeszła KOMPLET dowodów, których ten skrypt używał
 * od dwóch dni: 6516 klatek co do jednej, `start_time` 0 na obu strumieniach, poziomy zgodne ze
 * źródłami, zero dziur ciszy. I była do wyrzucenia — dźwięk siedział **104,63 ms** obok obrazu
 * na całej długości utworu. Zestaw dowodów miał dziurę dokładnie tam, gdzie najłatwiej o nią nie
 * zapytać: sprawdzał, czy wszystko jest właściwej DŁUGOŚCI, a nie czy jest we właściwym MIEJSCU.
 *
 * SKĄD SIĘ BIERZE ROZJAZD: każdy odcinek AAC niesie własne dopełnienie rozruchowe kodera
 * (encoder delay). Demuxer `concat` sklejający dwa gotowe pliki DOKŁADA te dopełnienia do siebie,
 * a `-use_editlist 0` każe odtwarzaczowi zagrać je razem z muzyką, zamiast pominąć.
 * **Jedna ramka AAC to 1024 próbki = 21,33 ms przy 48 kHz (23,22 ms przy 44,1 kHz)**, więc rozjazd
 * jest ZAWSZE wielokrotnością tej liczby. 104,63 ms to były takie ramki, 21,38 ms — jedna.
 *
 * DLATEGO DŹWIĘK SKŁADAMY W JEDNYM PRZEBIEGU FILTRA, A NIE DEMUXEREM:
 *   A. obraz: demuxer `concat` z `-c:v copy -an` — ciało Opodysku bajt w bajt, zero strat;
 *   B. dźwięk: JEDEN filtr `concat` na dwóch wejściach (wstęp + Opodysk) → jedna ciągła ścieżka,
 *      jedno dopełnienie, bez styków;
 *   C. złożenie `-c copy` **BEZ `-use_editlist 0`** — przy muxowaniu gotowego obrazu z gotowym
 *      dźwiękiem lista montażowa jest LEKARSTWEM (każe pominąć dopełnienie), a nie chorobą.
 *      `-use_editlist 0` zostaje tylko tam, gdzie sklejamy strumienie demuxerem.
 *
 * CENA: dźwięk ciała Opodysku przechodzi jedno dodatkowe kodowanie AAC 192 kb/s. Obraz — żadnego.
 * Inaczej się nie da: 30-sekundowy wstęp to 1406,25 ramki AAC przy 44,1 kHz, więc ciało NIGDY nie
 * wypadnie na granicy ramki. Wybór stoi między jednym pokoleniem dźwięku a rozjazdem o 20–100 ms.
 *
 * KORELACJA JEST WARUNKIEM WYJŚCIA, NIE CIEKAWOSTKĄ W RAPORCIE. Niezerowy synchron → plik wynikowy
 * zostaje SKASOWANY, podmiana w Wypożyczalni NIE następuje, `exitCode 1`.
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * CO ROBI I CZEGO NIE ROBI:
 *   • ORYGINALNY OPODYSK ZOSTAJE NIETKNIĘTY. Powstaje NOWY plik `opodysk_youtube_16x9_ze_wstepem.mp4`
 *     obok niego. Skrypt ODMAWIA, gdy plik docelowy już istnieje (chyba że `--nadpisz`).
 *   • KSZTAŁT = KSZTAŁT OPODYSKU (30 kl/s, 44,1 kHz), nie teledysku (24 kl/s, 48 kHz). Dlaczego:
 *     produktem jest opodysk ze wstępem, a nie teledysk; ciało utworu (3–4 min) zostaje w swoim
 *     natywnym 30 kl/s i swoim 44,1 kHz, a przerabiany jest TYLKO 30-sekundowy wstęp. Odwrotnie
 *     trzeba by zdusić 7005 klatek do 5604 i przepróbkować 233 s dźwięku — kasowalibyśmy materiał,
 *     który nigdy nie istniał w 24 kl/s.
 *   • Arytmetyka klatek sprawdzana CO DO JEDNEJ; `start_time` obu strumieni musi być 0.
 *   • Poziomy dźwięku obu odcinków porównywane ze źródłami (volumedetect), cisza — silencedetect.
 *   • SYNCHRON sprawdzany korelacją wzajemną z oba źródłami i to on decyduje o wyjściu.
 *
 * ⚠️ TRZY MIEJSCA, W KTÓRYCH TEN FILM LEŻY (zmierzone 2026-12-07, nie z pamięci):
 *   A. paczka wydawnicza: `_OtakOs_Muzyka/Spotify_Releases/<Album>/<NN>_<tytuł>/opodysk_youtube_16x9.mp4`
 *      — JEDYNE miejsce, w którym opodysk leży pod własną nazwą.
 *   B. montaże projektu: `_OtakOs_Wymiar/produkcje/<projekt>/montaz/<Tytuł> - teledysk.mp4`
 *      — TYLKO dla stacji, które mają teledysk (01, 02). Opodysk tam NIE TRAFIA.
 *   C. Wypożyczalnia: `_OtakOs_Wymiar/teostory/ksiegi/zk-opodysk-<nr>-<slug>/media/teledysk.mp4`
 *      — ⚠️ PUŁAPKA: plik NAZYWA SIĘ teledysk.mp4, ale `mediaOpodysku` (JasonOrchestrator.js:1935) robi
 *      `k.teledysk?.plik ?? sciezkaOpodysku(k)` — więc dla stacji BEZ teledysku trzyma tam OPODYSK.
 *      Zmierzone: Solar Pulse 01 i Zero Gravity 01–03 mają w `media/teledysk.mp4` dokładnie bajty
 *      swoich opodysków; The Simple Light i Silent Cathedral mają tam prawdziwe teledyski.
 *      Dlatego skrypt odświeża tę kopię TYLKO wtedy, gdy ona faktycznie JEST opodyskiem — inaczej
 *      nadpisałby prawdziwy teledysk opodyskiem.
 *   ⚠️ `WypozyczalniaKsiag.wstawMedia` kopiuje tylko, gdy ROZMIAR się różni (`jest.size !== st.size`),
 *      treści nie porównuje. Ponowne `POST /api/jason/kampanie/:id/ksiega` odświeża kopię tą samą regułą.
 *
 * Podmiana, która poprawi jeden plik z trzech, wygląda na zrobioną, a w portalu dalej gra stara wersja.
 *
 * 🧱 KLOCEK KOŃCOWY — REGUŁA ALBUMU, NIE DECYZJA NA PRZEBIEG.
 *   Suweren 2026-12-09, na pytanie o stacje 04–07: „Tak, wszędzie klocek". Czyli KAŻDY film ze
 *   wstępem w albumie „0.00G Christmas” kończy się klockiem „TeO Music”. Dlatego dla tego albumu
 *   klocek jest DOMYŚLNY — żeby za pięć dni nikt (ja też nie) nie złożył filmu bez niego przez
 *   przeoczenie flagi. Świadome odstępstwo: `--bez-klocka`. Inny klocek: `--klocek <plik>`.
 *
 * 🧱 SZCZEGÓŁY KLOCKA (`--klocek <plik>`, Suweren 2026-12-09: „Tak, dodaj klocek”):
 *   Opodysk SAM Z SIEBIE klocka nie ma — jego długość to dokładnie długość mastera. Ośmiosekundowy
 *   klocek „TeO Music” mają teledyski z Tablicy. `--klocek` dokleja go na koniec, żeby film ze wstępem
 *   kończył się tak samo jak teledysk Stacji 01.
 *   ⚠ KLOCEK MA INNY KSZTAŁT NIŻ CIAŁO: `end.mp4` to 1280×720 / 24 kl/s / 48 kHz, a Opodysk
 *     1920×1080 / 30 kl/s / 44,1 kHz. Przerabiany jest KLOCEK (8 s), nie ciało (ponad dwie minuty) —
 *     ta sama zasada co przy wstępie: nie kasujemy materiału, który nigdy nie istniał w innym tempie.
 *   ⚠ KLOCEK MA 0,637 s WŁASNEJ CISZY NA POCZĄTKU (zmierzone). To jego właściwość, nie dziura do
 *     załatania. Skrypt ją RAPORTUJE i porównuje ze źródłem, zamiast ją usuwać.
 *   ⚠ Trzeci odcinek = trzecie dopełnienie AAC, więc korelacja mierzy też klocek, nie tylko wstęp.
 *     I dobrze, bo przy PIERWSZYM prawdziwym złożeniu z klockiem (Stacja 03) właśnie ona złapała wadę:
 *     zdekodowany dźwięk ciała wybiega za jego ostatnią klatkę (3888 kl = 129,600 s obrazu, a sam
 *     strumień AAC to 5583 ramki po 1024 próbki = 129,631 s), więc klocek lądował 13,75 ms za późno.
 *     obrazu (`sekCiala`). Bez klocka ten ogon nikomu nie przeszkadzał i nikt by go nie zobaczył.
 *
 * HAKI TESTOWE (tylko do dowodzenia, że gałąź odrzucenia naprawdę odrzuca):
 *   --test-rozjazd <ms>   wstrzykuje ZAMIERZONY rozjazd dźwięku; korelacja MUSI go złapać.
 *   TEO_KSIEGI_TEST=<kat> podstawia katalog ksiąg, żeby test nie dotykał żywej Wypożyczalni.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KORZEN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = path.join(KORZEN, 'node_modules', 'ffmpeg-static', 'ffmpeg.exe');
const FFPROBE = path.join(KORZEN, 'node_modules', 'ffprobe-static', 'bin', 'win32', 'x64', 'ffprobe.exe');
const WYDANIA = path.join(KORZEN, '_OtakOs_Muzyka', 'Spotify_Releases');
const KSIEGI = process.env.TEO_KSIEGI_TEST || path.join(KORZEN, '_OtakOs_Wymiar', 'teostory', 'ksiegi');
const OPODYSK = 'opodysk_youtube_16x9.mp4';
const ZE_WSTEPEM = 'opodysk_youtube_16x9_ze_wstepem.mp4';
/** Klocek firmowy na koniec — ten sam plik leży w „Klocki do Kronik" i „Klocki do YT” (sha256 fd20bbe9…,
 *  zmierzone 2026-12-09: 1280×720, 24 kl/s, 192 kl = 8,000 s, aac 48 kHz, 0,637 s ciszy na początku). */
const KLOCEK_DOMYSLNY = '_OtakOs_Klocki/Klocki do YT/End/end.mp4';
/** Album, w którym klocek jest regułą, a nie wyborem (Suweren 2026-12-09: „Tak, wszędzie klocek"). */
const ALBUM_Z_KLOCKIEM = '0.00G Christmas';
/** Próg synchronu. Rozdzielczość pomiaru to 0,125 ms (8 kHz), a najmniejszy realny rozjazd —
 *  jedna ramka AAC — to 21,33 ms. Dwa milisekundy leżą bezpiecznie między jednym a drugim. */
const PROG_SYNCHRONU_MS = 2;

const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d; };
const flaga = (n) => process.argv.includes(`--${n}`);
const jestPlik = (p) => fs.stat(p).then((s) => s.isFile(), () => false);

/**
 * SHA-256 pliku, czytany strumieniem (opodyski ważą 80–130 MB — nie wciągamy ich do pamięci).
 * ⚠️ DOWODEM PODMIANY JEST SKRÓT, NIE ROZMIAR (2026-12-07). Dwa różne montaże potrafią mieć
 * identyczną długość w bajtach, a `WypozyczalniaKsiag.wstawMedia` porównuje WŁAŚNIE rozmiar
 * (`jest.size !== st.size`) i przy zgodnym rozmiarze NIE KOPIUJE. Gdybyśmy po podmianie wierzyli
 * rozmiarowi, raport mówiłby „zrobione", a w portalu grałaby stara wersja.
 */
async function skrot(plik) {
    const h = createHash('sha256');
    const uchwyt = await fs.open(plik, 'r');
    try {
        const bufor = Buffer.allocUnsafe(1 << 20);
        for (;;) {
            const { bytesRead } = await uchwyt.read(bufor, 0, bufor.length, null);
            if (!bytesRead) break;
            h.update(bufor.subarray(0, bytesRead));
        }
    } finally { await uchwyt.close(); }
    return h.digest('hex');
}
const krotki = (x) => `${x.slice(0, 20)}…`;

function uruchom(exe, args) {
    return new Promise((ok, zle) => {
        const p = spawn(exe, args, { windowsHide: true });
        let we = '', bl = '';
        p.stdout.on('data', (d) => { we += d; });
        p.stderr.on('data', (d) => { bl += d; });
        p.on('error', zle);
        p.on('close', (k) => (k === 0 ? ok({ we, bl }) : zle(new Error(`${path.basename(exe)} wyszedł z kodem ${k}\n${bl.slice(-1800)}`))));
    });
}

/** Zmierzone parametry pliku — nic nie zakładamy, wszystko z ffprobe. */
async function zmierz(plik) {
    const { we } = await uruchom(FFPROBE, ['-v', 'error', '-show_entries',
        'stream=index,codec_type,codec_name,width,height,r_frame_rate,nb_frames,sample_rate,channels,start_time',
        '-show_entries', 'format=duration,size', '-of', 'json', plik]);
    const d = JSON.parse(we);
    const v = (d.streams ?? []).find((s) => s.codec_type === 'video');
    const a = (d.streams ?? []).find((s) => s.codec_type === 'audio');
    if (!v) throw new Error(`„${path.basename(plik)}” nie ma strumienia obrazu.`);
    const [licz, mian] = String(v.r_frame_rate ?? '0/1').split('/').map(Number);
    return {
        plik, szer: +v.width, wys: +v.height, kls: mian ? licz / mian : 0, klatki: Number(v.nb_frames) || 0,
        startV: Number(v.start_time ?? 0), kodekV: v.codec_name,
        hz: a ? +a.sample_rate : 0, kanaly: a ? +a.channels : 0, startA: a ? Number(a.start_time ?? 0) : null, kodekA: a?.codec_name ?? null,
        sekundy: Number(d.format?.duration ?? 0), bajtow: Number(d.format?.size ?? 0),
    };
}

/** Średni i szczytowy poziom odcinka (dB) — do porównania ze źródłem. */
async function poziom(plik, od = null, dlugosc = null) {
    const a = ['-v', 'info', '-nostats', '-hide_banner'];   // ⚠ NIE '-v error': to ucisza raport volumedetect i pomiar wraca pusty
    if (od !== null) a.push('-ss', String(od));
    a.push('-i', plik);
    if (dlugosc !== null) a.push('-t', String(dlugosc));
    a.push('-map', 'a:0?', '-af', 'volumedetect', '-f', 'null', '-');
    const { bl } = await uruchom(FFMPEG, a).catch((e) => ({ bl: String(e.message) }));
    const sr = /mean_volume:\s*(-?[\d.]+) dB/.exec(bl), sz = /max_volume:\s*(-?[\d.]+) dB/.exec(bl);
    return { sredni: sr ? Number(sr[1]) : null, szczyt: sz ? Number(sz[1]) : null };
}

/** Początki ciszy dłuższej niż `min` sekund — dziura w dźwięku na styku odcinków wyszłaby właśnie tu. */
async function cisza(plik, prog = '-50dB', min = 0.8) {
    const { bl } = await uruchom(FFMPEG, ['-v', 'info', '-nostats', '-hide_banner', '-i', plik, '-map', 'a:0',
        '-af', `silencedetect=noise=${prog}:d=${min}`, '-f', 'null', '-']).catch((e) => ({ bl: String(e.message) }));
    return [...bl.matchAll(/silence_start:\s*(-?[\d.]+)/g)].map((m) => Number(m[1]));
}

/** Wycinek dźwięku jako mono 8 kHz w pamięci — materiał do korelacji. */
async function pcm(plik, od, ile) {
    const cel = path.join(KORZEN, `.pcm-${process.pid}-${Math.random().toString(36).slice(2)}.raw`);
    try {
        await uruchom(FFMPEG, ['-v', 'error', '-y', '-ss', String(od), '-i', plik, '-t', String(ile),
            '-map', 'a:0', '-ac', '1', '-ar', '8000', '-c:a', 'pcm_s16le', '-f', 's16le', cel]);
        const b = await fs.readFile(cel);
        const x = new Float64Array(b.length / 2);
        for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(i * 2) / 32768;
        return x;
    } finally { await fs.rm(cel, { force: true }); }
}

/**
 * 🎯 O ILE MILISEKUND DŹWIĘK WYNIKU PRZESUNĄŁ SIĘ WZGLĘDEM ŹRÓDŁA — korelacja wzajemna.
 * To JEDYNY dowód synchronu; licznik klatek go nie zastąpi (patrz lekcja w nagłówku).
 * Dodatnia liczba = w wyniku ten sam dźwięk pada PÓŹNIEJ niż w źródle.
 */
async function przesuniecie(wynik, odWyniku, zrodlo, odZrodla, ile) {
    const a = await pcm(wynik, odWyniku, ile), b = await pcm(zrodlo, odZrodla, ile);
    const maxLag = 3200;                      // ±0,4 s przy 8 kHz
    const n = Math.min(a.length, b.length) - maxLag;
    if (n <= maxLag) return null;             // za krótki wycinek, żeby cokolwiek orzec
    let best = 0, naj = -Infinity, moc = 0;
    for (let i = maxLag; i < n; i++) moc += a[i] * a[i];
    for (let lag = -maxLag; lag <= maxLag; lag++) {
        let s = 0;
        for (let i = maxLag; i < n; i++) s += a[i] * b[i + lag];
        if (s > naj) { naj = s; best = lag; }
    }
    if (moc < 1e-6) return null;              // cisza — nie ma czego korelować
    return -(best / 8000) * 1000;
}

async function katalogStacji(album, nr) {
    const kat = path.join(WYDANIA, album);
    const w = await fs.readdir(kat, { withFileTypes: true }).catch(() => { throw new Error(`Nie ma albumu „${album}” w ${WYDANIA}`); });
    const pre = String(nr).padStart(2, '0') + '_';
    const d = w.filter((x) => x.isDirectory() && x.name.startsWith(pre));
    if (!d.length) throw new Error(`W albumie „${album}” nie ma katalogu stacji zaczynającego się od „${pre}”.`);
    if (d.length > 1) throw new Error(`W albumie „${album}” jest ${d.length} katalogów na „${pre}” — nie zgaduję który.`);
    return path.join(kat, d[0].name);
}

async function main() {
    const wstepArg = arg('wstep'), nr = Number(arg('stacja'));
    const album = arg('album', '0.00G Christmas');
    const testRozjazd = Number(arg('test-rozjazd', 0)) || 0;
    // 🧱 Reguła albumu (Suweren 2026-12-09: „Tak, wszędzie klocek"): w „0.00G Christmas” klocek jest
    //    domyślny. Nie chcemy go w którymś przebiegu? Trzeba to powiedzieć wprost: `--bez-klocka`.
    const klocekArg = flaga('bez-klocka') ? null
        : (arg('klocek') ?? (album === ALBUM_Z_KLOCKIEM ? KLOCEK_DOMYSLNY : null));
    if (!wstepArg || !Number.isInteger(nr)) {
        console.log('Użycie: node scripts/doklej-wstep-opodysku.mjs --wstep <plik> --stacja <nr> [--album "0.00G Christmas"] [--klocek <plik> | --bez-klocka] [--ksiega] [--nadpisz]');
        console.log(`        W albumie „${ALBUM_Z_KLOCKIEM}” klocek ${KLOCEK_DOMYSLNY} jest DOMYŚLNY (reguła Suwerena z 2026-12-09).`);
        console.log('        --bez-klocka to świadome odstępstwo od tej reguły.');
        process.exitCode = 2; return;
    }
    if ((album === '0.00G Christmas') && (nr === 1 || nr === 2)) {
        throw new Error(`Stacja ${nr} albumu „${album}” MA JUŻ wstęp wbudowany w teledysk — tej nie ruszamy. (Suweren 2026-12-07)`);
    }

    const wstep = path.isAbsolute(wstepArg) ? wstepArg : path.join(KORZEN, wstepArg);
    if (!(await jestPlik(wstep))) throw new Error(`Nie ma pliku wstępu: ${wstep}`);
    const kat = await katalogStacji(album, nr);
    const zrodlo = path.join(kat, OPODYSK), cel = path.join(kat, ZE_WSTEPEM);
    if (!(await jestPlik(zrodlo))) throw new Error(`Stacja ${nr} nie ma jeszcze Opodysku (${OPODYSK}). Najpierw Opodysk, potem wstęp.`);
    if ((await jestPlik(cel)) && !flaga('nadpisz')) throw new Error(`„${ZE_WSTEPEM}” już istnieje w ${path.basename(kat)}. Nie nadpisuję bez --nadpisz.`);

    const klocek = klocekArg ? (path.isAbsolute(klocekArg) ? klocekArg : path.join(KORZEN, klocekArg)) : null;
    if (klocek && !(await jestPlik(klocek))) throw new Error(`Nie ma pliku klocka: ${klocek}`);

    const mW = await zmierz(wstep), mO = await zmierz(zrodlo);
    const mK = klocek ? await zmierz(klocek) : null;
    const skrotZrodlaPrzed = await skrot(zrodlo);   // dowód, że oryginał wyjdzie z tej roboty nietknięty
    console.log(`\n🎬 Stacja ${nr} — ${path.basename(kat)}`);
    console.log(`   wstęp   : ${mW.szer}×${mW.wys} ${mW.kls} kl/s ${mW.klatki} kl · ${mW.kodekA ?? 'bez dźwięku'} ${mW.hz} Hz · ${mW.sekundy.toFixed(3)} s`);
    console.log(`   opodysk : ${mO.szer}×${mO.wys} ${mO.kls} kl/s ${mO.klatki} kl · ${mO.kodekA} ${mO.hz} Hz · ${mO.sekundy.toFixed(3)} s`);
    if (mK) console.log(`   klocek  : ${mK.szer}×${mK.wys} ${mK.kls} kl/s ${mK.klatki} kl · ${mK.kodekA ?? 'bez dźwięku'} ${mK.hz} Hz · ${mK.sekundy.toFixed(3)} s${arg('klocek') ? '' : ' (domyślny — reguła albumu)'}`);
    else if (album === ALBUM_Z_KLOCKIEM) console.log(`   klocek  : BRAK — świadome odstępstwo (--bez-klocka) od reguły „wszędzie klocek”.`);
    if (!mO.kls || !mO.klatki) throw new Error('Nie odczytałem liczby klatek albo tempa Opodysku — nie składam w ciemno.');
    if (!mW.kodekA) throw new Error('Wstęp nie ma ścieżki dźwiękowej — przy łączeniu rozjechałby się dźwięk. Powiedz mi o tym, zanim pójdziemy dalej.');
    if (mK && !mK.kodekA) throw new Error('Klocek nie ma ścieżki dźwiękowej — przy łączeniu rozjechałby się dźwięk.');
    if (testRozjazd) console.log(`\n   ⚠ HAK TESTOWY: wstrzykuję zamierzony rozjazd ${testRozjazd} ms. Korelacja MUSI go złapać i odrzucić wynik.`);

    // Wstęp przycinamy do PEŁNYCH sekund obrazu (jego dźwięk bywa o kilkadziesiąt ms dłuższy niż obraz),
    // a potem przeliczamy na tempo Opodysku — obraz i dźwięk odcinka muszą mieć DOKŁADNIE tę samą długość.
    const sekWstepu = Math.floor((mW.klatki / mW.kls) * 1000) / 1000;
    const klatkiWstepu = Math.round(sekWstepu * mO.kls);
    // ⚠ DŹWIĘK CIAŁA JEST DŁUŻSZY NIŻ JEGO OBRAZ (zmierzone 2026-12-09 na Stacji 03: obraz 3888 kl
    //   = 129,600 s, a strumień AAC to 5583 ramki po 1024 próbki = 129,631 s). ⚠ Zadeklarowana w
    //   kontenerze długość strumienia dźwięku to 129,600 s — RÓWNA obrazowi. Różnicę widać dopiero po
    //   zdekodowaniu i tylko w pomiarze korelacji: klocek wypadł 13,75 ms za późno. Dlatego przycinamy do
    //   JEGO OBRAZU — obraz jest kręgosłupem, a ucinane są tylko próbki dopełnienia, nie muzyka.
    const sekCiala = mO.klatki / mO.kls;
    const sekKlocka = mK ? Math.floor((mK.klatki / mK.kls) * 1000) / 1000 : 0;
    const klatkiKlocka = mK ? Math.round(sekKlocka * mO.kls) : 0;
    const obrazWstepu = path.join(kat, '.wstep-obraz.mp4');
    const obrazKlocka = path.join(kat, '.klocek-obraz.mp4');
    const obrazCaly = path.join(kat, '.obraz-caly.mp4');
    const dzwiekCaly = path.join(kat, '.dzwiek-caly.m4a');
    const sprzatnij = () => Promise.all([obrazWstepu, obrazKlocka, obrazCaly, dzwiekCaly, path.join(kat, '.wstep-lista.txt')].map((p) => fs.rm(p, { force: true })));

    try {
        // ── A. OBRAZ WSTĘPU ──────────────────────────────────────────────────────────────────
        console.log(`\n1️⃣  obraz wstępu: ${sekWstepu.toFixed(3)} s → ${mO.szer}×${mO.wys} ${mO.kls} kl/s (${klatkiWstepu} kl)`);
        await uruchom(FFMPEG, ['-v', 'error', '-y', '-i', wstep,
            '-filter_complex', `[0:v]scale=${mO.szer}:${mO.wys}:flags=lanczos,setsar=1,fps=${mO.kls},trim=0:${sekWstepu},setpts=PTS-STARTPTS[v]`,
            '-map', '[v]', '-an',
            // ⚠ `-bf 0` NIE jest ozdobnikiem. Klatki B wnoszą 2-klatkowe opóźnienie zmiany kolejności, które przy
            // `-use_editlist 0` wychodzi jako start_time 0,066667 s (zmierzone 2026-12-07 — z klatkami B 0,066667,
            // bez nich dokładnie 0). Dotyczy TYLKO wstępu; ciało Opodysku zachowuje swoje klatki B, bo idzie `-c copy`.
            '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-bf', '0', '-pix_fmt', 'yuv420p', '-r', String(mO.kls),
            '-movflags', '+faststart', obrazWstepu]);
        const mP = await zmierz(obrazWstepu);
        console.log(`   wstęp gotowy: ${mP.klatki} kl · ${mP.sekundy.toFixed(3)} s`);
        if (mP.klatki !== klatkiWstepu) console.log(`   ⚠ wstęp ma ${mP.klatki} klatek, liczyłem ${klatkiWstepu} — arytmetyka niżej to pokaże.`);

        // ── A′. OBRAZ KLOCKA KOŃCOWEGO (gdy podany) ──────────────────────────────────────────
        // Klocek `end.mp4` jest 1280×720 / 24 kl/s / 48 kHz, a ciało Opodysku 1920×1080 / 30 kl/s / 44,1 kHz.
        // Przerabiamy KLOCEK (8 s), nie ciało (ponad dwie minuty) — ta sama zasada, co przy wstępie.
        if (mK) {
            console.log(`\n1️⃣ ′ obraz klocka: ${sekKlocka.toFixed(3)} s → ${mO.szer}×${mO.wys} ${mO.kls} kl/s (${klatkiKlocka} kl)`);
            await uruchom(FFMPEG, ['-v', 'error', '-y', '-i', klocek,
                '-filter_complex', `[0:v]scale=${mO.szer}:${mO.wys}:flags=lanczos,setsar=1,fps=${mO.kls},trim=0:${sekKlocka},setpts=PTS-STARTPTS[v]`,
                '-map', '[v]', '-an',
                '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-bf', '0', '-pix_fmt', 'yuv420p', '-r', String(mO.kls),
                '-movflags', '+faststart', obrazKlocka]);
            const mKP = await zmierz(obrazKlocka);
            console.log(`   klocek gotowy: ${mKP.klatki} kl · ${mKP.sekundy.toFixed(3)} s`);
        }

        // ── B. OBRAZ CAŁOŚCI: demuxer concat, ciało Opodysku bajt w bajt ─────────────────────
        console.log(`\n2️⃣  obraz całości: wstęp + Opodysk${mK ? ' + klocek' : ''} bez kodowania (${mP.klatki} + ${mO.klatki}${mK ? ` + ${klatkiKlocka}` : ''} kl)`);
        const lista = path.join(kat, '.wstep-lista.txt');
        const cytuj = (p) => `file '${p.replace(/'/g, "'\\''")}'`;
        await fs.writeFile(lista, [obrazWstepu, zrodlo, ...(mK ? [obrazKlocka] : [])].map(cytuj).join('\n') + '\n', 'utf8');
        await uruchom(FFMPEG, ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lista,
            '-map', '0:v:0', '-c:v', 'copy', '-an',
            // ⚠ Tu `-use_editlist 0` JEST na miejscu: samo `-c copy` zostawia niezerowy start_time obrazu
            // (zmierzone 2026-12-07: 0,022982 s), bo muxer MP4 zapisuje listę montażową pod rozruch AAC.
            // Lekarstwem jest właśnie ta flaga, a NIE `-fflags +genpts` (ten pogorszył). Przy KROKU D
            // ta sama flaga jest trucizną — patrz nagłówek.
            '-use_editlist', '0', '-avoid_negative_ts', 'make_zero', '-muxdelay', '0', '-muxpreload', '0',
            '-movflags', '+faststart', obrazCaly]);
        const mV = await zmierz(obrazCaly);
        console.log(`   obraz: ${mV.szer}×${mV.wys} ${mV.kls} kl/s · ${mV.klatki} kl · start_time ${mV.startV}`);

        // ── C. DŹWIĘK CAŁOŚCI: jeden przebieg filtra, jedno dopełnienie ──────────────────────
        console.log(`\n3️⃣  dźwięk całości: wstęp + Opodysk${mK ? ' + klocek' : ''} w JEDNYM filtrze (bez styków w kontenerze)`);
        const fc = [
            `[0:a]aresample=${mO.hz},atrim=0:${sekWstepu},asetpts=PTS-STARTPTS[a0]`,
            `[1:a]aresample=${mO.hz},atrim=0:${sekCiala},asetpts=PTS-STARTPTS[a1]`,
        ];
        if (mK) fc.push(`[2:a]aresample=${mO.hz},atrim=0:${sekKlocka},asetpts=PTS-STARTPTS[a2]`);
        fc.push(`[a0][a1]${mK ? '[a2]' : ''}concat=n=${mK ? 3 : 2}:v=0:a=1${testRozjazd ? '[sklejone]' : '[a]'}`);
        if (testRozjazd) fc.push(`[sklejone]adelay=${testRozjazd}|${testRozjazd}[a]`);
        await uruchom(FFMPEG, ['-v', 'error', '-y', '-i', wstep, '-i', zrodlo, ...(mK ? ['-i', klocek] : []),
            '-filter_complex', fc.join(';'), '-map', '[a]',
            '-c:a', 'aac', '-b:a', '192k', '-ar', String(mO.hz), '-ac', '2', '-movflags', '+faststart', dzwiekCaly]);
        console.log(`   dźwięk: ${mO.hz} Hz · ${(await uruchom(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', dzwiekCaly])).we.trim()} s`);

        // ── D. ZŁOŻENIE ─────────────────────────────────────────────────────────────────────
        console.log(`\n4️⃣  składam obraz z dźwiękiem (bez -use_editlist — lista montażowa ma POMINĄĆ dopełnienie)`);
        await uruchom(FFMPEG, ['-v', 'error', '-y', '-i', obrazCaly, '-i', dzwiekCaly,
            '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy',
            '-muxdelay', '0', '-muxpreload', '0', '-movflags', '+faststart', cel]);
    } finally { await sprzatnij(); }

    const mC = await zmierz(cel);
    const oczekiwane = klatkiWstepu + mO.klatki + klatkiKlocka;
    console.log(`\n📏 POMIAR WYNIKU (obraz ciała Opodysku przepisany bez kodowania)`);
    console.log(`   obraz : ${mC.szer}×${mC.wys} ${mC.kls} kl/s · ${mC.klatki} klatek · start_time ${mC.startV}`);
    console.log(`   dźwięk: ${mC.kodekA} ${mC.hz} Hz ${mC.kanaly} kan. · start_time ${mC.startA}`);
    console.log(`   długość ${mC.sekundy.toFixed(3)} s · ${mC.bajtow} B`);
    console.log(`   arytmetyka: ${klatkiWstepu} (wstęp) + ${mO.klatki} (opodysk)${mK ? ` + ${klatkiKlocka} (klocek)` : ''} = ${oczekiwane} ${mC.klatki === oczekiwane ? `✅ zgadza się co do klatki` : `❌ a w pliku ${mC.klatki} (różnica ${mC.klatki - oczekiwane})`}`);

    let wadliwy = false;
    if (mC.klatki !== oczekiwane) wadliwy = true;
    if (mC.startV !== 0 || (mC.startA !== null && mC.startA !== 0)) { console.log('   ❌ start_time nie jest zerem.'); wadliwy = true; }

    const pW = await poziom(cel, 0, sekWstepu), pWz = await poziom(wstep, 0, sekWstepu);
    const pU = await poziom(cel, sekWstepu + 1, Math.max(1, mO.sekundy - 2)), pUz = await poziom(zrodlo, 1, Math.max(1, mO.sekundy - 2));
    console.log(`\n🔊 POZIOMY (średni/szczyt dB)`);
    console.log(`   wstęp  : ${pW.sredni}/${pW.szczyt}  vs źródło ${pWz.sredni}/${pWz.szczyt}`);
    console.log(`   utwór  : ${pU.sredni}/${pU.szczyt}  vs źródło ${pUz.sredni}/${pUz.szczyt}`);
    if (mK) {
        const pK = await poziom(cel, sekWstepu + mO.sekundy, sekKlocka), pKz = await poziom(klocek, 0, sekKlocka);
        console.log(`   klocek : ${pK.sredni}/${pK.szczyt}  vs źródło ${pKz.sredni}/${pKz.szczyt}`);
    }
    // ⚠ Klocek `end.mp4` MA na początku 0,637 s ciszy — to jego właściwość, nie dziura do załatania.
    //   W wyniku wypadnie tuż po końcu utworu; sprawdzamy, czy jest TA SAMA, zamiast ją usuwać.
    const dziury = await cisza(cel), dziuryZr = await cisza(zrodlo);
    console.log(`\n🤫 CISZA (-50 dB, min 0,8 s): wynik ${dziury.length ? dziury.map((x) => x.toFixed(2) + ' s').join(', ') : 'brak dziur'} · źródłowy Opodysk ${dziuryZr.length ? dziuryZr.map((x) => x.toFixed(2) + ' s').join(', ') : 'brak dziur'}`);
    if (mK) {
        const cK = await cisza(klocek, '-50dB', 0.3), cWyn = await cisza(cel, '-50dB', 0.3);
        const naStyku = cWyn.filter((x) => Math.abs(x - (sekWstepu + mO.sekundy)) < 1);
        console.log(`   cisza własna klocka: ${cK.length ? cK.map((x) => x.toFixed(3) + ' s').join(', ') : 'brak'} · w wyniku na styku utwór→klocek: ${naStyku.length ? naStyku.map((x) => x.toFixed(3) + ' s').join(', ') : 'brak'} (to właściwość klocka, nie wada)`);
    }

    // ── 🎯 SYNCHRON — WARUNEK WYJŚCIA ────────────────────────────────────────────────────────
    console.log(`\n🎯 SYNCHRON — korelacja wzajemna ze źródłami (próg ±${PROG_SYNCHRONU_MS} ms)`);
    const punkty = [];
    const okno = Math.min(10, Math.max(3, Math.floor(sekWstepu / 2)));
    punkty.push({ co: 'wstęp', odWyniku: 0.5, zrodlo: wstep, odZrodla: 0.5, ile: Math.min(okno, Math.max(1, sekWstepu - 1)) });
    for (const u of [0.1, 0.5, 0.9]) {
        const t = Math.min(mO.sekundy - 11, Math.max(1, mO.sekundy * u));
        if (t < 1 || t + 10 > mO.sekundy) continue;
        if (punkty.some((x) => Math.abs((x.odZrodla ?? -99) - t) < 1)) continue;   // krótki Opodysk potrafi dać trzy razy ten sam punkt
        punkty.push({ co: `utwór @${t.toFixed(0)} s`, odWyniku: sekWstepu + t, zrodlo, odZrodla: t, ile: 10 });
    }
    // Trzeci odcinek AAC to trzecie dopełnienie kodera. „Nie powinno ruszyć synchronu utworu”
    // kosztowało 2026-12-09 trzy przebudowy, więc klocek też jest mierzony, nie zakładany.
    // Okno od 1 s, żeby ominąć jego własne 0,637 s ciszy — w ciszy nie ma czego korelować.
    if (mK && sekKlocka > 2) punkty.push({ co: 'klocek', odWyniku: sekWstepu + mO.sekundy + 1, zrodlo: klocek, odZrodla: 1, ile: Math.min(6, sekKlocka - 1) });
    let rozjazd = false;
    for (const p of punkty) {
        const ms = await przesuniecie(cel, p.odWyniku, p.zrodlo, p.odZrodla, p.ile);
        if (ms === null) { console.log(`   ${p.co.padEnd(14)}: wycinek za krótki albo cichy — nie orzekam`); continue; }
        const ok = Math.abs(ms) <= PROG_SYNCHRONU_MS;
        if (!ok) rozjazd = true;
        console.log(`   ${p.co.padEnd(14)}: ${ms >= 0 ? '+' : ''}${ms.toFixed(2)} ms ${ok ? '✅' : '❌ ROZJAZD'}`);
    }
    if (rozjazd) {
        wadliwy = true;
        console.log(`\n   ⚠ Jedna ramka AAC to ${(1024 / mO.hz * 1000).toFixed(2)} ms przy ${mO.hz} Hz — rozjazd jest zwykle jej wielokrotnością.`);
    }

    const skrotZrodlaPo = await skrot(zrodlo);
    console.log(`\n🔐 oryginał: ${path.relative(KORZEN, zrodlo)}`);
    console.log(`   sha256 przed ${krotki(skrotZrodlaPrzed)} · po ${krotki(skrotZrodlaPo)} → ${skrotZrodlaPrzed === skrotZrodlaPo ? '✅ ORYGINAŁ NIETKNIĘTY' : '❌ ORYGINAŁ SIĘ ZMIENIŁ'}`);
    if (skrotZrodlaPrzed !== skrotZrodlaPo) throw new Error('Skrót oryginalnego Opodysku zmienił się w trakcie pracy — nie publikuj niczego z tego przebiegu.');

    if (wadliwy) {
        await fs.rm(cel, { force: true });
        console.error(`\n❌ WYNIK ODRZUCONY. Plik „${ZE_WSTEPEM}” został skasowany, w Wypożyczalni NIC nie ruszam.`);
        console.error(`   Nie publikuj niczego z tego przebiegu. Oryginalny Opodysk jest nietknięty i dalej gra.`);
        process.exitCode = 1;
        return;
    }

    const skrotCelu = await skrot(cel);
    console.log(`\n✅ NOWY PLIK: ${cel}`);
    console.log(`   sha256 ${skrotCelu}`);

    // C. Kopia w Wypożyczalni — tylko gdy to naprawdę jest opodysk, a nie prawdziwy teledysk.
    // ⚠ Sam numer stacji NIE WYSTARCZA: `zk-opodysk-03-…` ma też Zero Gravity Heart. Dopasowujemy
    // numer RAZEM ze ślimakiem tytułu (tak składa id `zlozKsiege`: tytuł małymi, nie-alfanumeryczne → „-”).
    const slimak = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const tytulStacji = path.basename(kat).replace(/^\d{2}_/, '');
    const oczekiwaneId = `zk-opodysk-${String(nr).padStart(2, '0')}-${slimak(tytulStacji)}`;
    const ksiegi = await fs.readdir(KSIEGI, { withFileTypes: true }).catch(() => []);
    const pasuje = ksiegi.filter((d) => d.isDirectory() && d.name === oczekiwaneId);
    console.log(`\n📚 Wypożyczalnia: szukam księgi „${oczekiwaneId}”.`);
    if (!pasuje.length) { console.log(`📚 Wypożyczalnia: tej stacji nie ma jeszcze żadna księga — nic do odświeżenia.`); return; }
    for (const d of pasuje) {
        const p = path.join(KSIEGI, d.name, 'media', 'teledysk.mp4');
        const st = await fs.stat(p).catch(() => null);
        if (!st) { console.log(`📚 ${d.name}: nie ma media/teledysk.mp4 — nic do odświeżenia.`); continue; }
        if (st.size !== mO.bajtow) {
            console.log(`📚 ${d.name}: media/teledysk.mp4 ma ${st.size} B, a Opodysk ${mO.bajtow} B — to NIE jest kopia Opodysku (pewnie prawdziwy teledysk). NIE RUSZAM.`);
            continue;
        }
        if (!flaga('ksiega')) {
            console.log(`📚 ${d.name}: media/teledysk.mp4 JEST kopią Opodysku (${st.size} B) i wymaga podmiany. Dodaj --ksiega, żebym ją zrobił.`);
            continue;
        }
        const skrotPrzed = await skrot(p);
        await fs.copyFile(cel, p);
        const po = await fs.stat(p);
        const skrotPo = await skrot(p);
        console.log(`\n📚 ${d.name}: media/teledysk.mp4 podmienione → ${po.size} B (było ${st.size} B).`);
        console.log(`   sha256 przed ${krotki(skrotPrzed)} → po ${krotki(skrotPo)}`);
        console.log(`\n🔐 DOWÓD PODMIANY — SKRÓT, NIE ROZMIAR (${new Date().toISOString()})`);
        console.log(`   A. paczka  ${path.relative(KORZEN, cel)}`);
        console.log(`      ${skrotCelu}`);
        console.log(`   C. księga  ${path.relative(KORZEN, p)}`);
        console.log(`      ${skrotPo}`);
        if (skrotPo === skrotCelu) {
            console.log(`   ✅ OBA MIEJSCA NIOSĄ TEN SAM PLIK. (B. montaże projektu opodysku nie trzymają — patrz nagłówek.)`);
        } else {
            console.log(`   ❌ SKRÓTY SIĘ NIE ZGADZAJĄ — kopia w Wypożyczalni NIE jest tym plikiem. Nie mów, że zrobione.`);
            process.exitCode = 1;
        }
        console.log(`   ⚠ wpis katalogu niesie rozmiar pliku — po podmianie puść ponownie POST /api/jason/kampanie/<id>/ksiega, żeby metryka się zgadzała.`);
    }
}

main().catch((e) => { console.error(`\n❌ ${e.message}`); process.exitCode = 1; });
