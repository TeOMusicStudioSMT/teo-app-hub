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
    nazwa: 60, tekst: 400, bledow: 20, wersjaMax: 1_000_000,
});
export const KSZTALTY = Object.freeze(['skrzynia', 'beczka', 'stol', 'lawa', 'lada', 'kolumna', 'kula', 'plyta']);
export const RODZAJE_SWIATLA = Object.freeze(['otoczenie', 'polkula', 'punkt', 'kierunkowe']);
export const RODZAJE_AKCJI = Object.freeze(['dialog', 'opis', 'przejscie']);

const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const KOLOR = /^#[0-9a-fA-F]{6}$/;
export const BRYLA = /^skladnica:bryly\/[a-z0-9][a-z0-9-]{0,47}\/[A-Za-z0-9 _.()-]{1,100}\.glb$/;
export const MUZYKA = /^muzyka:[^\\:*?"<>|]{1,300}\.(mp3|ogg|wav|m4a)$/i;

export const POLA = {
    manifest: ['format', 'id', 'swiat', 'nazwa', 'wersja', 'wymiary', 'wyglad', 'start', 'swiatla', 'obiekty', 'skarby', 'muzyka', 'autor_zmiany'],
    wymiary: ['x', 'z', 'wys'],
    wyglad: ['podloga', 'sciany', 'sufit', 'tlo', 'mgla'],
    start: ['x', 'z', 'obrot'],
    swiatlo: ['id', 'rodzaj', 'kolor', 'moc', 'poz', 'zasieg'],
    obiekt: ['id', 'nazwa', 'bryla', 'ksztalt', 'kolor', 'poz', 'obrot', 'wysokosc', 'kolizja', 'akcja'],
    skarb: ['id', 'nazwa', 'bryla', 'ksztalt', 'kolor', 'poz', 'wysokosc', 'ukryty', 'podpowiedz'],
    muzyka: ['plik', 'glosnosc'],
    akcja: { dialog: ['rodzaj', 'dialog'], opis: ['rodzaj', 'tekst'], przejscie: ['rodzaj', 'pokoj', 'swiat'] },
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
        };
    }).filter((s) => s !== null);

    const akcja = (v, g) => {
        if (v === undefined || v === null) return null;
        if (!jestObiektem(v)) { blad(g, 'ma być obiektem'); return null; }
        const rodzaj = v.rodzaj;
        if (rodzaj === 'dialog') { pola(v, POLA.akcja.dialog, g); return { rodzaj, dialog: id(v.dialog, `${g}.dialog`) }; }
        if (rodzaj === 'opis') { pola(v, POLA.akcja.opis, g); return { rodzaj, tekst: tekst(v.tekst, `${g}.tekst`, LIMITY.tekst) }; }
        if (rodzaj === 'przejscie') {
            pola(v, POLA.akcja.przejscie, g);
            return { rodzaj, pokoj: id(v.pokoj, `${g}.pokoj`), swiat: v.swiat === undefined || v.swiat === null ? null : id(v.swiat, `${g}.swiat`) };
        }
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
        };
    }).filter((s) => s !== null);

    const powtorzone = (ids, gdzie) => {
        const widziane = new Set();
        for (const x of ids) { if (x && widziane.has(x)) blad(gdzie, `id „${x}” powtórzone`); widziane.add(x); }
    };
    powtorzone(swiatla.map((s) => s.id), 'swiatla');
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

    const manifest = {
        format: FORMAT, id: id(m.id, 'id'), swiat: id(m.swiat, 'swiat'), nazwa: tekst(m.nazwa, 'nazwa', LIMITY.nazwa),
        wersja: Number.isInteger(m.wersja) ? liczba(m.wersja, 'wersja', 1, LIMITY.wersjaMax) : (blad('wersja', 'liczba całkowita od 1'), 1),
        wymiary, wyglad, start, swiatla, obiekty, skarby, muzyka,
        autor_zmiany: m.autor_zmiany === undefined || m.autor_zmiany === null ? null : tekst(m.autor_zmiany, 'autor_zmiany', LIMITY.nazwa),
    };
    if (!manifest.nazwa && !bledy.some((b) => b.startsWith('nazwa'))) blad('nazwa', 'pokój musi mieć nazwę');
    return bledy.length ? { ok: false, manifest: null, bledy } : { ok: true, manifest, bledy: [] };
}

export default { FORMAT, LIMITY, KSZTALTY, RODZAJE_SWIATLA, RODZAJE_AKCJI, BRYLA, MUZYKA, POLA, oczyscManifest };
