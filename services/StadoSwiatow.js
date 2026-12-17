/**
 * 🌍🐑 Stado Światów v0 — TeOgochi upiększa pokoje Światów Katedry (docs/designs/swiaty-katedry.md §2, krok 5b).
 *
 * Kształt `utworzWarsztat` (WarsztatStada.js): propozycja → 📥 Izba zgód (źródło `swiaty`) → ✓ Suwerena → zapis.
 * ⚠️ ZAPIS MA JEDNĄ DROGĘ: ✓ woła `PokojeSwiatow.zapisz` z `bazaWersji` propozycji — historia, `dist`, dziennik i szyna
 *    dzieją się tam. Tu nie ma drugiego zapisu pokoju.
 * ⚠️ ZMIANA TYLKO DODAJE: `{dodaj: {obiekty ≤ 3, swiatla ≤ 2}, uzasadnienie}`. Nic istniejącego się nie przesuwa,
 *    nie zmienia i nie znika (skarby, drzwi, dialogi, start, wymiary, muzyka — nietykalne).
 * ⚠️ LIMITY ZMIANY STADA ŻYJĄ TU (`sprawdzZmiane`), NIE w bliźniaku walidatora — ten obowiązuje każdy manifest, też ręczny.
 *    Trójkąty liczone naprawdę (`GlbTekstury.scianyGlb`): bryła ≤ 150 tys., pokój ≤ 1,5 mln (zmierzone 2026-12-14:
 *    Karczma 166 tys., Zimowa Nawa 1,26 mln, Komnata 1,18 mln — obie płynne).
 * ⚠️ ZAPISUJE SIĘ DOKŁADNIE TO, CO NA KARCIE: propozycja niesie gotowy manifest „po”; ✓ go nie liczy od nowa.
 *    Ktoś zmienił pokój w międzyczasie (409) = `wygasla`, nic nie wchodzi.
 * 📐 OBRYS (2026-12-14): sprawdzane są krawędzie, nie tylko środek — bryła z GLB (`obrysGlb`), kształt z `OBRYS_KSZTALTOW`
 *    (bliźniak `ksztalty.ts` gry), skala do `wysokosc`, obrót w STOPNIACH; zgodne z `__gra.elementy` gry co do 3 cm.
 * 📸 Zrzuty „teraz / po” (§2a): po przejściu wszystkich sprawdzeń, RAZ — gra dostaje manifest w adresie (`probaJson`),
 *    kamera z góry na samą zmianę (`kadr`, `kadrZmiany`), `znak` w warunku zrzutu. Zrzut to PODGLĄD, nie bramka:
 *    padł = karta bez obrazów, z powodem (`uwagaZrzutu`).
 */
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import { isDeepStrictEqual } from 'util';
import { oczyscManifest, KSZTALTY } from './SwiatyKatedry.js';
import { scianyGlb, obrysGlb } from './GlbTekstury.js';
import { podmien } from './PokojeSwiatow.js';

export const AUTOR = 'paleta';
export const WAZNOSC_DNI = 7;
export const LIMITY_ZMIANY = Object.freeze({
    obiektow: 3, swiatel: 2, mocSwiatla: 3, zasiegSwiatla: 10,
    odStartu: 1.2, odAkcji: 1.2, odSciany: 0.5,
    // 📐 obrys (prawdziwy rozmiar na podłodze, z GLB albo kształtu): krawędź w ścianie, przy starcie, w postaci, pod sufitem
    szczelinaSciany: 0.05, obrysOdStartu: 0.6, obrysOdAkcji: 0.3, nachodzenie: 0.05, podSufitem: 0.1,
    trojkatowBryly: 150_000, trojkatowPokoju: 1_500_000, uzasadnienie: 400,
});
/** Bryły, których Stado nie postawi nigdy (zepsute tekstury itp.). */
export const ZEPSUTE = Object.freeze(['skrzynia-kustosza-z-drewna-i-mosiadzu-z']);
/** Krótka lista rekwizytów dopisanych ręcznie, per świat (poza tymi, które już stoją w pokojach świata). */
export const DODATKOWE = Object.freeze({});
const POLA_NOWEGO_OBIEKTU = ['id', 'nazwa', 'bryla', 'ksztalt', 'kolor', 'poz', 'obrot', 'wysokosc'];
const POLA_NOWEGO_SWIATLA = ['id', 'kolor', 'moc', 'poz', 'zasieg'];
// Pola, które model dopisuje z rozpędu, a `zastosujZmiane` i tak nadpisuje (kolizja → false, rodzaj → punkt) — nie odrzucamy za nie
// (pierwsza prawdziwa próba 2026-12-14: gemma4 8B dwa razy dopisała `kolizja` i cała propozycja padła).
const NADPISYWANE = { obiekt: ['kolizja'], swiatlo: ['rodzaj'] };

/** Podstawa kształtu przy wysokości 1 [szerokość x, głębokość z] — BLIŹNIAK `src/silnik/ksztalty.ts` gry (skala = wysokosc). */
export const OBRYS_KSZTALTOW = Object.freeze({
    skrzynia: [1.44, 1.04], beczka: [0.74, 0.74], stol: [2, 1], lawa: [2.4, 0.6], lada: [3.3, 0.8], kolumna: [0.12, 0.12], kula: [1, 1], plyta: [0.5, 0.12], tablica: [1.5, 0.08],
    witraz: [0.6, 0.12], runy: [0.8, 0.02], pulpit: [0.62, 0.46], swiecznik: [0.42, 0.2],
});

/**
 * 📐 Prostokąt obiektu na podłodze {x0, x1, z0, z1, szer, gleb} — tak jak gra: bryła skalowana równo do `wysokosc`
 * (podstawa na podłodze, środek w `poz`), obrót `obrot` w STOPNIACH wokół pionu. `obrysy` — Map(bryla → {min, max}).
 * Nieznany obrys bryły = null.
 */
