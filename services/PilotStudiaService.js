/**
 * 🎛️ PilotStudiaService — zdalne sterowanie Wideopodcastem 1/1 z telefonu (StoL).
 *
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║ FAKT, KTÓRY RZĄDZI TYM PLIKIEM — przeczytaj przed zmianą czegokolwiek:   ║
 * ║                                                                          ║
 * ║ MIKS POWSTAJE W PRZEGLĄDARCE KATEDRY, nie tutaj. Obraz programowy jest   ║
 * ║ rysowany na `<canvas>` w PodcastCore, dźwięk miksowany w AudioContext    ║
 * ║ tej samej karty. Most NIE MA czego nadać ani nagrać, dopóki ta karta     ║
 * ║ jest zamknięta.                                                          ║
 * ║                                                                          ║
 * ║ Dlatego ten serwis NIE uruchamia transmisji. Jest listonoszem: przenosi  ║
 * ║ polecenie z telefonu do przeglądarki i wiadomość o stanie z powrotem.    ║
 * ║ Gdy żadna przeglądarka nie słucha, mówi to WPROST (409 + `sluchaczy: 0`) ║
 * ║ zamiast udawać, że wysłał. Telefon ma wtedy powiedzieć Suwerenowi        ║
 * ║ „otwórz Katedrę", a nie pokazać kłamliwy zielony przycisk.               ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 *
 * Przez Kwantowy Tunel idą stąd WYŁĄCZNIE malutkie JSON-y (polecenie ma
 * kilkadziesiąt bajtów). Obraz nie dotyka tunelu ani razu: na antenę leci
 * z ffmpeg prosto do YouTube'a, na dysk — prosto do pliku.
 */

/** Polecenia, które most w ogóle przepuści. Cokolwiek spoza listy = 400. */
export const POLECENIA = Object.freeze({
    'start-transmisje': 'Rusz transmisję na wszystkie czynne kanały',
    'stop-transmisje':  'Zejdź z anteny',
    'start-nagranie':   'Rusz nagranie na dysk Katedry',
    'stop-nagranie':    'Domknij plik nagrania',
    'scena':            'Układ obrazu: PROGRAM | QUAD | PIP',
    'program':          'Na antenę idzie: CAM_1_SONY_4K | CAM_2_PHONE_A | CAM_3_PHONE_B | CAM_4_WEBBY | ORB',
    'rezyser':          'Pulpit reżyserski: AUTO | MANUAL',
    'mikrofon':         'Mikrofon: wlacz | wylacz',
    'orb':              'Gość ORBA dostaje pytanie (pole `tekst`)',
    'kamera':           'Wsadź urządzenie w gniazdo: `gniazdo` CAM_1..CAM_4 + `urzadzenie` (id z `urzadzenia` w stanie; puste = domyślne)',
    'orb-mozg':         'Czym myśli ORB: LOCAL (model w Katedrze) | CLOUD (Gemini z klucza mostu)',
    'mikrofon-urzadzenie': 'Który mikrofon idzie na antenę: `urzadzenie` (id z `mikrofony` w stanie; puste = dźwięk z gniazda kamery)',
});

const SCENY    = ['PROGRAM', 'QUAD', 'PIP'];
const ZRODLA   = ['CAM_1_SONY_4K', 'CAM_2_PHONE_A', 'CAM_3_PHONE_B', 'CAM_4_WEBBY', 'ORB'];
const REZYSER  = ['AUTO', 'MANUAL'];
/** Gniazda kamer — ORB nie jest urządzeniem, więc go tu NIE MA. */
const GNIAZDA  = ['CAM_1_SONY_4K', 'CAM_2_PHONE_A', 'CAM_3_PHONE_B', 'CAM_4_WEBBY'];
const MIKROFON = ['wlacz', 'wylacz'];
/** Czym myśli ORB. CLOUD jedzie kluczem mostu — telefon klucza nie widzi. */
const MOZGI    = ['LOCAL', 'CLOUD'];

/** Po tylu milisekundach bez meldunku uznajemy, że przeglądarka już nie żyje. */
const STAN_WAZNY_MS = 25_000;

/** Puls do klientów SSE — bez niego Cloudflare ucina bezczynne połączenie. */
const PULS_MS = 20_000;

/** Przeglądarki Katedry wiszące na strumieniu poleceń. */
const sluchacze = new Set();

/** Ostatni meldunek z przeglądarki — JEDYNE źródło prawdy o tym, co się dzieje. */
let ostatniStan = null;
let ostatniStanCzas = 0;

let licznik = 0;
const nowyId = () => `p${Date.now().toString(36)}${(++licznik).toString(36)}`;

