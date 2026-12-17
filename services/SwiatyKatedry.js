/**
 * 🌍 Światy Katedry: jeden silnik pokojów, trzy światy, Stado Światów (docs/designs/swiaty-katedry.md).
 *
 * Etap 1, krok 1: walidator manifestu pokoju po stronie mostu. Most będzie go używał przed każdym zapisem
 * manifestu (krok 4) i przed pokazaniem propozycji Stada w Izbie zgód (krok 5). Zasada nr 1 projektu:
 * Stado zmienia tylko DANE, a dane przechodzą przez ten walidator.
 *
 * ⚠️ BLIŹNIAK: ta sama logika żyje w grze (_OtakOs_Apki/swiaty-katedry/src/silnik/manifest.ts → oczyscManifest).
 * Test tests/swiaty-katedry.test.mjs wczytuje plik gry i porównuje oba na tych samych wejściach (wynik i komunikaty).
 * Zmieniasz jedno, zmień drugie.
 */

export const FORMAT = 'pokoj-1';
export const LIMITY = Object.freeze({
    bokMin: 2, bokMax: 60, wysMin: 2, wysMax: 30,
    swiatel: 12, obiektow: 60, skarbow: 20, mocMax: 20, zasiegMax: 100,
    nazwa: 60, tekst: 400, bledow: 20, wersjaMax: 1_000_000, pozycjiMax: 8, tarczMax: 4, wiazek: 12, skladnikowMax: 8, kolejnoscMax: 6, zniczyMax: 8, celowBramyMin: 2, celowBramyMax: 6,
    wymaga: 6, odpowiedzi: 5, odpowiedz: 60,
    ekspozycjaMin: 0.3, ekspozycjaMax: 3, filmow: 6,
});
export const KSZTALTY = Object.freeze(['skrzynia', 'beczka', 'stol', 'lawa', 'lada', 'kolumna', 'kula', 'plyta', 'tablica', 'witraz', 'runy', 'pulpit', 'swiecznik']);
/** 🎨 Motyw (wygląd B): z czego jest skorupa pokoju — bliźniak MATERIALY w manifest.ts gry. */
export const MATERIALY = Object.freeze(['gladka', 'deski', 'kamien', 'tynk', 'marmur']);
export const RODZAJE_SWIATLA = Object.freeze(['otoczenie', 'polkula', 'punkt', 'kierunkowe']);
export const RODZAJE_AKCJI = Object.freeze(['dialog', 'opis', 'przejscie', 'wskazowka', 'zagadka', 'pokretlo', 'kurs', 'receptura', 'znicz', 'brama', 'stworz_ze_slowa', 'kreator', 'sklep_pokojow']);