export function obrysNaPodlodze(o, obrysy) {
    const h = Number(o?.wysokosc) || 1;
    let w, d;
    if (o?.ksztalt) {
        const k = OBRYS_KSZTALTOW[o.ksztalt];
        if (!k) return null;
        [w, d] = [k[0] * h, k[1] * h];
    } else {
        const b = obrysy?.get(o?.bryla);
        if (!b) return null;
        const sy = b.max[1] - b.min[1], s = sy > 1e-6 ? h / sy : 1;
        [w, d] = [(b.max[0] - b.min[0]) * s, (b.max[2] - b.min[2]) * s];
    }
    const a = ((Number(o.obrot) || 0) * Math.PI) / 180, c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a));
    const szer = c * w + sn * d, gleb = sn * w + c * d;
    const [x, , z] = o.poz;
    return { x0: x - szer / 2, x1: x + szer / 2, z0: z - gleb / 2, z1: z + gleb / 2, szer, gleb };
}
const odPunktu = (p, x, z) => Math.hypot(Math.max(p.x0 - x, 0, x - p.x1), Math.max(p.z0 - z, 0, z - p.z1));
const odProstokata = (a, b) => Math.hypot(Math.max(a.x0 - b.x1, 0, b.x0 - a.x1), Math.max(a.z0 - b.z1, 0, b.z0 - a.z1));
const zachodzi = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > LIMITY_ZMIANY.nachodzenie && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > LIMITY_ZMIANY.nachodzenie;
const m2 = (n) => String(Math.round(n * 100) / 100).replace('.', ',');

/**
 * Czysta: czy NOWY obiekt `o` może stać w pokoju `m` (kanonicznym) obok `inneNowe`. Środek: od ścian, startu, postaci;
 * obrys: krawędź nie w ścianie, nie na starcie, nie w postaci/drzwiach, nie wchodzi w istniejące rzeczy, nie w sufit.
 */
export function bledyMiejsca(o, m, obrysy, inneNowe = []) {
    const L = LIMITY_ZMIANY, bledy = [];
    const [x, y, z] = o.poz;
    const odl = (a, px, pz) => Math.hypot(a[0] - px, a[2] - pz);
    const zAkcja = m.obiekty.filter((e) => e.akcja);
    const pX = m.wymiary.x / 2, pZ = m.wymiary.z / 2;
    if (Math.abs(x) > pX - L.odSciany || Math.abs(z) > pZ - L.odSciany) bledy.push(`${o.id}: za blisko ściany (≥ ${L.odSciany} od każdej)`);
    if (odl(o.poz, m.start.x, m.start.z) < L.odStartu) bledy.push(`${o.id}: stoi na miejscu startu gracza (≥ ${L.odStartu} od x ${m.start.x}, z ${m.start.z})`);
    for (const a of zAkcja) if (odl(o.poz, a.poz[0], a.poz[2]) < L.odAkcji) bledy.push(`${o.id}: zasłania „${a.id}” (≥ ${L.odAkcji} od obiektów, z którymi gracz rozmawia albo których używa)`);
    if ((Number(y) || 0) + (Number(o.wysokosc) || 0) > m.wymiary.wys - L.podSufitem) bledy.push(`${o.id}: sięga sufitu (wysokość pokoju ${m.wymiary.wys} m) — zmniejsz "wysokosc"`);
    const p = obrysNaPodlodze(o, obrysy);
    if (!p) { if (o.bryla) bledy.push(`${o.id}: nie umiem policzyć rozmiaru bryły ${o.bryla} — wybierz inną`); return bledy; }
    const rozmiar = `${m2(p.szer)} × ${m2(p.gleb)} m na podłodze`;
    const wystaje = Math.max(p.x1 - pX, -pX - p.x0, p.z1 - pZ, -pZ - p.z0) + L.szczelinaSciany;
    if (wystaje > 0) bledy.push(`${o.id}: ma ${rozmiar} i wchodzi w ścianę o ${m2(wystaje)} m — przesuń bliżej środka albo zmniejsz "wysokosc"`);
    if (odPunktu(p, m.start.x, m.start.z) < L.obrysOdStartu) bledy.push(`${o.id}: ma ${rozmiar} i sięga miejsca startu gracza — odsuń go`);
    for (const a of zAkcja) {
        const pa = obrysNaPodlodze(a, obrysy);
        const blisko = pa ? odProstokata(p, pa) < L.obrysOdAkcji : odPunktu(p, a.poz[0], a.poz[2]) < L.obrysOdAkcji;
        if (blisko) bledy.push(`${o.id}: ma ${rozmiar} i dotyka „${a.id}” (≥ ${m2(L.obrysOdAkcji)} m wolnego miejsca obok postaci, drzwi i rzeczy do oglądania)`);
    }
    for (const e of [...m.obiekty.filter((e) => !e.akcja), ...m.skarby, ...inneNowe]) {
        const pe = obrysNaPodlodze(e, obrysy);
        if (pe && zachodzi(p, pe)) bledy.push(`${o.id}: ma ${rozmiar} i wchodzi w „${e.id}” — postaw go obok, nie w środku`);
    }
    return bledy;
}

const blad = (kod, message, dodatki = {}) => Object.assign(new Error(message), { kod, ...dodatki });
const idBryly = (b) => String(b ?? '').match(/^skladnica:bryly\/([^/]+)\/(.+)$/);
export const wylowJson = (t) => { const s = String(t ?? '').replace(/<think>[\s\S]*?<\/think>/g, ''); const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; } };