function wyslijSse(res, zdarzenie, dane) {
    try {
        res.write(`event: ${zdarzenie}\n`);
        res.write(`data: ${JSON.stringify(dane)}\n\n`);
        return true;
    } catch {
        return false;   // gniazdo padło w locie — sprzątnie je `podlacz`
    }
}

/**
 * Sprawdza i normalizuje polecenie. Zwraca `{ ok, polecenie }` albo `{ ok:false, blad }`.
 * Walidacja siedzi TUTAJ, a nie w przeglądarce — telefon jest po drugiej stronie
 * tunelu i nie jest miejscem, któremu ufamy na słowo.
 */
export function sprawdzPolecenie(surowe) {
    const nazwa = String(surowe?.polecenie ?? '').trim();
    if (!Object.hasOwn(POLECENIA, nazwa)) {
        return { ok: false, blad: `Nie znam polecenia „${nazwa}". Znam: ${Object.keys(POLECENIA).join(', ')}.` };
    }

    const p = { polecenie: nazwa, id: nowyId(), czas: Date.now() };

    if (nazwa === 'scena') {
        const w = String(surowe?.wartosc ?? '').toUpperCase();
        if (!SCENY.includes(w)) return { ok: false, blad: `Scena to jedno z: ${SCENY.join(', ')}.` };
        p.wartosc = w;
    } else if (nazwa === 'program') {
        const w = String(surowe?.wartosc ?? '').toUpperCase();
        if (!ZRODLA.includes(w)) return { ok: false, blad: `Źródło to jedno z: ${ZRODLA.join(', ')}.` };
        p.wartosc = w;
    } else if (nazwa === 'rezyser') {
        const w = String(surowe?.wartosc ?? '').toUpperCase();
        if (!REZYSER.includes(w)) return { ok: false, blad: `Reżyser to ${REZYSER.join(' albo ')}.` };
        p.wartosc = w;
    } else if (nazwa === 'mikrofon') {
        const w = String(surowe?.wartosc ?? '').toLowerCase();
        if (!MIKROFON.includes(w)) return { ok: false, blad: `Mikrofon to ${MIKROFON.join(' albo ')}.` };
        p.wartosc = w;
    } else if (nazwa === 'mikrofon-urzadzenie') {
        // Na antenie stoi ZAWSZE jedno źródło — most nie pozwala wybrać dwóch,
        // bo dwa mikrofony naraz to pogłos i sprzężenie. Puste = z gniazda kamery.
        // Id nadaje przeglądarka, więc tniemy tylko długość; listę zna karta Huba.
        p.urzadzenie = String(surowe?.urzadzenie ?? '').trim().slice(0, 200);
    } else if (nazwa === 'orb-mozg') {
        const w = String(surowe?.wartosc ?? '').toUpperCase();
        if (!MOZGI.includes(w)) return { ok: false, blad: `Mózg ORBA to ${MOZGI.join(' albo ')}.` };
        p.wartosc = w;
    } else if (nazwa === 'orb') {
        const t = String(surowe?.tekst ?? '').trim().slice(0, 500);
        if (!t) return { ok: false, blad: 'Gość ORBA potrzebuje pytania (pole `tekst`).' };
        p.tekst = t;
    } else if (nazwa === 'kamera') {
        const g = String(surowe?.gniazdo ?? '').toUpperCase();
        if (!GNIAZDA.includes(g)) return { ok: false, blad: `Gniazdo to jedno z: ${GNIAZDA.join(', ')}.` };
        p.gniazdo = g;
        // Puste `urzadzenie` = „wróć do domyślnego" — to prawidłowy wybór, nie błąd.
        // Id urządzenia nadaje przeglądarka (długi skrót), więc go NIE zgadujemy
        // i nie sprawdzamy wobec listy: lista żyje w karcie Huba, nie tutaj, a
        // karta i tak odrzuci id, którego nie zna. Tniemy tylko długość.
        p.urzadzenie = String(surowe?.urzadzenie ?? '').trim().slice(0, 200);
    } else if (nazwa === 'start-nagranie') {
        // Tytuł jest opcjonalny — z niego robi się nazwa pliku na dysku Katedry.
        const t = String(surowe?.tytul ?? '').trim().slice(0, 60);
        if (t) p.tytul = t;
        p.mp4 = surowe?.mp4 === true;
    }

    return { ok: true, polecenie: p };
}

/** Czy jakakolwiek przeglądarka Katedry słucha poleceń w tej chwili. */
export const sluchaczy = () => sluchacze.size;

/**
 * Rozsyła polecenie do wszystkich przeglądarek Katedry.
 * Zwraca liczbę tych, do których realnie doszło.
 */
