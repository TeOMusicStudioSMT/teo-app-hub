/**
 * 🔮 OrbStan — JEDNO miejsce, w którym żyje stan Gościa ORBA.
 *
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║ PO CO TO JEST:                                                           ║
 * ║                                                                          ║
 * ║ Dotąd o tym, co robi ORB, mówiły TRZY rzeczy naraz: `orbBusy` (czy pyta  ║
 * ║ mostu), osobny stan mowy w `speakOrb` i to, co akurat było narysowane    ║
 * ║ na kanwie. Gdy któraś się zacięła — np. most zamilkł w połowie strumienia║
 * ║ — ORB zostawał „zajęty" NA ZAWSZE i jedynym wyjściem było przeładowanie  ║
 * ║ karty. Telefon widział wtedy „pracuje: true" bez końca.                  ║
 * ║                                                                          ║
 * ║ Tutaj jest jedna prawda: pięć stanów, dozwolone przejścia i TWARDY limit ║
 * ║ czasu na każdy stan. Po limicie ORB wraca do `idle` — nawet jeśli nikt   ║
 * ║ mu tego nie kazał.                                                       ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 *
 * Plik jest CZYSTY — zero importów, zero `window`, zero `fs`. Dzięki temu tę
 * samą logikę wykonuje przeglądarka Katedry (PodcastCore) i most (walidacja
 * polecenia z telefonu), a test uruchamia ją w node bez żadnej atrapy.
 */

/** Pięć stanów i nic poza nimi. Cokolwiek innego = błąd wołającego. */
export const STANY = Object.freeze(['idle', 'listening', 'thinking', 'speaking', 'error']);

/** Co stan znaczy po ludzku — jedno źródło napisów dla Huba i telefonu. */
export const OPISY = Object.freeze({
    idle:      'cisza — ORB czeka',
    listening: 'słucha',
    thinking:  'myśli',
    speaking:  'mówi',
    error:     'błąd',
});

/**
 * ⏱️ TWARDY LIMIT CZASU W STANIE. Po nim watchdog sprowadza ORBA do `idle`.
 *
 * Liczby nie są z sufitu: model lokalny na 6 GB potrafi myśleć kilkadziesiąt
 * sekund (zmierzone przy gemma4:12B), a synteza długiej odpowiedzi klonem
 * głosu trwa dłużej niż sama odpowiedź. Limity są więc HOJNE — mają łapać
 * zawieszenie, a nie przerywać normalną pracę.
 *
 * `idle` nie wygasa: cisza jest stanem docelowym, nie awarią.
 */
export const LIMITY_MS = Object.freeze({
    idle:      null,
    listening: 60_000,
    thinking:  120_000,
    speaking:  180_000,
    error:     8_000,
});

/** Zdarzenia, które przestawiają ORBA. Nieznane zdarzenie NICZEGO nie zmienia. */
export const ZDARZENIA = Object.freeze([
    'sluchaj',      // ktoś zaczął mówić do ORBA (mikrofon albo pole tekstowe)
    'pytanie',      // pytanie poszło do mostu
    'odpowiedz',    // odpowiedź gotowa, ORB zaczyna mówić
    'koniec-mowy',  // skończył mówić
    'blad',         // most nieosiągalny, model milczy, synteza padła
    'stop',         // Suweren przerwał (Stop / Reset)
    'cisza',        // nic się nie dzieje — powrót do punktu wyjścia
]);

export const czyStan = (s) => STANY.includes(s);

/**
 * Czyste przejście. Zwraca NOWY stan — nigdy nie rzuca.
 *
 * ⚠️ `koniec-mowy` działa TYLKO ze stanu `speaking`. Gdyby działało zawsze,
 * spóźniony sygnał końca syntezy (poprzedniej wypowiedzi!) gasiłby ORBA
 * w środku nowego pytania — i wyglądałoby to na losowe gubienie odpowiedzi.
 */
export function nastepny(stan, zdarzenie) {
    const teraz = czyStan(stan) ? stan : 'idle';
    switch (zdarzenie) {
        case 'stop':
        case 'cisza':
            return 'idle';
        case 'blad':
            return 'error';
        case 'sluchaj':
            return 'listening';
        case 'pytanie':
            return 'thinking';
        case 'odpowiedz':
            return 'speaking';
        case 'koniec-mowy':
            return teraz === 'speaking' ? 'idle' : teraz;
        default:
            return teraz;   // nieznane zdarzenie nie rusza maszyny
    }
}

/**
 * Czy ORB stoi w tym stanie dłużej, niż wolno.
 * `odKiedy` i `teraz` to milisekundy (Date.now()).
 */
export function przeterminowany(stan, odKiedy, teraz) {
    const limit = LIMITY_MS[stan];
    if (limit == null) return false;                     // idle nie wygasa
    if (!Number.isFinite(odKiedy) || !Number.isFinite(teraz)) return false;
    return teraz - odKiedy >= limit;
}

/** Ile zostało do watchdoga (ms). `null` = stan, który nie wygasa. */
export function zostaloMs(stan, odKiedy, teraz) {
    const limit = LIMITY_MS[stan];
    if (limit == null) return null;
    return Math.max(0, limit - (teraz - odKiedy));
}

/** Pełna migawka dla UI i telefonu — jeden kształt dla obu stron. */
export function migawka(stan, odKiedy, teraz) {
    const s = czyStan(stan) ? stan : 'idle';
    return {
        stan: s,
        opis: OPISY[s],
        odSekund: Number.isFinite(odKiedy) && Number.isFinite(teraz)
            ? Math.max(0, Math.round((teraz - odKiedy) / 1000))
            : 0,
        limitMs: LIMITY_MS[s],
        przeterminowany: przeterminowany(s, odKiedy, teraz),
    };
}