/** Czysta: manifest „teraz” + zmiana → surowy manifest „po” (dopisane na koniec, nowe obiekty zawsze bez kolizji). */
/** Id to techniczna etykieta: polskie litery i spacje z modelu → zapis gry (a–z, 0–9, „-”). Nazwy zostają po polsku.
 *  (Próba 2026-12-14: gemma4 8B dała „mapa-lądowa”, „żupan-na-wieszaku” i cała propozycja padła na samym id.) */
export function idDoGry(id) {
    if (typeof id !== 'string') return id;
    const bez = id.replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return bez.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || id;
}
export function poprawIdy(zmiana) {
    for (const lista of [zmiana?.dodaj?.obiekty, zmiana?.dodaj?.swiatla]) if (Array.isArray(lista)) for (const e of lista) if (e && typeof e === 'object') e.id = idDoGry(e.id);
    return zmiana;
}

export function zastosujZmiane(m, zmiana) {
    const d = zmiana?.dodaj ?? {};
    return {
        ...m,
        obiekty: [...m.obiekty, ...(Array.isArray(d.obiekty) ? d.obiekty : []).map((o) => ({ ...o, kolizja: false }))],
        swiatla: [...m.swiatla, ...(Array.isArray(d.swiatla) ? d.swiatla : []).map((s) => ({ ...s, rodzaj: 'punkt' }))],
    };
}

/**
 * Czysta: limity zmiany Stada. `stary` i `nowy` — kanoniczne (po `oczyscManifest`), `katalog` — Map(bryla → {trojkaty}),
 * `trojkaty` — Map(bryla → liczba) dla każdej bryły pokoju „po”. Zwraca listę błędów (pusta = przechodzi).
 */
export function sprawdzZmiane(zmiana, stary, nowy, { katalog, trojkaty, obrysy = new Map() }) {
    const L = LIMITY_ZMIANY, bledy = [];
    const d = zmiana?.dodaj;
    if (!d || typeof d !== 'object' || Array.isArray(d)) return ['brak pola „dodaj” (format: {"dodaj": {"obiekty": [...], "swiatla": [...]}, "uzasadnienie": "..."})'];
    for (const k of Object.keys(zmiana)) if (!['dodaj', 'uzasadnienie'].includes(k)) bledy.push(`nieznane pole zmiany „${k}” — Stado tylko dodaje`);
    for (const k of Object.keys(d)) if (!['obiekty', 'swiatla'].includes(k)) bledy.push(`dodaj.${k}: Stado dodaje tylko obiekty i światła`);
    const ob = Array.isArray(d.obiekty) ? d.obiekty : [], sw = Array.isArray(d.swiatla) ? d.swiatla : [];
    if (!ob.length && !sw.length) bledy.push('zmiana niczego nie dodaje');
    if (ob.length > L.obiektow) bledy.push(`za dużo obiektów: ${ob.length} (najwyżej ${L.obiektow})`);
    if (sw.length > L.swiatel) bledy.push(`za dużo świateł: ${sw.length} (najwyżej ${L.swiatel})`);
    ob.forEach((o, i) => {
        const g = `dodaj.obiekty[${i}]${o?.id ? ` (${o.id})` : ''}`;
        for (const k of Object.keys(o ?? {})) if (!POLA_NOWEGO_OBIEKTU.includes(k) && !NADPISYWANE.obiekt.includes(k)) bledy.push(`${g}: pole „${k}” niedozwolone dla Stada (dozwolone: ${POLA_NOWEGO_OBIEKTU.join(', ')})`);
        if (o?.bryla && !katalog.has(o.bryla)) bledy.push(`${g}: bryły „${o.bryla}” nie ma w katalogu dozwolonych`);
    });
    sw.forEach((s, i) => {
        const g = `dodaj.swiatla[${i}]${s?.id ? ` (${s.id})` : ''}`;
        for (const k of Object.keys(s ?? {})) if (!POLA_NOWEGO_SWIATLA.includes(k) && !NADPISYWANE.swiatlo.includes(k)) bledy.push(`${g}: pole „${k}” niedozwolone dla Stada (dozwolone: ${POLA_NOWEGO_SWIATLA.join(', ')})`);
        if (typeof s?.moc === 'number' && s.moc > L.mocSwiatla) bledy.push(`${g}: moc ${s.moc} > ${L.mocSwiatla}`);
        if (typeof s?.zasieg === 'number' && s.zasieg > L.zasiegSwiatla) bledy.push(`${g}: zasięg ${s.zasieg} > ${L.zasiegSwiatla}`);
        if (!Array.isArray(s?.poz)) bledy.push(`${g}: światło punktowe potrzebuje „poz” [x, y, z]`);
    });
    if (bledy.length || !nowy) return bledy;

    // nic istniejącego się nie zmienia
    const ileOb = stary.obiekty.length, ileSw = stary.swiatla.length;
    if (!isDeepStrictEqual({ ...nowy, obiekty: nowy.obiekty.slice(0, ileOb), swiatla: nowy.swiatla.slice(0, ileSw) }, stary)) bledy.push('zmiana rusza istniejące elementy pokoju');
    const zajete = new Set([...stary.obiekty, ...stary.swiatla, ...stary.skarby].map((e) => e.id));
    const nowe = nowy.obiekty.slice(ileOb), noweSw = nowy.swiatla.slice(ileSw);
    for (const e of [...nowe, ...noweSw]) if (zajete.has(e.id)) bledy.push(`id „${e.id}” już jest w pokoju`);
    for (const sw of noweSw) {
        if (sw.moc > L.mocSwiatla) bledy.push(`${sw.id}: moc ${sw.moc} > ${L.mocSwiatla}`);
        if ((sw.zasieg ?? 0) > L.zasiegSwiatla) bledy.push(`${sw.id}: zasięg ${sw.zasieg} > ${L.zasiegSwiatla}`);
    }
    // miejsce: środek i prawdziwy obrys (bliźniak tego, co gra policzy po wczytaniu)
    nowe.forEach((o, i) => bledy.push(...bledyMiejsca(o, stary, obrysy, nowe.slice(0, i))));
    // trójkąty
    for (const o of nowe.filter((x) => x.bryla)) {
        const n = trojkaty.get(o.bryla);
        if (n === undefined) bledy.push(`${o.id}: nie umiem policzyć trójkątów bryły ${o.bryla}`);
        else if (n > L.trojkatowBryly) bledy.push(`${o.id}: bryła ma ${n} trójkątów (najwyżej ${L.trojkatowBryly})`);
    }
    const suma = [...nowy.obiekty, ...nowy.skarby].filter((e) => e.bryla).reduce((s, e) => s + (trojkaty.get(e.bryla) ?? 0), 0);
    if (suma > L.trojkatowPokoju) bledy.push(`pokój po zmianie miałby ${suma} trójkątów (najwyżej ${L.trojkatowPokoju})`);
    return bledy;
}