export function rozeslij(polecenie) {
    let doszlo = 0;
    for (const res of [...sluchacze]) {
        if (wyslijSse(res, 'polecenie', polecenie)) doszlo += 1;
        else sluchacze.delete(res);
    }
    console.log(`[Pilot] 🎛️ „${polecenie.polecenie}"${polecenie.wartosc ? ` = ${polecenie.wartosc}` : ''} → ${doszlo} przeglądark(a/i).`);
    return doszlo;
}

/**
 * Meldunek stanu z przeglądarki Katedry. To jest JEDYNE miejsce, z którego
 * wiemy, czy coś naprawdę leci — most sam z siebie nie widzi kanwy.
 */
export function przyjmijStan(surowy) {
    ostatniStan = {
        live:        surowy?.live === true,
        nagrywa:     surowy?.nagrywa === true,
        scena:       SCENY.includes(String(surowy?.scena ?? '').toUpperCase()) ? String(surowy.scena).toUpperCase() : null,
        program:     ZRODLA.includes(String(surowy?.program ?? '').toUpperCase()) ? String(surowy.program).toUpperCase() : null,
        rezyser:     REZYSER.includes(String(surowy?.rezyser ?? '').toUpperCase()) ? String(surowy.rezyser).toUpperCase() : null,
        mikrofon:    surowy?.mikrofon === false ? false : true,
        recSekundy:  Number.isFinite(surowy?.recSekundy) ? Math.max(0, Math.round(surowy.recSekundy)) : 0,
        kamery:      Array.isArray(surowy?.kamery) ? surowy.kamery.slice(0, 8).map(String) : [],
        kanaly:      Array.isArray(surowy?.kanaly) ? surowy.kanaly.slice(0, 8).map(String) : [],
        komunikat:   String(surowy?.komunikat ?? '').slice(0, 200),
    };
    ostatniStanCzas = Date.now();
    return ostatniStan;
}

/**
 * Stan dla telefonu. `katedraSlucha: false` znaczy „nie ma kogo pytać" —
 * i wtedy `stan` jest celowo `null`, zamiast ostatniego, nieaktualnego obrazka.
 * Lepiej pokazać „cisza" niż nieprawdę.
 */
export function stanPilota() {
    // Bez ŻYWEGO SŁUCHACZA nie ma prawdy: sam meldunek niczego nie dowodzi (karta
    // mogła zginąć zaraz po jego wysłaniu). Telefon ma wtedy zobaczyć „ciszę".
    const swiezy = sluchacze.size > 0 && ostatniStan && (Date.now() - ostatniStanCzas) < STAN_WAZNY_MS;
    return {
        katedraSlucha: sluchacze.size > 0,
        sluchaczy:     sluchacze.size,
        stan:          swiezy ? ostatniStan : null,
        odSekund:      ostatniStanCzas ? Math.round((Date.now() - ostatniStanCzas) / 1000) : null,
        polecenia:     POLECENIA,
    };
}

/**
 * Podłączenie przeglądarki Katedry do strumienia poleceń (SSE).
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export function podlacz(req, res) {
    res.writeHead(200, {
        'Content-Type':      'text/event-stream; charset=utf-8',
        'Cache-Control':     'no-cache, no-transform',
        Connection:          'keep-alive',
        // Bez tego nginx/Cloudflare potrafi buforować SSE i polecenie dochodzi
        // dopiero przy następnym bajcie — czyli nigdy.
        'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();

    sluchacze.add(res);
    console.log(`[Pilot] 🎧 Katedra podłączona do pilota (słuchaczy: ${sluchacze.size}).`);
    wyslijSse(res, 'witaj', { sluchaczy: sluchacze.size, polecenia: Object.keys(POLECENIA) });

    const puls = setInterval(() => {
        try { res.write(': puls\n\n'); }
        catch { /* padło — sprzątnie `zamknij` */ }
    }, PULS_MS);

    const zamknij = () => {
        clearInterval(puls);
        if (sluchacze.delete(res)) {
            console.log(`[Pilot] 🎧 Katedra odłączona (słuchaczy: ${sluchacze.size}).`);
        }
        // Gdy ostatnia przeglądarka zniknęła, stary meldunek przestaje cokolwiek
        // znaczyć — kasujemy go, żeby telefon nie zobaczył zamrożonego „● LIVE".
        if (sluchacze.size === 0) { ostatniStan = null; ostatniStanCzas = 0; }
        try { res.end(); } catch { /* już zamknięte */ }
    };

    req.on('close', zamknij);
    req.on('error', zamknij);
}

export default { POLECENIA, sprawdzPolecenie, rozeslij, przyjmijStan, stanPilota, podlacz, sluchaczy };