// ═══════════════════════════════════════════════════════════════════════════════
//  🗣️ HASŁO WYWOŁAWCZE — „Zero One"
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Suweren (2026-11-28): „mogę go wywoływać Hasłem «Zero One»… w końcu to
 * wszystko ma częstotliwość". To jest hasło GOŚCIA ORBA z podcastu.
 *
 * ⚠️ Sfera Centralna Huba ma WŁASNE wołanie (`czyWolanie` + `domenaSfery`
 * w `lib/mozgOrbity.ts`) — to dwa różne Orby i dwa różne hasła, świadomie.
 * Gdyby dzieliły jedno, wołanie przy stole budziłoby Orbitę w tle.
 */
export const HASLO_DOMYSLNE = 'Zero One';

/**
 * Spłaszczenie ZACHOWUJĄCE DŁUGOŚĆ: małe litery + polskie znaki 1:1.
 *
 * ⚠️ To jest sedno `bezHasla`. Pierwsza wersja normalizowała tekst (zwijała
 * spacje, cięła kropki) i mapowała pozycje z powrotem — mapa rozjeżdżała się
 * o jeden znak i ORB dostawał „o to jest 0.00G?" zamiast „co to jest 0.00G?".
 * Gdy długość jest zachowana, pozycja w spłaszczonym = pozycja w oryginale
 * i nie ma czego mapować.
 */
const OGONKI = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };
const plasko = (x) => String(x ?? '').toLowerCase().replace(/[ąćęłńóśźż]/g, (z) => OGONKI[z]);

/**
 * ⚠️ HEURYSTYKA, NIE PEWNOŚĆ. Whisper słyszy polską wymowę angielskiego
 * „Zero One" rozmaicie — stąd warianty. To ZGADYWANIE i trzeba o tym wiedzieć:
 * każdy wariant to ryzyko fałszywego wywołania, a ich brak — ryzyko głuchoty.
 * Sprawdzone dopiero na prawdziwym głosie Suwerena; lista jest do poprawienia.
 */
const WARIANTY = Object.freeze({
    'zero one': [
        'zero one', 'zero lan', 'zero wan', 'zero jeden', 'zero 1', '0 1', 'zerowan',
        // ⬇️ ZMIERZONE 2026-12-02 w pętli „Katedra mówi → Katedra słyszy":
        // Chatterbox wypowiedział „Zero One", a Whisper `small` zapisał to jako
        // „Zera one". Bez tego wariantu hasło przepadało w pierwszym z trzech zdań.
        'zera one', 'zera lan', 'zera wan',
    ],
});

/** Formy, po których rozpoznajemy hasło (w postaci spłaszczonej). */
export function formyHasla(haslo = HASLO_DOMYSLNE) {
    const h = plasko(haslo).trim().replace(/s+/g, ' ');
    if (!h) return [];
    return [...new Set([h, ...(WARIANTY[h] || [])])];
}

const uciekaj = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Litera albo cyfra — granica słowa, która rozumie polskie znaki. */
const ZNAK = '[\\p{L}\\p{N}]';

/**
 * Wzorzec hasła: słowa rozdzielone CZYMKOLWIEK, co nie jest literą ani cyfrą
 * („zero, one", „zero – one", „zero one"), i tylko na granicy słowa.
 */
function wzorHasla(forma) {
    const slowa = forma.split(' ').filter(Boolean).map(uciekaj);
    if (!slowa.length) return null;
    return new RegExp(`(?<!${ZNAK})${slowa.join(`[^\\p{L}\\p{N}]+`)}(?!${ZNAK})`, 'u');
}

/** Gdzie w tekście kończy się hasło. `-1` = nie ma go wcale. */
function koniecHasla(tekst, haslo) {
    const p = plasko(tekst);
    // ⚠️ Cała sztuczka stoi na RÓWNEJ DŁUGOŚCI. `toLowerCase` w egzotycznych
    // alfabetach potrafi ją zmienić (tureckie „İ" → „i̇", dwa znaki) i wtedy
    // pozycja w spłaszczonym przestaje być pozycją w oryginale. Wolimy wtedy
    // nie usłyszeć hasła, niż uciąć pytanie w złym miejscu.
    if (p.length !== String(tekst ?? '').length) return -1;
    for (const forma of formyHasla(haslo)) {
        const wzor = wzorHasla(forma);
        const m = wzor && p.match(wzor);
        if (m && m.index != null) return m.index + m[0].length;
    }
    return -1;
}

/** Czy w tym, co padło, jest hasło. Pusta fraza = ORB nie nasłuchuje. */
export function czyHaslo(tekst, haslo = HASLO_DOMYSLNE) {
    return koniecHasla(tekst, haslo) >= 0;
}

/**
 * Zdejmuje hasło i wszystko przed nim — zostaje samo pytanie.
 * „Zero One, co to jest 0.00G?" → „co to jest 0.00G?"
 * Samo hasło bez pytania → pusty napis (to wołanie, nie pytanie).
 * Oddajemy ORYGINALNY tekst, z ogonkami i znakiem zapytania.
 */
export function bezHasla(tekst, haslo = HASLO_DOMYSLNE) {
    const surowy = String(tekst ?? '');
    const koniec = koniecHasla(surowy, haslo);
    if (koniec < 0) return surowy.trim();
    return surowy.slice(koniec).replace(/^[\s.,!?;:–—-]+/u, '').trim();
}

export default {
    STANY, OPISY, LIMITY_MS, ZDARZENIA, czyStan, nastepny, przeterminowany, zostaloMs, migawka,
    HASLO_DOMYSLNE, formyHasla, czyHaslo, bezHasla,
};