/** Krótki opis zmiany po polsku — karta w Izbie i wpis w dzienniku. */
/** Kadr zrzutu: środek i promień z pozycji nowych obiektów i świateł + 1,5 m marginesu, r ≥ 2,5 m (§2a). */
export function kadrZmiany(zmiana) {
    const punkty = [...(zmiana?.dodaj?.obiekty ?? []), ...(zmiana?.dodaj?.swiatla ?? [])]
        .map((e) => e?.poz).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[2]));
    if (!punkty.length) return null;
    const xs = punkty.map((p) => p[0]), zs = punkty.map((p) => p[2]);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2;
    const r = Math.max(2.5, Math.max(...punkty.map((p) => Math.hypot(p[0] - x, p[2] - z))) + 1.5);
    const z2 = (n) => Math.round(n * 100) / 100;
    return { x: z2(x), z: z2(z), r: z2(r) };
}

/** Warunek dla `zrzutGry`: zdjęcie robi TA gra (znak) z kompletem brył i obrysów — albo ekran błędu (zrzutGry rzuca). */
export function warunekZrzutu(znak) {
    const z = JSON.stringify(String(znak));
    return `(() => { const g = window.__gra; if (!g || g.znak !== ${z}) return false; if (g.stan === 'blad') return true;`
        + ` return g.stan === 'gra' && Array.isArray(g.elementy) && !!g.bryly && g.bryly.gotowe + g.bryly.bledy.length === g.bryly.wszystkie; })()`;
}

export function opisZmiany(stary, nowy) {
    const r = (n) => Math.round(n * 10) / 10;
    const ob = nowy.obiekty.slice(stary.obiekty.length).map((o) => `${o.nazwa ?? o.id} (${o.bryla ? `bryła ${idBryly(o.bryla)?.[1]}` : `kształt ${o.ksztalt}`}, wys. ${o.wysokosc}) przy x ${r(o.poz[0])}, z ${r(o.poz[2])}`);
    const sw = nowy.swiatla.slice(stary.swiatla.length).map((s) => `światło ${s.kolor} moc ${s.moc} przy x ${r(s.poz[0])}, y ${r(s.poz[1])}, z ${r(s.poz[2])}`);
    return `dodaje: ${[...ob, ...sw].join(' · ')}`;
}

/** Wzór odpowiedzi z prawdziwego katalogu świata (małe modele potrzebują przykładu, nie opisu — próba 2026-12-14). */
function przyklad(m, katalog, obrysy = new Map()) {
    // miejsca wzoru przechodzą TĘ SAMĄ funkcję co sprawdzZmiane (`bledyMiejsca`) — model, który skopiuje wzór, nie dostanie odmowy
    const r1 = (n) => Math.round(n * 10) / 10;
    const miejsca = [];
    for (const fx of [-0.4, 0.4, -0.25, 0.25, 0, -0.1, 0.1]) for (const fz of [-0.3, 0.3, 0, -0.15, 0.15]) miejsca.push([r1(fx * m.wymiary.x), r1(fz * m.wymiary.z)]);
    const [bryla, k] = [...katalog].find(([b]) => obrysy.has(b)) ?? [];
    const proby = [
        { id: 'skrzynka-na-liny', nazwa: 'Skrzynka na liny', ksztalt: 'skrzynia', kolor: '#7a5230', wysokosc: 0.6 },
        ...(bryla ? [{ id: 'drugi-rekwizyt', nazwa: k.nazwa, bryla, obrot: 90, wysokosc: Math.min(k.wysokosc ?? 1, 1.2) }] : []),
    ];
    const obiekty = [];
    for (const wzor of proby) {
        const miejsce = miejsca.find(([x, z]) => !bledyMiejsca({ ...wzor, poz: [x, 0, z] }, m, obrysy, obiekty).length);
        if (miejsce) obiekty.push({ ...wzor, poz: [miejsce[0], 0, miejsce[1]] });
    }
    const [x1, , z1] = obiekty[0]?.poz ?? [0, 0, 0];
    return {
        dodaj: {
            obiekty,
            swiatla: [{ id: 'swieca-w-kacie', kolor: '#ffcf8a', moc: 2, poz: [x1, 2, z1], zasieg: 6 }],
        },
        uzasadnienie: 'Krótko: co dokładam i dlaczego pasuje do tego pokoju.',
    };
}