const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const KOLOR = /^#[0-9a-fA-F]{6}$/;
export const BRYLA = /^skladnica:bryly\/[a-z0-9][a-z0-9-]{0,47}\/[A-Za-z0-9 _.()-]{1,100}\.glb$/;
export const MUZYKA = /^muzyka:[^\\:*?"<>|]{1,300}\.(mp3|ogg|wav|m4a)$/i;
export const OBRAZ = /^obrazy\/[a-z0-9][a-z0-9-]{0,47}\.(png|jpg|jpeg|webp)$/;
/** Odpowiedź porównywana bez wielkich liter, polskich znaków i odstępów na brzegach (gra i most liczą tak samo). */
export const naOdpowiedz = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'l').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * 🎧 Spotify i 🎬 sceny z YouTube (dodatki multimedialne): `spotify` = link do utworu, albumu albo playlisty
 * (zapisany kanonicznie jako https://open.spotify.com/<rodzaj>/<id>), `filmy` = [{id, yt, gdy, tytul}], gdzie `yt` to
 * 11-znakowe ID filmu (link też przejdzie), a `gdy` = "wejscie" albo flaga, po której scena rusza. Adresy osadzeń składa
 * gra z tych kanonicznych postaci — obcy adres nie trafi do iframe. Mechaniki zagadek to nie rusza.
 */
const SPOTIFY = /^(?:https:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?(track|album|playlist)\/([A-Za-z0-9]{22})(?:[?#].*)?|spotify:(track|album|playlist):([A-Za-z0-9]{22}))$/;
/** 🎬 Klip z lekkiego katalogu gry (public/katalog/filmy, scripts/zbierz-katalog.mjs). */
export const PLIK_FILMU = /^katalog:filmy\/[a-z0-9][a-z0-9-]{0,40}\.mp4$/;
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const YT_URL = /^https:\/\/(?:(?:www\.|m\.)?youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#/].*)?$/;
/** Link/URI Spotify → https://open.spotify.com/<rodzaj>/<id>; cokolwiek innego → null. */
export function naSpotify(v) {
    const t = typeof v === 'string' ? v.trim() : '';
    const r = t.length <= 300 ? t.match(SPOTIFY) : null;
    return r ? `https://open.spotify.com/${r[1] ?? r[3]}/${r[2] ?? r[4]}` : null;
}
/** ID filmu albo link YouTube → 11-znakowe ID; cokolwiek innego → null. */
export function naYoutube(v) {
    const t = typeof v === 'string' ? v.trim() : '';
    if (YT_ID.test(t)) return t;
    const r = t.length <= 300 ? t.match(YT_URL) : null;
    return r ? r[1] : null;
}
export const POLA = {
    manifest: ['format', 'id', 'swiat', 'nazwa', 'wersja', 'wymiary', 'wyglad', 'start', 'swiatla', 'obiekty', 'skarby', 'muzyka', 'autor_zmiany', 'motyw', 'wiazki', 'spotify', 'filmy'],
    motyw: ['podloga', 'sciany', 'cokol', 'cokolWys', 'belki', 'cienie', 'ekspozycja', 'snieg'],
    wymiary: ['x', 'z', 'wys'],
    wyglad: ['podloga', 'sciany', 'sufit', 'tlo', 'mgla'],
    start: ['x', 'z', 'obrot'],
    swiatlo: ['id', 'rodzaj', 'kolor', 'moc', 'poz', 'zasieg', 'latarnia'],
    obiekt: ['id', 'nazwa', 'bryla', 'ksztalt', 'kolor', 'poz', 'obrot', 'wysokosc', 'kolizja', 'akcja', 'znikaPo'],
    skarb: ['id', 'nazwa', 'bryla', 'ksztalt', 'kolor', 'poz', 'wysokosc', 'ukryty', 'podpowiedz', 'daje'],
    muzyka: ['plik', 'glosnosc'],
    akcja: {
        dialog: ['rodzaj', 'dialog', 'wymaga', 'zamkniete', 'daje'], opis: ['rodzaj', 'tekst', 'wymaga', 'zamkniete', 'daje'],
        przejscie: ['rodzaj', 'pokoj', 'swiat', 'wymaga', 'zamkniete'],
        wskazowka: ['rodzaj', 'tytul', 'tekst', 'obraz', 'wymaga', 'zamkniete', 'daje'],
        zagadka: ['rodzaj', 'pytanie', 'odpowiedzi', 'podpowiedz', 'po', 'wymaga', 'zamkniete', 'daje'],
        pokretlo: ['rodzaj', 'pozycje', 'dobra', 'start', 'po', 'wymaga', 'zamkniete', 'daje'],
        kurs: ['rodzaj', 'tarcze', 'po', 'wymaga', 'zamkniete', 'daje'],
        receptura: ['rodzaj', 'skladniki', 'kolejnosc', 'po', 'wymaga', 'zamkniete', 'daje'],
        znicz: ['rodzaj', 'grupa', 'kolejnosc', 'po', 'wymaga', 'zamkniete', 'daje'],
        brama: ['rodzaj', 'tytul', 'cele', 'ukonczenie', 'wymaga', 'zamkniete'],
        stworz_ze_slowa: ['rodzaj', 'miejsce', 'wysokosc', 'po', 'wymaga', 'zamkniete'],
        kreator: ['rodzaj', 'wymaga', 'zamkniete'],
        sklep_pokojow: ['rodzaj', 'wymaga', 'zamkniete'],
    },
    tarcza: ['nazwa', 'pozycje', 'dobra'],
    cel: ['nazwa', 'opis', 'pokoj', 'swiat', 'apka', 'zalazek'],
    wiazka: ['id', 'od', 'do', 'kolor', 'wymaga'],
    film: ['id', 'yt', 'plik', 'gdy', 'przed', 'tytul'],
};

const r3 = (n) => Math.round(n * 1000) / 1000;
const jestObiektem = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Czyści surowy manifest pokoju → `{ ok: true, manifest, bledy: [] }` albo `{ ok: false, manifest: null, bledy }`. */
export function oczyscManifest(surowy) {
    const bledy = [];
    const blad = (gdzie, co) => { if (bledy.length < LIMITY.bledow) bledy.push(`${gdzie}: ${co}`); };

    const pola = (o, dozwolone, gdzie) => {
        for (const k of Object.keys(o)) if (!dozwolone.includes(k)) blad(gdzie, `nieznane pole „${k}”`);
    };
    const liczba = (v, gdzie, min, max, domyslna) => {
        if (v === undefined && domyslna !== undefined) return domyslna;
        if (typeof v !== 'number' || !Number.isFinite(v)) { blad(gdzie, 'ma być liczbą'); return min; }
        if (v < min || v > max) { blad(gdzie, `poza zakresem ${min}…${max} (jest ${v})`); return min; }
        return r3(v);
    };
    const tekst = (v, gdzie, max, domyslny) => {
        if (v === undefined && domyslny !== undefined) return domyslny;
        if (typeof v !== 'string') { blad(gdzie, 'ma być tekstem'); return ''; }
        const t = v.trim();
        if (t.length > max) { blad(gdzie, `za długi (${t.length} > ${max})`); return t.slice(0, max); }
        return t;
    };
    const id = (v, gdzie) => {
        if (typeof v !== 'string' || !ID.test(v)) { blad(gdzie, 'id: a–z, 0–9 i „-”, do 48 znaków'); return ''; }
        return v;
    };
    const kolor = (v, gdzie, pusty = false) => {
        if (pusty && (v === undefined || v === null)) return null;
        if (typeof v !== 'string' || !KOLOR.test(v)) { blad(gdzie, 'kolor w zapisie #rrggbb'); return null; }
        return v.toLowerCase();
    };
    const logiczna = (v, gdzie, domyslna) => {
        if (v === undefined) return domyslna;
        if (typeof v !== 'boolean') { blad(gdzie, 'ma być true albo false'); return domyslna; }
        return v;
    };
    const lista = (v, gdzie, max) => {
        if (v === undefined) return [];
        if (!Array.isArray(v)) { blad(gdzie, 'ma być listą'); return []; }
        if (v.length > max) { blad(gdzie, `najwyżej ${max} (jest ${v.length})`); return v.slice(0, max); }
        return v;
    };

    if (!jestObiektem(surowy)) return { ok: false, manifest: null, bledy: ['manifest: ma być obiektem JSON'] };
    const m = surowy;
    pola(m, POLA.manifest, 'manifest');
    if (m.format !== FORMAT) blad('format', `ma być „${FORMAT}”`);

    const czesc = (v, gdzie) => {
        if (jestObiektem(v)) return v;
        blad(gdzie, 'brak albo nie obiekt');
        return {};
    };
    const wy = czesc(m.wymiary, 'wymiary');
    pola(wy, POLA.wymiary, 'wymiary');
    const wymiary = {
        x: liczba(wy.x, 'wymiary.x', LIMITY.bokMin, LIMITY.bokMax),
        z: liczba(wy.z, 'wymiary.z', LIMITY.bokMin, LIMITY.bokMax),
        wys: liczba(wy.wys, 'wymiary.wys', LIMITY.wysMin, LIMITY.wysMax),
    };
    const pX = wymiary.x / 2, pZ = wymiary.z / 2;
    const wPokoju = (x, z, gdzie) => {
        if (Math.abs(x) > pX || Math.abs(z) > pZ) blad(gdzie, `poza pokojem (x ${x}, z ${z}; pokój ±${pX} × ±${pZ})`);
    };
    const pozycja = (v, gdzie) => {
        if (!Array.isArray(v) || v.length !== 3 || !v.every((n) => typeof n === 'number' && Number.isFinite(n))) {
            blad(gdzie, 'ma być [x, y, z]'); return [0, 0, 0];
        }
        const p = [r3(v[0]), r3(v[1]), r3(v[2])];
        wPokoju(p[0], p[2], gdzie);
        if (p[1] < 0 || p[1] > wymiary.wys) blad(gdzie, `wysokość y poza 0…${wymiary.wys} (jest ${p[1]})`);
        return p;
    };
    const ksztaltLubBryla = (o, gdzie) => {
        const bryla = o.bryla === undefined || o.bryla === null ? null : o.bryla;
        const ksztalt = o.ksztalt === undefined || o.ksztalt === null ? null : o.ksztalt;
        if ((bryla === null) === (ksztalt === null)) blad(gdzie, 'podaj dokładnie jedno: „bryla” albo „ksztalt”');
        if (bryla !== null && (typeof bryla !== 'string' || !BRYLA.test(bryla))) blad(`${gdzie}.bryla`, 'ma być skladnica:bryly/<id>/<plik>.glb');
        if (ksztalt !== null && !KSZTALTY.includes(ksztalt)) blad(`${gdzie}.ksztalt`, `jeden z: ${KSZTALTY.join(', ')}`);
        return { bryla: typeof bryla === 'string' ? bryla : null, ksztalt: ksztalt ?? null };
    };

    const wg = czesc(m.wyglad, 'wyglad');
    pola(wg, POLA.wyglad, 'wyglad');
    const wyglad = {
        podloga: kolor(wg.podloga, 'wyglad.podloga') ?? '#000000',
        sciany: kolor(wg.sciany, 'wyglad.sciany') ?? '#000000',
        sufit: kolor(wg.sufit, 'wyglad.sufit', true),
        tlo: kolor(wg.tlo, 'wyglad.tlo') ?? '#000000',
        mgla: liczba(wg.mgla, 'wyglad.mgla', 0, 1, 0),
    };

    const st = czesc(m.start, 'start');
    pola(st, POLA.start, 'start');
    const start = { x: liczba(st.x, 'start.x', -LIMITY.bokMax, LIMITY.bokMax), z: liczba(st.z, 'start.z', -LIMITY.bokMax, LIMITY.bokMax), obrot: liczba(st.obrot, 'start.obrot', -360, 360, 0) };
    wPokoju(start.x, start.z, 'start');

    const latarnia = (s, g, rodzaj) => {
        if (!logiczna(s.latarnia, `${g}.latarnia`, false)) return {};
        if (rodzaj !== 'punkt') { blad(`${g}.latarnia`, 'latarnią może być tylko światło „punkt”'); return {}; }
        return { latarnia: true };
    };
    const swiatla = lista(m.swiatla, 'swiatla', LIMITY.swiatel).map((s, i) => {
        const g = `swiatla[${i}]`;
        if (!jestObiektem(s)) { blad(g, 'ma być obiektem'); return null; }
        pola(s, POLA.swiatlo, g);
        const rodzaj = RODZAJE_SWIATLA.includes(s.rodzaj) ? s.rodzaj : (blad(`${g}.rodzaj`, `jeden z: ${RODZAJE_SWIATLA.join(', ')}`), 'otoczenie');
        const potrzebujePoz = rodzaj === 'punkt' || rodzaj === 'kierunkowe';
        if (!potrzebujePoz && s.poz !== undefined && s.poz !== null) blad(`${g}.poz`, `światło „${rodzaj}” nie ma pozycji`);
        if (rodzaj !== 'punkt' && s.zasieg !== undefined && s.zasieg !== null) blad(`${g}.zasieg`, 'zasięg ma tylko światło „punkt”');
        return {
            id: id(s.id, `${g}.id`), rodzaj, kolor: kolor(s.kolor, `${g}.kolor`) ?? '#ffffff',
            moc: liczba(s.moc, `${g}.moc`, 0, LIMITY.mocMax),
            poz: potrzebujePoz ? pozycja(s.poz, `${g}.poz`) : null,
            zasieg: rodzaj === 'punkt' ? liczba(s.zasieg, `${g}.zasieg`, 0, LIMITY.zasiegMax, 0) : null,
            ...latarnia(s, g, rodzaj),
        };
    }).filter((s) => s !== null);

    /** `daje` (jedna flaga) — puste znika. */
    const daje = (v, g) => (v === undefined || v === null ? {} : { daje: id(v, g) });
    /** `wymaga` (flagi, bez powtórzeń) i `zamkniete` (co gracz usłyszy przy zamkniętym) — puste znikają. */
    const warunki = (v, g) => {
        const w = {};
        if (v.wymaga !== undefined && v.wymaga !== null) {
            const l = lista(v.wymaga, `${g}.wymaga`, LIMITY.wymaga).map((f, i) => id(f, `${g}.wymaga[${i}]`));
            if (new Set(l).size !== l.length) blad(`${g}.wymaga`, 'flaga powtórzona');
            if (l.length) w.wymaga = l;
        }
        if (v.zamkniete !== undefined && v.zamkniete !== null) {
            const t = tekst(v.zamkniete, `${g}.zamkniete`, LIMITY.tekst);
            if (t) w.zamkniete = t;
            if (!w.wymaga) blad(`${g}.zamkniete`, 'tekst zamknięcia bez „wymaga” nigdy się nie pokaże');
        }
        return w;
    };
    const akcja = (v, g) => {
        if (v === undefined || v === null) return null;
        if (!jestObiektem(v)) { blad(g, 'ma być obiektem'); return null; }
        const rodzaj = v.rodzaj;
        const wspolne = () => ({ ...warunki(v, g), ...daje(v.daje, `${g}.daje`) });
        if (rodzaj === 'dialog') { pola(v, POLA.akcja.dialog, g); return { rodzaj, dialog: id(v.dialog, `${g}.dialog`), ...wspolne() }; }
        if (rodzaj === 'opis') { pola(v, POLA.akcja.opis, g); return { rodzaj, tekst: tekst(v.tekst, `${g}.tekst`, LIMITY.tekst), ...wspolne() }; }
        if (rodzaj === 'przejscie') {
            pola(v, POLA.akcja.przejscie, g);
            return { rodzaj, pokoj: id(v.pokoj, `${g}.pokoj`), swiat: v.swiat === undefined || v.swiat === null ? null : id(v.swiat, `${g}.swiat`), ...warunki(v, g) };
        }
        if (rodzaj === 'wskazowka') {
            pola(v, POLA.akcja.wskazowka, g);
            const obraz = v.obraz === undefined || v.obraz === null ? null : v.obraz;
            if (obraz !== null && (typeof obraz !== 'string' || !OBRAZ.test(obraz))) blad(`${g}.obraz`, 'ma być obrazy/<nazwa>.png|jpg|webp (katalog świata)');
            const t = tekst(v.tekst, `${g}.tekst`, LIMITY.tekst);
            if (!t) blad(`${g}.tekst`, 'wskazówka musi mieć tekst');
            return { rodzaj, tytul: tekst(v.tytul, `${g}.tytul`, LIMITY.nazwa, ''), tekst: t, obraz: typeof obraz === 'string' ? obraz : null, ...wspolne() };
        }
        if (rodzaj === 'zagadka') {
            pola(v, POLA.akcja.zagadka, g);
            const pytanie = tekst(v.pytanie, `${g}.pytanie`, LIMITY.tekst);
            if (!pytanie) blad(`${g}.pytanie`, 'zagadka musi mieć pytanie');
            if (!Array.isArray(v.odpowiedzi) || !v.odpowiedzi.length) blad(`${g}.odpowiedzi`, 'lista z co najmniej jedną odpowiedzią');
            const odp = Array.isArray(v.odpowiedzi) ? lista(v.odpowiedzi, `${g}.odpowiedzi`, LIMITY.odpowiedzi).map((o, i) => tekst(o, `${g}.odpowiedzi[${i}]`, LIMITY.odpowiedz)) : [];
            if (odp.some((o) => !naOdpowiedz(o))) blad(`${g}.odpowiedzi`, 'pusta odpowiedź');
            const w = wspolne();
            if (!w.daje) blad(`${g}.daje`, 'zagadka musi coś dawać (flagę), inaczej nic nie otwiera');
            return { rodzaj, pytanie, odpowiedzi: odp, podpowiedz: tekst(v.podpowiedz, `${g}.podpowiedz`, LIMITY.tekst, ''), po: tekst(v.po, `${g}.po`, LIMITY.tekst, ''), ...w };
        }
        if (rodzaj === 'pokretlo') {
            // 🔁 obracana rzecz (§5): klik = następna pozycja; flaga `daje` jest tylko w pozycji `dobra` i znika po obróceniu dalej
            pola(v, POLA.akcja.pokretlo, g);
            const poz = Array.isArray(v.pozycje) ? v.pozycje : [];
            if (poz.length < 2 || poz.length > LIMITY.pozycjiMax) blad(`${g}.pozycje`, `lista od 2 do ${LIMITY.pozycjiMax} nazw położeń`);
            const pozycje = poz.slice(0, LIMITY.pozycjiMax).map((p, i) => tekst(p, `${g}.pozycje[${i}]`, LIMITY.nazwa));
            if (pozycje.some((p) => !p)) blad(`${g}.pozycje`, 'pusta nazwa położenia');
            const indeks = (x, pole, dom) => {
                if (x === undefined || x === null) return dom;
                if (!Number.isInteger(x) || x < 0 || x >= Math.max(pozycje.length, 1)) { blad(`${g}.${pole}`, `numer położenia od 0 do ${Math.max(pozycje.length - 1, 0)}`); return dom; }
                return x;
            };
            const dobra = indeks(v.dobra, 'dobra', 0), start = indeks(v.start, 'start', 0);
            if (v.dobra === undefined || v.dobra === null) blad(`${g}.dobra`, 'pokrętło musi mieć dobre położenie');
            else if (dobra === start) blad(`${g}.start`, 'pokrętło zaczyna w dobrym położeniu — nie ma czego ustawiać');
            const w = wspolne();
            if (!w.daje) blad(`${g}.daje`, 'pokrętło musi coś dawać (flagę), inaczej nic nie otwiera');
            return { rodzaj, pozycje, dobra, start, po: tekst(v.po, `${g}.po`, LIMITY.tekst, ''), ...w };
        }
        if (rodzaj === 'kurs') {
          pola(v, POLA.akcja.kurs, g);
          const surowe = Array.isArray(v.tarcze) ? v.tarcze : [];
          if (surowe.length < 1 || surowe.length > LIMITY.tarczMax) blad(`${g}.tarcze`, `lista od 1 do ${LIMITY.tarczMax} tarcz`);
          const tarcze = surowe.slice(0, LIMITY.tarczMax).map((t, i) => {
            const gt = `${g}.tarcze[${i}]`;
            if (!jestObiektem(t)) { blad(gt, 'ma być obiektem {nazwa, pozycje, dobra}'); return { nazwa: '', pozycje: [], dobra: 0 }; }
            pola(t, POLA.tarcza, gt);
            const nazwa = tekst(t.nazwa, `${gt}.nazwa`, LIMITY.nazwa);
            if (!nazwa) blad(`${gt}.nazwa`, 'tarcza musi mieć nazwę');
            const poz = Array.isArray(t.pozycje) ? t.pozycje : [];
            if (poz.length < 2 || poz.length > LIMITY.pozycjiMax) blad(`${gt}.pozycje`, `lista od 2 do ${LIMITY.pozycjiMax} nazw położeń`);
            const pozycje = poz.slice(0, LIMITY.pozycjiMax).map((p, j) => tekst(p, `${gt}.pozycje[${j}]`, LIMITY.nazwa));
            if (pozycje.some((p) => !p)) blad(`${gt}.pozycje`, 'pusta nazwa położenia');
            let dobra = 0;
            if (!Number.isInteger(t.dobra) || t.dobra < 0 || t.dobra >= Math.max(pozycje.length, 1)) blad(`${gt}.dobra`, `numer położenia od 0 do ${Math.max(pozycje.length - 1, 0)}`);
            else dobra = t.dobra;
            return { nazwa, pozycje, dobra };
          });
          if (tarcze.length && tarcze.every((t) => t.dobra === 0)) blad(`${g}.tarcze`, 'kurs zaczyna już ustawiony (każda tarcza startuje z położenia 0) — nie ma czego ustawiać');
          const w = wspolne();
          if (!w.daje) blad(`${g}.daje`, 'kurs musi coś dawać (flagę), inaczej nic nie otwiera');
          return { rodzaj, tarcze, po: tekst(v.po, `${g}.po`, LIMITY.tekst, ''), ...w };
        }
      if (rodzaj === 'receptura') {
        pola(v, POLA.akcja.receptura, g);
        const skl = Array.isArray(v.skladniki) ? v.skladniki : [];
        if (skl.length < 3 || skl.length > LIMITY.skladnikowMax) blad(`${g}.skladniki`, `lista od 3 do ${LIMITY.skladnikowMax} składników`);
        const skladniki = skl.slice(0, LIMITY.skladnikowMax).map((s, i) => tekst(s, `${g}.skladniki[${i}]`, LIMITY.nazwa));
        if (skladniki.some((s) => !s)) blad(`${g}.skladniki`, 'pusta nazwa składnika');
        else if (new Set(skladniki.map(naOdpowiedz)).size !== skladniki.length) blad(`${g}.skladniki`, 'składnik powtórzony');
        const kol = Array.isArray(v.kolejnosc) ? v.kolejnosc : [];
        if (kol.length < 2 || kol.length > LIMITY.kolejnoscMax) blad(`${g}.kolejnosc`, `lista od 2 do ${LIMITY.kolejnoscMax} numerów składników`);
        const kolejnosc = kol.slice(0, LIMITY.kolejnoscMax).map((k, i) => {
          if (!Number.isInteger(k) || (k) < 0 || (k) >= Math.max(skladniki.length, 1)) { blad(`${g}.kolejnosc[${i}]`, `numer składnika od 0 do ${Math.max(skladniki.length - 1, 0)}`); return 0; }
          return k;
        });
        const w = wspolne();
        if (!w.daje) blad(`${g}.daje`, 'receptura musi coś dawać (flagę), inaczej nic nie otwiera');
        return { rodzaj, skladniki, kolejnosc, po: tekst(v.po, `${g}.po`, LIMITY.tekst, ''), ...w };
      }
        if (rodzaj === 'znicz') {
          pola(v, POLA.akcja.znicz, g);
          const grupa = id(v.grupa, `${g}.grupa`);
          let kolejnosc = 1;
          if (!Number.isInteger(v.kolejnosc) || (v.kolejnosc) < 1 || (v.kolejnosc) > LIMITY.zniczyMax) blad(`${g}.kolejnosc`, `numer od 1 do ${LIMITY.zniczyMax}`);
          else kolejnosc = v.kolejnosc;
          return { rodzaj, grupa, kolejnosc, po: tekst(v.po, `${g}.po`, LIMITY.tekst, ''), ...wspolne() };
        }
        if (rodzaj === 'brama') {
          pola(v, POLA.akcja.brama, g);
          const lista = Array.isArray(v.cele) ? v.cele : [];
          if (!Array.isArray(v.cele) || lista.length < LIMITY.celowBramyMin || lista.length > LIMITY.celowBramyMax) blad(`${g}.cele`, `lista ${LIMITY.celowBramyMin}–${LIMITY.celowBramyMax} celów {nazwa, opis, pokoj|apka|zalazek}`);
          const cele = [];
          lista.slice(0, LIMITY.celowBramyMax).forEach((c, i) => {
            const gc = `${g}.cele[${i}]`;
            if (!jestObiektem(c)) { blad(gc, 'ma być obiektem {nazwa, opis, pokoj|apka|zalazek}'); return; }
            pola(c, POLA.cel, gc);
            const nazwa = tekst(c.nazwa, `${gc}.nazwa`, LIMITY.nazwa);
            if (!nazwa) blad(`${gc}.nazwa`, 'cel bramy musi mieć nazwę');
            const opis = tekst(c.opis, `${gc}.opis`, LIMITY.tekst, '');
            const rodzaje = ['pokoj', 'apka', 'zalazek'].filter((k) => c[k] !== undefined && c[k] !== null);
            if (rodzaje.length !== 1) { blad(gc, 'cel ma dokładnie jedno z: pokoj (+ swiat), apka, zalazek'); return; }
            if (c.swiat !== undefined && c.swiat !== null && rodzaje[0] !== 'pokoj') blad(`${gc}.swiat`, 'swiat tylko przy pokoj');
            if (rodzaje[0] === 'pokoj') cele.push({ nazwa, opis, pokoj: id(c.pokoj, `${gc}.pokoj`), swiat: c.swiat === undefined || c.swiat === null ? null : id(c.swiat, `${gc}.swiat`) });
            else if (rodzaje[0] === 'apka') cele.push({ nazwa, opis, apka: id(c.apka, `${gc}.apka`) });
            else {
              const z = tekst(c.zalazek, `${gc}.zalazek`, LIMITY.tekst);
              if (!z) blad(`${gc}.zalazek`, 'zalążek musi mieć tekst');
              cele.push({ nazwa, opis, zalazek: z });
            }
          });
          const w = warunki(v, g);
          return { rodzaj, tytul: tekst(v.tytul, `${g}.tytul`, LIMITY.nazwa, ''), cele, ...(v.ukonczenie === undefined || v.ukonczenie === null ? {} : { ukonczenie: id(v.ukonczenie, `${g}.ukonczenie`) }), ...w };
        }
        if (rodzaj === 'stworz_ze_slowa') {
          pola(v, POLA.akcja.stworz_ze_slowa, g);
          return { rodzaj, miejsce: pozycja(v.miejsce, `${g}.miejsce`), wysokosc: liczba(v.wysokosc, `${g}.wysokosc`, 0.2, 3, 0.9), po: tekst(v.po, `${g}.po`, LIMITY.tekst, ''), ...warunki(v, g) };
        }
        // 🎲 Kreator Pokojów (Mini Katedra v3): karta generatora i pokojów gracza — sama gra, bez pól i bez flag
        if (rodzaj === 'kreator') { pola(v, POLA.akcja.kreator, g); return { rodzaj, ...warunki(v, g) }; }
        // 🛒 Mini-Sklep Pokojów (Opcja B w grze): bez pól — bliźniak `manifest.ts`
        if (rodzaj === 'sklep_pokojow') { pola(v, POLA.akcja.sklep_pokojow, g); return { rodzaj, ...warunki(v, g) }; }
        blad(`${g}.rodzaj`, `jeden z: ${RODZAJE_AKCJI.join(', ')}`);
        return null;
    };

    const obiekty = lista(m.obiekty, 'obiekty', LIMITY.obiektow).map((o, i) => {
        const g = `obiekty[${i}]`;
        if (!jestObiektem(o)) { blad(g, 'ma być obiektem'); return null; }
        pola(o, POLA.obiekt, g);
        const kb = ksztaltLubBryla(o, g);
        return {
            id: id(o.id, `${g}.id`), nazwa: tekst(o.nazwa, `${g}.nazwa`, LIMITY.nazwa, ''), ...kb,
            kolor: kolor(o.kolor, `${g}.kolor`, true), poz: pozycja(o.poz, `${g}.poz`),
            obrot: liczba(o.obrot, `${g}.obrot`, -360, 360, 0), wysokosc: liczba(o.wysokosc, `${g}.wysokosc`, 0.05, wymiary.wys),
            kolizja: logiczna(o.kolizja, `${g}.kolizja`, true), akcja: akcja(o.akcja, `${g}.akcja`),
            ...(o.znikaPo === undefined || o.znikaPo === null ? {} : { znikaPo: id(o.znikaPo, `${g}.znikaPo`) }),
        };
    }).filter((o) => o !== null);

    const skarby = lista(m.skarby, 'skarby', LIMITY.skarbow).map((s, i) => {
        const g = `skarby[${i}]`;
        if (!jestObiektem(s)) { blad(g, 'ma być obiektem'); return null; }
        pola(s, POLA.skarb, g);
        const kb = ksztaltLubBryla(s, g);
        const nazwa = tekst(s.nazwa, `${g}.nazwa`, LIMITY.nazwa);
        if (!nazwa) blad(`${g}.nazwa`, 'skarb musi mieć nazwę');
        return {
            id: id(s.id, `${g}.id`), nazwa, ...kb, kolor: kolor(s.kolor, `${g}.kolor`, true),
            poz: pozycja(s.poz, `${g}.poz`), wysokosc: liczba(s.wysokosc, `${g}.wysokosc`, 0.05, wymiary.wys),
            ukryty: logiczna(s.ukryty, `${g}.ukryty`, false), podpowiedz: tekst(s.podpowiedz, `${g}.podpowiedz`, LIMITY.tekst, ''),
            ...daje(s.daje, `${g}.daje`),
        };
    }).filter((s) => s !== null);

    // 🔆 wiązki światła (Latarnia, pokój 5): odcinek świeci, gdy gracz ma wszystkie flagi `wymaga`; nic nie daje
    const wiazki = lista(m.wiazki, 'wiazki', LIMITY.wiazek).map((v, i) => {
        const g = `wiazki[${i}]`;
        if (!jestObiektem(v)) { blad(g, 'ma być obiektem {id, od, do, kolor, wymaga}'); return null; }
        pola(v, POLA.wiazka, g);
        const od = pozycja(v.od, `${g}.od`), d = pozycja(v.do, `${g}.do`);
        if (od.every((x, k) => x === d[k])) blad(g, 'wiązka zaczyna się i kończy w tym samym punkcie');
        const w = warunki(v, g);
        return { id: id(v.id, `${g}.id`), od, do: d, kolor: kolor(v.kolor, `${g}.kolor`, true) ?? '#ffd27a', ...(w.wymaga ? { wymaga: w.wymaga } : {}) };
    }).filter((w) => w !== null);


    // 🎬 sceny: film z YouTube (`yt`) albo klip z lekkiego katalogu gry (`plik`); rusza raz na świat — przy wejściu,
    // po fladze `gdy` albo tuż PRZED akcją obiektu `przed` (akcja rusza po filmie albo po „Pomiń”)
    const zAkcja = new Set(obiekty.filter((o) => o.akcja).map((o) => o.id));
    const filmy = lista(m.filmy, 'filmy', LIMITY.filmow).map((v, i) => {
        const g = `filmy[${i}]`;
        if (!jestObiektem(v)) { blad(g, 'ma być obiektem {id, yt|plik, gdy|przed, tytul}'); return null; }
        pola(v, POLA.film, g);
        const zrodlo = {};
        if ((v.yt === undefined) === (v.plik === undefined)) blad(g, 'film ma mieć dokładnie jedno źródło: yt albo plik');
        else if (v.yt !== undefined) {
            const yt = naYoutube(v.yt);
            if (!yt) blad(`${g}.yt`, 'ma być 11-znakowym ID filmu YouTube albo linkiem do filmu');
            zrodlo.yt = yt ?? '';
        } else {
            if (typeof v.plik !== 'string' || !PLIK_FILMU.test(v.plik)) blad(`${g}.plik`, 'ma być katalog:filmy/<nazwa>.mp4 (klip z lekkiego katalogu gry)');
            zrodlo.plik = typeof v.plik === 'string' ? v.plik : '';
        }
        const kiedy = {};
        if ((v.gdy === undefined) === (v.przed === undefined)) blad(g, 'film ma mieć dokładnie jeden wyzwalacz: gdy albo przed');
        else if (v.gdy !== undefined) kiedy.gdy = v.gdy === 'wejscie' ? 'wejscie' : id(v.gdy, `${g}.gdy`);
        else {
            kiedy.przed = id(v.przed, `${g}.przed`);
            if (kiedy.przed && !zAkcja.has(kiedy.przed)) blad(`${g}.przed`, `„${kiedy.przed}” nie jest obiektem z akcją w tym pokoju`);
        }
        return { id: id(v.id, `${g}.id`), ...zrodlo, ...kiedy, tytul: tekst(v.tytul, `${g}.tytul`, LIMITY.nazwa, '') };
    }).filter((f) => f !== null);
    let spotify = null;
    if (m.spotify !== undefined && m.spotify !== null) {
        spotify = naSpotify(m.spotify);
        if (!spotify) blad('spotify', 'ma być linkiem https://open.spotify.com/(track|album|playlist)/<id> albo null');
    }

    // 🕯️ znicze (Sala Portalu, pokój 7): w grupie numery 1..n bez dziur (2 ≤ n ≤ 8); flagę daje TYLKO ostatni
    const grupyZniczy = new Map();
    for (const o of obiekty) if (o.akcja?.rodzaj === 'znicz') { const l = grupyZniczy.get(o.akcja.grupa) ?? []; l.push(o.akcja); grupyZniczy.set(o.akcja.grupa, l); }
    for (const [nazwa, l] of grupyZniczy) {
      const g = `znicze „${nazwa}”`;
      const nr = l.map((a) => a.kolejnosc).sort((a, b) => a - b);
      if (l.length < 2) blad(g, 'grupa ma mieć co najmniej 2 znicze');
      if (nr.some((n, i) => n !== i + 1)) blad(g, `numery mają iść od 1 do ${l.length} bez dziur i powtórzeń`);
      const ostatni = l.find((a) => a.kolejnosc === l.length);
      if (ostatni && !ostatni.daje) blad(g, 'ostatni znicz musi coś dawać (flagę), inaczej nic nie otwiera');
      if (l.some((a) => a.kolejnosc !== l.length && a.daje)) blad(g, 'flagę daje tylko ostatni znicz grupy');
    }

    const powtorzone = (ids, gdzie) => {
        const widziane = new Set();
        for (const x of ids) { if (x && widziane.has(x)) blad(gdzie, `id „${x}” powtórzone`); widziane.add(x); }
    };
    powtorzone(swiatla.map((s) => s.id), 'swiatla');
    powtorzone(wiazki.map((w) => w.id), 'wiazki');
    powtorzone(filmy.map((f) => f.id), 'filmy');
    powtorzone([...obiekty.map((o) => o.id), ...skarby.map((s) => s.id)], 'obiekty+skarby');

    let muzyka = null;
    if (m.muzyka !== undefined && m.muzyka !== null) {
        if (!jestObiektem(m.muzyka)) blad('muzyka', 'ma być obiektem albo null');
        else {
            pola(m.muzyka, POLA.muzyka, 'muzyka');
            const plik = typeof m.muzyka.plik === 'string' ? m.muzyka.plik : '';
            if (!MUZYKA.test(plik) || plik.includes('..')) blad('muzyka.plik', 'ma być muzyka:<ścieżka w bibliotece muzyki>.mp3|ogg|wav|m4a, bez „..”');
            muzyka = { plik, glosnosc: liczba(m.muzyka.glosnosc, 'muzyka.glosnosc', 0, 1, 0.5) };
        }
    }

    const material = (v, gdzie, domyslny) => {
        if (v === undefined) return domyslny;
        if (!MATERIALY.includes(v)) { blad(gdzie, `jeden z: ${MATERIALY.join(', ')}`); return domyslny; }
        return v;
    };
    let motyw;
    if (m.motyw !== undefined && m.motyw !== null) {
        if (!jestObiektem(m.motyw)) blad('motyw', 'ma być obiektem albo null');
        else {
            const mo = m.motyw;
            pola(mo, POLA.motyw, 'motyw');
            const cokol = mo.cokol === undefined || mo.cokol === null ? null : material(mo.cokol, 'motyw.cokol', 'kamien');
            if (cokol === null && mo.cokolWys !== undefined && mo.cokolWys !== 0) blad('motyw.cokolWys', 'wysokość cokołu bez „cokol” nic nie zmienia');
            motyw = {
                podloga: material(mo.podloga, 'motyw.podloga', 'gladka'), sciany: material(mo.sciany, 'motyw.sciany', 'gladka'),
                cokol, cokolWys: cokol === null ? 0 : liczba(mo.cokolWys, 'motyw.cokolWys', 0.2, wymiary.wys - 0.2, Math.min(1.2, wymiary.wys / 3)),
                belki: logiczna(mo.belki, 'motyw.belki', false), cienie: logiczna(mo.cienie, 'motyw.cienie', false),
                ekspozycja: liczba(mo.ekspozycja, 'motyw.ekspozycja', LIMITY.ekspozycjaMin, LIMITY.ekspozycjaMax, 1),
            };
            const snieg = liczba(mo.snieg, 'motyw.snieg', 0, 1, 0);
            if (snieg > 0) motyw.snieg = snieg;
        }
    }

    const manifest = {
        format: FORMAT, id: id(m.id, 'id'), swiat: id(m.swiat, 'swiat'), nazwa: tekst(m.nazwa, 'nazwa', LIMITY.nazwa),
        wersja: Number.isInteger(m.wersja) ? liczba(m.wersja, 'wersja', 1, LIMITY.wersjaMax) : (blad('wersja', 'liczba całkowita od 1'), 1),
        wymiary, wyglad, start, swiatla, obiekty, skarby, muzyka,
        autor_zmiany: m.autor_zmiany === undefined || m.autor_zmiany === null ? null : tekst(m.autor_zmiany, 'autor_zmiany', LIMITY.nazwa),
        ...(motyw ? { motyw } : {}),
        ...(wiazki.length ? { wiazki } : {}),
        ...(spotify ? { spotify } : {}),
        ...(filmy.length ? { filmy } : {}),
    };
    if (!manifest.nazwa && !bledy.some((b) => b.startsWith('nazwa'))) blad('nazwa', 'pokój musi mieć nazwę');
    return bledy.length ? { ok: false, manifest: null, bledy } : { ok: true, manifest, bledy: [] };
}

/**
 * 🗝️ Czy łańcuch zagadek świata da się przejść (§3). Czysta: `pokoje` = Map(id → kanoniczny manifest) jednego świata,
 * `start` = pokój startowy. Gracz zaczyna bez flag; zdobywa je z akcji, których `wymaga` już ma (`daje`), i ze skarbów
 * w pokojach, do których doszedł (skarb ukryty też się odsłania). Przejścia do innych światów nie liczą się tutaj.
 * Wynik: `problemy` = akcje, których warunków NIE DA się spełnić (zagadka bez wyjścia), `nieosiagalne` = pokoje,
 * do których się nie dojdzie (uwaga, nie błąd — pokój może czekać na swoje drzwi).
 * `wejscia` = pokoje tego świata, do których prowadzą drzwi z INNEGO świata (Ładownia One Jo-Puso za włazem Komnaty
 * TeOgochi): gracz staje w nich bez flag tego świata, więc liczą się jak drugi start.
 */
export function sprawdzLancuch({ start, pokoje, wejscia = [] }) {
    const flagi = new Set(), osiagalne = new Set([start, ...wejscia].filter((p) => pokoje.has(p)));
    for (let zmiana = true; zmiana;) {
        zmiana = false;
        const dodaj = (zbior, x) => { if (x && !zbior.has(x)) { zbior.add(x); zmiana = true; } };
        for (const id of [...osiagalne]) {
            const m = pokoje.get(id);
            for (const s of m.skarby) dodaj(flagi, s.daje);
            for (const o of m.obiekty) {
                const a = o.akcja;
                if (!a || !(a.wymaga ?? []).every((f) => flagi.has(f))) continue;
                dodaj(flagi, a.daje);
                if (a.rodzaj === 'przejscie' && (a.swiat ?? m.swiat) === m.swiat && pokoje.has(a.pokoj)) dodaj(osiagalne, a.pokoj);
                // 🌀 brama: każdy cel-pokój to przejście (apka i zalążek wychodzą poza świat)
                if (a.rodzaj === 'brama') for (const c of a.cele) if (c.pokoj && (c.swiat ?? m.swiat) === m.swiat && pokoje.has(c.pokoj)) dodaj(osiagalne, c.pokoj);
            }
        }
    }
    const dawane = new Set([...pokoje.values()].flatMap((m) => [...m.skarby.map((s) => s.daje), ...m.obiekty.map((o) => o.akcja?.daje)]).filter(Boolean));
    const problemy = [];
    for (const [id, m] of pokoje) for (const o of m.obiekty) {
        const brak = (o.akcja?.wymaga ?? []).filter((f) => !flagi.has(f));
        if (!brak.length) continue;
        const nigdzie = brak.filter((f) => !dawane.has(f));
        problemy.push(`${id}/${o.id}: wymaga ${brak.map((f) => `„${f}”`).join(', ')}, a tego nie da się zdobyć${nigdzie.length ? ` (${nigdzie.map((f) => `„${f}”`).join(', ')} nic nie daje)` : ' (daje to coś, do czego gracz nie dojdzie)'}`);
    }
    // 🔁 flagę pokrętła obrót zabiera — gdyby dawało ją też coś innego, gracz traciłby ją obracając gałkę
    const zPokretla = new Map();
    for (const [id, m] of pokoje) for (const o of m.obiekty) if (o.akcja?.rodzaj === 'pokretlo') {
        if (zPokretla.has(o.akcja.daje)) problemy.push(`${id}/${o.id}: flagę „${o.akcja.daje}” daje już pokrętło ${zPokretla.get(o.akcja.daje)}`);
        else zPokretla.set(o.akcja.daje, `${id}/${o.id}`);
    }
    for (const [id, m] of pokoje) {
        for (const o of m.obiekty) if (o.akcja?.daje && o.akcja.rodzaj !== 'pokretlo' && zPokretla.has(o.akcja.daje)) problemy.push(`${id}/${o.id}: daje „${o.akcja.daje}”, a tę flagę zabiera obrót pokrętła ${zPokretla.get(o.akcja.daje)}`);
        for (const s of m.skarby) if (s.daje && zPokretla.has(s.daje)) problemy.push(`${id}/${s.id}: daje „${s.daje}”, a tę flagę zabiera obrót pokrętła ${zPokretla.get(s.daje)}`);
    }
    // 🔆 wiązka z flagą, której nie da się zdobyć, nigdy nie zaświeci (zwykle literówka albo lustro bez `daje`)
    for (const [id, m] of pokoje) for (const w of m.wiazki ?? []) {
        const brak = (w.wymaga ?? []).filter((f) => !flagi.has(f));
        if (brak.length) problemy.push(`${id}/wiązka ${w.id}: świeci po ${brak.map((f) => `„${f}”`).join(', ')}, a tego nie da się zdobyć — nigdy nie zaświeci`);
    }
    // `znikaPo` flagą, której nic nie daje = rzecz nigdy nie zniknie (zwykle literówka w nazwie flagi)
    for (const [id, m] of pokoje) for (const o of m.obiekty) {
        if (o.znikaPo && !dawane.has(o.znikaPo)) problemy.push(`${id}/${o.id}: znika po „${o.znikaPo}”, a tej flagi nic w świecie nie daje`);
    }
    // 🎬 scena na flagę, której nie da się zdobyć, nigdy nie ruszy
    for (const [id, m] of pokoje) for (const f of m.filmy ?? []) {
        if (f.gdy && f.gdy !== 'wejscie' && !flagi.has(f.gdy)) problemy.push(`${id}/film ${f.id}: rusza po „${f.gdy}”, a tego nie da się zdobyć — nigdy nie ruszy`);
    }
    return { flagi: [...flagi].sort(), osiagalne: [...osiagalne].sort(), nieosiagalne: [...pokoje.keys()].filter((id) => !osiagalne.has(id)).sort(), problemy };
}

export default { FORMAT, LIMITY, KSZTALTY, MATERIALY, RODZAJE_SWIATLA, RODZAJE_AKCJI, BRYLA, MUZYKA, OBRAZ, PLIK_FILMU, POLA, naOdpowiedz, naSpotify, naYoutube, oczyscManifest, sprawdzLancuch };