export function promptPokoju({ m, katalog, obrysy = new Map() }) {
    const r = (n) => Math.round(n * 100) / 100;
    const L = LIMITY_ZMIANY;
    return [
        `POKÓJ „${m.nazwa}” (świat ${m.swiat}): ${m.wymiary.x} × ${m.wymiary.z} m (oś x od ${-m.wymiary.x / 2} do ${m.wymiary.x / 2}, oś z od ${-m.wymiary.z / 2} do ${m.wymiary.z / 2}), wysokość ${m.wymiary.wys} m. Gracz zaczyna przy x ${m.start.x}, z ${m.start.z}.`,
        'CO JUŻ STOI (nie ruszasz tego):',
        ...m.obiekty.map((o) => `- ${o.id}${o.nazwa ? ` „${o.nazwa}”` : ''}: ${o.bryla ? `bryła ${idBryly(o.bryla)?.[1]}` : o.ksztalt}, x ${r(o.poz[0])}, z ${r(o.poz[2])}, wys. ${o.wysokosc}${o.akcja ? ` — ${o.akcja.rodzaj === 'dialog' ? 'POSTAĆ, gracz z nią rozmawia' : o.akcja.rodzaj === 'przejscie' || o.akcja.rodzaj === 'brama' ? 'DRZWI' : 'gracz to ogląda'}` : ''}`),
        ...m.skarby.map((s) => `- skarb ${s.id} przy x ${r(s.poz[0])}, z ${r(s.poz[2])}`),
        ...m.swiatla.map((s) => `- światło ${s.id}: ${s.rodzaj}, ${s.kolor}, moc ${s.moc}${s.poz ? ` przy x ${s.poz[0]}, y ${s.poz[1]}, z ${s.poz[2]}` : ''}`),
        '',
        'CO MOŻESZ DOŁOŻYĆ:',
        `- kształty proste (pole "ksztalt") — z polem "kolor" #rrggbb; podstawa przy "wysokosc" 1 (rośnie razem z wysokością): ${KSZTALTY.map((x) => `${x} ${m2(OBRYS_KSZTALTOW[x][0])} × ${m2(OBRYS_KSZTALTOW[x][1])} m`).join(', ')}`,
        ...[...katalog].map(([b, k]) => {
            const p = obrysNaPodlodze({ bryla: b, poz: [0, 0, 0], wysokosc: k.wysokosc ?? 1 }, obrysy);
            return `- bryła "${b}" — ${k.nazwa}${k.wysokosc ? `, zwykle wys. ${k.wysokosc}` : ''}${p ? ` (podstawa ${m2(p.szer)} × ${m2(p.gleb)} m)` : ''}`;
        }),
        '',
        'ZASADY:',
        `- najwyżej ${L.obiektow} obiekty i ${L.swiatel} światła; niczego istniejącego nie zmieniasz ani nie usuwasz;`,
        `- obiekt: pola ${POLA_NOWEGO_OBIEKTU.join(', ')}; "poz" [x, 0, z] (y = 0 to podłoga; wyżej tylko gdy stoi na czymś); "obrot" w STOPNIACH (90 = ćwierć obrotu); "wysokosc" w metrach;`,
        `- środek ≥ ${L.odSciany} m od ścian, ≥ ${L.odStartu} m od startu gracza, ≥ ${L.odAkcji} m od postaci, drzwi i rzeczy do oglądania;`,
        '- liczy się też ROZMIAR: cała podstawa w pokoju, nie wchodzi w ścianę, w inne rzeczy ani w postacie; duże rzeczy stawiaj bliżej środka albo zmniejsz "wysokosc";',
        `- światło: pola ${POLA_NOWEGO_SWIATLA.join(', ')}; punktowe, "poz" [x, y, z], moc ≤ ${L.mocSwiatla}, zasięg ≤ ${L.zasiegSwiatla};`,
        '- nowe id: małe litery, cyfry i myślniki, inne niż istniejące; "nazwa" po polsku;',
        '- dokładaj to, co pasuje do klimatu pokoju i świata — mniej, a celnie.',
        '',
        `ODDAJ SAM JSON: {"dodaj": {"obiekty": [...], "swiatla": [...]}, "uzasadnienie": "po polsku, ≤ ${L.uzasadnienie} znaków: co dokładasz i po co"}`,
        'Każdy obiekt ma ALBO "ksztalt" (słowo z listy kształtów), ALBO "bryla" (pełny odnośnik "skladnica:bryly/…" z listy) — nigdy oba.',
        'PRZYKŁAD SAMEGO FORMATU (rzeczy i miejsca wymyśl sam, pasujące do TEGO pokoju):',
        JSON.stringify(przyklad(m, katalog, obrysy)),
        '(tylko pola wymienione wyżej; nowe obiekty zawsze są bez kolizji, nowe światła zawsze punktowe)',
    ].join('\n');
}

export function utworzStadoSwiatow(cfg) {
    const teraz = cfg.teraz ?? Date.now;
    const KAT = cfg.katalog, PROP = path.join(KAT, 'propozycje'), ZRZUTY = path.join(KAT, 'zrzuty');

    /** Para zrzutów „teraz / po” — po walidacji, poza pętlą poprawek. Błąd = karta bez obrazów, z powodem. */
    async function zrzuty(prop, m) {
        if (!cfg.zrzut) return;
        const kadr = kadrZmiany(prop.zmiana);
        if (!kadr) return;
        try {
            const zrob = async (jak, manifest) => {
                const znak = `${prop.id}-${jak}`;
                const zapytanie = `probaJson=${encodeURIComponent(JSON.stringify(manifest))}&kadr=${kadr.x},${kadr.z},${kadr.r}&znak=${znak}`;
                const raz = () => cfg.zrzut({ zapytanie, plik: path.join(ZRZUTY, `${znak}.png`), warunek: warunekZrzutu(znak) });
                // 2026-12-14 na żywym moście Chrome raz zamknął kartę przy zdjęciu („Target closed”), kolejne 3 przeszły — jedno ponowienie
                return raz().catch((e) => (/Target closed|Session closed|Protocol error/i.test(e.message) ? raz() : Promise.reject(e)));
            };
            const teraz_ = await zrob('teraz', m);
            const po_ = await zrob('po', prop.manifestPo);
            prop.zrzuty = [teraz_.plik, po_.plik];
            prop.kadr = kadr;
            const nowe = new Set((prop.zmiana?.dodaj?.obiekty ?? []).map((o) => o.id));
            const padly = (po_.gra?.bryly?.bledy ?? []).map((b) => String(b).split(':')[0]).filter((id) => nowe.has(id));
            if (padly.length) prop.uwagaZrzutu = `⚠ bryła ${padly.join(', ')} nie wczytała się — w grze będzie ramka`;
        } catch (e) { prop.uwagaZrzutu = `bez podglądu: ${String(e.message).slice(0, 300)}`; }
    }
    const Pokoje = cfg.pokoje;
    const pracuje = new Map();   // id → obietnica pracy
    let kolejka = Promise.resolve();
    const poKolei = (fn) => { const p = kolejka.then(fn, fn); kolejka = p.catch(() => {}); return p; };
    const czas = () => new Date(teraz()).toISOString();
    const idOk = (id) => /^s-[0-9a-f]{8}$/.test(String(id));
    const plikProp = (id) => path.join(PROP, `${id}.json`);
    async function czytajJson(p, zap) { try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return zap; } }
    async function zapiszAtomowo(p, obj) { await fs.mkdir(path.dirname(p), { recursive: true }); const tmp = `${p}.${process.pid}.${Date.now()}.tmp`; await fs.writeFile(tmp, JSON.stringify(obj, null, 2)); await podmien(tmp, p); }   // Windows: plik chwilę trzymany = ponów

    // trójkąty brył: pamięć po ścieżce i czasie pliku
    const pamiecTrojkatow = new Map();
    async function trojkatyBryly(bryla) {
        const r = idBryly(bryla);
        if (!r || !cfg.skladnica) return undefined;
        const plik = path.join(cfg.skladnica, 'bryly', r[1], r[2]);
        const st = await fs.stat(plik).catch(() => null);
        if (!st) return undefined;
        const klucz = `${plik}|${st.mtimeMs}`;
        if (!pamiecTrojkatow.has(klucz)) pamiecTrojkatow.set(klucz, await (cfg.liczTrojkaty ?? (async (p) => scianyGlb(await fs.readFile(p))))(plik));
        return pamiecTrojkatow.get(klucz);
    }

    /** Katalog dozwolonych brył świata: rekwizyty stojące w jego pokojach (bez postaci, skarbów, zepsutych) + DODATKOWE. */
    const pamiecObrysow = new Map();
    /** Obrys bryły z GLB (`obrysGlb`), z pamięcią po czasie pliku; brak pliku = undefined, GLB bez min/max = null. */
    async function obrysBryly(bryla) {
        const r = idBryly(bryla);
        if (!r || !cfg.skladnica) return undefined;
        const plik = path.join(cfg.skladnica, 'bryly', r[1], r[2]);
        const st = await fs.stat(plik).catch(() => null);
        if (!st) return undefined;
        const klucz = `${plik}|${st.mtimeMs}`;
        if (!pamiecObrysow.has(klucz)) pamiecObrysow.set(klucz, await (cfg.liczObrys ?? (async (p) => obrysGlb(await fs.readFile(p))))(plik).catch(() => null));
        return pamiecObrysow.get(klucz);
    }
    /** Map(bryla → obrys) dla wszystkich brył manifestów (bez nieznanych). */
    async function obrysyDla(...manifesty) {
        const bryly = new Set(manifesty.flatMap((mm) => [...(mm?.obiekty ?? []), ...(mm?.skarby ?? [])]).filter((e) => e.bryla).map((e) => e.bryla));
        const pary = await Promise.all([...bryly].map(async (b) => [b, await obrysBryly(b)]));
        return new Map(pary.filter(([, o]) => o));
    }

    async function katalogSwiata(swiat) {
        const swiaty = await Pokoje.swiaty();
        const s = swiaty.find((x) => x.id === swiat);
        if (!s) throw blad(404, `nie ma świata „${swiat}”`);
        const katalog = new Map(), zakazane = new Set();
        for (const p of s.pokoje) {
            const { manifest: m } = await Pokoje.pokoj(swiat, p.id);
            for (const o of m.obiekty) if (o.bryla && o.akcja?.rodzaj === 'dialog') zakazane.add(o.bryla);
            for (const sk of m.skarby) if (sk.bryla) zakazane.add(sk.bryla);
            for (const o of m.obiekty) if (o.bryla && !katalog.has(o.bryla)) katalog.set(o.bryla, { nazwa: o.nazwa ?? o.id, wysokosc: o.wysokosc });
        }
        for (const [b, k] of Object.entries(DODATKOWE[swiat] ?? {})) if (!katalog.has(b)) katalog.set(b, k);
        for (const b of [...katalog.keys()]) {
            if (zakazane.has(b) || ZEPSUTE.includes(idBryly(b)?.[1])) { katalog.delete(b); continue; }
            const n = await trojkatyBryly(b);
            if (n === undefined || n > LIMITY_ZMIANY.trojkatowBryly) katalog.delete(b);
            else katalog.get(b).trojkaty = n;
        }
        return katalog;
    }

    async function propozycje() {
        const pliki = await fs.readdir(PROP).catch(() => []);
        const lista = [];
        for (const f of pliki.filter((x) => /^s-[0-9a-f]{8}\.json$/.test(x))) {
            const p = await czytajJson(path.join(PROP, f), null);
            if (!p) continue;
            if (p.stan === 'robi' && !pracuje.has(p.id)) Object.assign(p, { stan: 'blad', powod: 'przerwane — most wystartował od nowa w trakcie' });
            if (p.stan === 'do_zgody' && Date.parse(p.utworzono) + WAZNOSC_DNI * 864e5 < teraz()) Object.assign(p, { stan: 'wygasla', powod: `${WAZNOSC_DNI} dni bez decyzji` });
            lista.push(p);
        }
        return lista.sort((a, b) => String(b.utworzono).localeCompare(String(a.utworzono)));
    }

    async function praca(prop, m, katalog) {
        const kto = prop.autor ?? AUTOR;
        const system = `${(await cfg.karta?.(kto)) ?? `Jesteś ${kto} — TeOgochi Katedry OtakOS.`}\n\nTERAZ UPIĘKSZASZ POKÓJ GRY „Światy Katedry”: dokładasz rekwizyty i światła danymi pokoju (JSON), nie kodem.`;
        const obrysyPokoju = await obrysyDla(m, { obiekty: [...katalog.keys()].map((bryla) => ({ bryla })) });
        const bazowy = promptPokoju({ m, katalog, obrysy: obrysyPokoju });
        let prompt = bazowy, ostatnie = [];
        for (let proba = 0; proba < 2; proba++) {
            const tekst = await cfg.pisz({ system, prompt, model: prop.model });
            prop.odpowiedzi = [...(prop.odpowiedzi ?? []), String(tekst ?? '').slice(0, 4000)];   // do diagnozy porażki
            const j = poprawIdy(wylowJson(tekst));
            if (!j) ostatnie = ['to nie był JSON'];
            else {
                const surowy = zastosujZmiane(m, j);
                const w = oczyscManifest(surowy);
                ostatnie = sprawdzZmiane(j, m, w.ok ? w.manifest : null, { katalog, obrysy: await obrysyDla(m, w.manifest), trojkaty: new Map(await Promise.all([...new Set([...(w.manifest?.obiekty ?? []), ...(w.manifest?.skarby ?? [])].filter((e) => e.bryla).map((e) => e.bryla))].map(async (b) => [b, await trojkatyBryly(b)]))) });
                if (!w.ok) ostatnie = [...ostatnie, ...w.bledy];
                if (!ostatnie.length) {
                    const spojne = await Pokoje.spojnosc(w.manifest);
                    if (spojne.length) ostatnie = spojne;
                }
                if (!ostatnie.length) {
                    Object.assign(prop, {
                        zmiana: { dodaj: j.dodaj }, manifestPo: w.manifest,
                        uzasadnienie: String(j.uzasadnienie ?? '').trim().slice(0, LIMITY_ZMIANY.uzasadnienie), opis: opisZmiany(m, w.manifest), proby: proba + 1,
                    });
                    await zrzuty(prop, m);   // propozycja dalej w „robi” — bramka „jedna naraz” trzyma także na czas zdjęć
                    return Object.assign(prop, { stan: 'do_zgody' });
                }
            }
            prompt = `${bazowy}\n\nPOPRZEDNIA ODPOWIEDŹ BYŁA ZŁA:\n${ostatnie.slice(0, 12).map((b) => `- ${b}`).join('\n')}\nPopraw i oddaj sam JSON.`;
        }
        return Object.assign(prop, { stan: 'blad', powod: `model dwa razy nie oddał poprawnej zmiany: ${ostatnie.slice(0, 6).join('; ')}`, bledy: ostatnie.slice(0, 12) });
    }

    /** Wypuszcza Stado do pokoju. Od razu oddaje propozycję w stanie `robi`; `czekaj: true` czeka na koniec (testy, MCP). */
    async function zaproponuj({ swiat, pokoj, model: wymuszony = null, czekaj = false, autor = AUTOR } = {}) {
        // 🏗️ autor: Paleta (domyślnie) albo Budowniczy Pokojów (dodatek dnia) — te same limity i ta sama Izba zgód
        if (!swiat || !pokoj) throw blad(400, 'podaj świat i pokój, np. {"swiat": "one-jo-puso", "pokoj": "karczma"}');
        const { prop, gotowe } = await poKolei(async () => {
            if (!(await cfg.czyWyklute(autor))) throw blad(409, `TeOsim „${autor}” nie jest jeszcze wykluty — nie ma kto upiększać.`);
            const czeka = (await propozycje()).find((p) => ['robi', 'do_zgody'].includes(p.stan));
            if (czeka) throw blad(409, `Stado ma już propozycję ${czeka.id} (${czeka.swiat}/${czeka.pokoj}, ${czeka.stan}) — jedna naraz.`);
            const zajeta = await cfg.kartaZajeta?.().catch(() => null);
            if (zajeta) throw blad(409, `karta zajęta: ${zajeta} — spróbuj, gdy skończy`);
            if (!cfg.skladnica || !fsSync.existsSync(path.join(cfg.skladnica, 'bryly'))) throw blad(409, `nie widzę Składnicy (${cfg.skladnica ?? 'brak katalogu'}/bryly) — bez niej Stado nie sprawdzi brył ani trójkątów`);
            const odczyt = await Pokoje.pokoj(swiat, pokoj);   // 400/404 dla złego id lub braku pokoju
            if (odczyt.bledy.length || odczyt.spojnosc.length) throw blad(409, `pokój ${swiat}/${pokoj} ma błędy na dysku — najpierw je popraw: ${[...odczyt.bledy, ...odczyt.spojnosc].slice(0, 4).join('; ')}`);
            const katalog = await katalogSwiata(swiat);
            const id = `s-${crypto.randomBytes(4).toString('hex')}`;
            const p = { id, swiat, pokoj, nazwa: odczyt.manifest.nazwa, autor, stan: 'robi', utworzono: czas(), model: wymuszony || cfg.model(autor), bazaWersji: odczyt.wersja,
                zmiana: null, manifestPo: null, uzasadnienie: null, opis: null, powod: null };
            await zapiszAtomowo(plikProp(id), p);
            const g = praca(p, odczyt.manifest, katalog)
                .catch((e) => Object.assign(p, { stan: 'blad', powod: e.message }))
                .then(async () => { await zapiszAtomowo(plikProp(id), p); return p; })
                .finally(() => pracuje.delete(id));
            pracuje.set(id, g);
            return { prop: p, gotowe: g };
        });
        return czekaj ? gotowe : { ...prop };
    }

    async function decyduj(id, akcja, { powod = null } = {}) {
        if (!idOk(id)) throw blad(400, 'Złe id propozycji.');
        return poKolei(async () => {
            const prop = await czytajJson(plikProp(id), null);
            if (!prop) throw blad(404, 'Nie ma takiej propozycji.');
            if (prop.stan !== 'do_zgody') return { stan: prop.stan, juz: true };
            const decyzja = { kiedy: czas(), powod: powod ? String(powod).slice(0, 500) : null };
            if (akcja === 'odrzuc') {
                Object.assign(prop, { stan: 'odrzucona', decyzja });
                await zapiszAtomowo(plikProp(id), prop);
                return { stan: prop.stan };
            }
            if (akcja !== 'przyjmij') throw blad(400, `Nieznana akcja „${akcja}”.`);
            try {
                const w = await Pokoje.zapisz(prop.swiat, prop.pokoj, prop.manifestPo, { wersjaBazowa: prop.bazaWersji, autor: `stado:${prop.autor}`, opis: [prop.opis, prop.uzasadnienie].filter(Boolean).join(' — ') });
                Object.assign(prop, { stan: 'przyjeta', decyzja, wersja: w.wersja });
            } catch (e) {
                if (e.kod === 409) Object.assign(prop, { stan: 'wygasla', powod: `nieaktualna — pokój zmienił się od propozycji (wersja ${prop.bazaWersji} → ${e.aktualna}); poproś o nową` });
                else if (e.kod === 400) Object.assign(prop, { stan: 'blad', powod: `pokój już jej nie przyjmie: ${e.message}`, bledy: e.bledy ?? [] });
                else throw e;
                await zapiszAtomowo(plikProp(id), prop);
                throw blad(e.kod, prop.powod);
            }
            await zapiszAtomowo(plikProp(id), prop);
            return { stan: prop.stan, wersja: prop.wersja };
        });
    }

    /** Źródło Izby zgód — ODCZYT bez skutków ubocznych. ✓/✕ także z telefonu: nie zużywa GPU ani kredytów. */
    const zrodloIzby = {
        id: 'swiaty', emoji: '🌍', nazwa: 'Stado Światów',
        czekajace: async () => (await propozycje()).filter((p) => p.stan === 'do_zgody').map((p) => ({
            id: p.id, kiedy: p.utworzono, tytul: `${p.nazwa ?? p.pokoj} (${p.swiat}) — upiększenie od ${p.autor}`,
            opis: [p.uzasadnienie, p.opis, p.zrzuty?.length ? 'podgląd: teraz → po (zbliżenie na zmianę)' : null, p.uwagaZrzutu].filter(Boolean).join(' · ').slice(0, 700),
            obrazy: (p.zrzuty ?? []).filter((z) => fsSync.existsSync(z)),
            akcje: [{ id: 'przyjmij', etykieta: '✓ do gry', zdalnie: true }, { id: 'odrzuc', etykieta: '✕ odrzuć', zdalnie: true }],
        })),
        decyduj: (id, akcja, o) => decyduj(id, akcja, o),
    };

    return { propozycje, zaproponuj, decyduj, katalogSwiata, zrodloIzby };
}

/** Trasy pod `/api/swiaty-katedry/stado` (Straż: maszyna). ⚠️ Montować PRZED trasami pokojów — inaczej `/:swiat/:pokoj` je przesłoni. */
export function zamontujTrasyStada(app, S) {
    const odp = (res, pr) => pr.then((d) => res.json({ success: true, ...d })).catch((e) => res.status(Number.isInteger(e.kod) ? e.kod : 500).json({ success: false, message: e.message, ...(e.bledy ? { bledy: e.bledy } : {}) }));
    app.get('/api/swiaty-katedry/stado/propozycje', (_req, res) => odp(res, S.propozycje().then((propozycje) => ({ propozycje }))));
    app.get('/api/swiaty-katedry/stado/katalog/:swiat', (req, res) => odp(res, S.katalogSwiata(req.params.swiat).then((k) => ({ katalog: [...k].map(([bryla, x]) => ({ bryla, ...x })) }))));
    app.post('/api/swiaty-katedry/stado/zaproponuj', (req, res) => odp(res, S.zaproponuj({ swiat: req.body?.swiat, pokoj: req.body?.pokoj, model: req.body?.model || null }).then((propozycja) => ({ propozycja }))));
    app.post('/api/swiaty-katedry/stado/:id/:akcja', (req, res) => odp(res, S.decyduj(req.params.id, req.params.akcja, { powod: req.body?.powod })));
}

export { przyklad };
export default { utworzStadoSwiatow, zamontujTrasyStada, zastosujZmiane, sprawdzZmiane, bledyMiejsca, obrysNaPodlodze, opisZmiany, promptPokoju, LIMITY_ZMIANY, ZEPSUTE, AUTOR };
