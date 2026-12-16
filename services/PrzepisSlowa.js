/**
 * ✨ Wolne słowo na Ołtarzu (Fala 1, F1b): przepis bryły w JSON od modelu AI → ścisła walidacja → `.sculta` składany TUTAJ.
 *
 * Model NIGDY nie pisze `.sculta`: język Sculty ma `load(…)` (czyta pliki z dysku), pętle i funkcje. Model oddaje tylko
 * listę części z zamkniętego zestawu kształtów i liczb w granicach; tekst przepisu Sculty składa ten plik z samych liczb
 * (nazwy materiałów też są nasze: m1, m2…). Nic ze słów modelu nie trafia do pliku `.sculta` — nawet opis.
 *
 * Przepis (oś Z do góry, metry, bryła stoi na z=0; `poz` = ŚRODEK części — każdy kształt Sculty jest wyśrodkowany):
 *   { "czesci": [ { "ksztalt": "cyl", "wym": [r, h], "poz": [x, y, z], "obrot": [rx, ry, rz],
 *                   "kolor": [r, g, b], "metal": 0..1, "szorstkosc": 0..1, "blask": 0..1 } ] }
 *   wym: box [sx, sy, sz] · cyl [r, h] · cone [r0, r1, h] · sphere [r] · torus [R, r]
 *
 * Łagodnie tylko tam, gdzie to bezpieczne: nadmiarowe liczby w `wym` są ucinane (model dał walcowi 3 wymiary — zmierzone
 * na gemma4:e4b; części bywają napisami JSON — też czytane), a `czesciowo` (druga próba gry) przyjmuje dobre części, gdy zostały co najmniej 2, i mówi, ile pominęło.
 *
 * Zalążek: gdy model zawiedzie, kryształ w kolorze z hasza słowa — gracz zawsze coś dostaje, a ołtarz mówi uczciwie.
 */
import crypto from 'node:crypto';

export const KSZTALTY = { box: 3, cyl: 2, cone: 3, sphere: 1, torus: 2 };
export const MAKS_CZESCI = 16;
const WYM = [0.005, 1.5];
const POZ = 1.5;

const liczba = (v) => typeof v === 'number' && Number.isFinite(v);
const r3 = (v) => Math.round(v * 1000) / 1000;
const r2 = (v) => Math.round(v * 100) / 100;

/**
 * Surowy JSON (obiekt albo tekst) → { ok, przepis, bledy, pominiete }. Przepis wyjściowy ma tylko znane pola, liczby przycięte.
 * `czesciowo` = złe części pominięte (zostają w `bledy`), o ile zostały co najmniej 2 dobre.
 */
export function sprawdzPrzepis(surowy, { czesciowo = false } = {}) {
    let p = surowy;
    if (typeof p === 'string') { try { p = JSON.parse(p); } catch { return { ok: false, bledy: ['przepis to nie JSON'] }; } }
    if (!p || typeof p !== 'object' || Array.isArray(p)) return { ok: false, bledy: ['przepis ma być obiektem { "czesci": [...] }'] };
    const czesci = p.czesci;
    if (!Array.isArray(czesci) || !czesci.length) return { ok: false, bledy: ['"czesci": lista 1–16 części'] };
    if (czesci.length > MAKS_CZESCI) return { ok: false, bledy: [`"czesci": najwyżej ${MAKS_CZESCI} części (jest ${czesci.length})`] };
    const bledy = [];
    const wynik = [];
    czesci.forEach((surowa, i) => {
        const n = `czesci[${i}]`;
        // część jako napis JSON zamiast obiektu (zmierzone na gemma4:e4b) — czytamy, nie zgadujemy
        let c = surowa;
        if (typeof c === 'string') { try { c = JSON.parse(c); } catch { /* zostaje napis = odmowa niżej */ } }
        if (!c || typeof c !== 'object') { bledy.push(`${n}: ma być obiektem`); return; }
        const k = c.ksztalt;
        if (!Object.hasOwn(KSZTALTY, k)) { bledy.push(`${n}.ksztalt: jeden z ${Object.keys(KSZTALTY).join(', ')}`); return; }
        const wym = Array.isArray(c.wym) && c.wym.length > KSZTALTY[k] ? c.wym.slice(0, KSZTALTY[k]) : c.wym;
        if (!Array.isArray(wym) || wym.length !== KSZTALTY[k] || !wym.every(liczba)) { bledy.push(`${n}.wym: ${k} ma ${KSZTALTY[k]} liczby`); return; }
        // stożek: r1 = 0 to szpic; reszta wymiarów w granicach
        const zleWym = wym.some((v, j) => !(k === 'cone' && j === 1 && v === 0) && (v < WYM[0] || v > WYM[1]));
        if (zleWym) { bledy.push(`${n}.wym: każdy wymiar ${WYM[0]}–${WYM[1]} m`); return; }
        if (k === 'torus' && wym[1] >= wym[0]) { bledy.push(`${n}.wym: torus — grubość mniejsza niż promień`); return; }
        const poz = c.poz ?? [0, 0, 0];
        if (!Array.isArray(poz) || poz.length !== 3 || !poz.every(liczba) || poz.some((v) => Math.abs(v) > POZ)) { bledy.push(`${n}.poz: [x, y, z], każde ±${POZ} m`); return; }
        const obrot = c.obrot ?? [0, 0, 0];
        if (!Array.isArray(obrot) || obrot.length !== 3 || !obrot.every(liczba) || obrot.some((v) => Math.abs(v) > 360)) { bledy.push(`${n}.obrot: [rx, ry, rz] w stopniach, ±360`); return; }
        const kolor = c.kolor ?? [0.8, 0.8, 0.8];
        if (!Array.isArray(kolor) || kolor.length !== 3 || !kolor.every(liczba) || kolor.some((v) => v < 0 || v > 1)) { bledy.push(`${n}.kolor: [r, g, b], każde 0–1`); return; }
        const zakres = (v, d, pole) => {
            if (v === undefined) return d;
            if (!liczba(v) || v < 0 || v > 1) { bledy.push(`${n}.${pole}: 0–1`); return null; }
            return v;
        };
        const metal = zakres(c.metal, 0, 'metal'), szorstkosc = zakres(c.szorstkosc, 0.5, 'szorstkosc'), blask = zakres(c.blask, 0, 'blask');
        if (metal === null || szorstkosc === null || blask === null) return;
        wynik.push({ ksztalt: k, wym: wym.map(r3), poz: poz.map(r3), obrot: obrot.map(r2), kolor: kolor.map(r3), metal: r2(metal), szorstkosc: r2(szorstkosc), blask: r2(blask) });
    });
    if (bledy.length && !(czesciowo && wynik.length >= 2)) return { ok: false, bledy: bledy.slice(0, 8) };
    return { ok: true, przepis: { czesci: wynik }, bledy: bledy.slice(0, 8), pominiete: czesci.length - wynik.length };
}

const lista = (t) => `(${t.join(',')})`;

/** Sprawdzony przepis → tekst `.sculta` (tylko liczby i nasze nazwy; bez load, pętli i funkcji). */
export function skompiluj(przepis, naglowek = '') {
    const linie = [`# Ołtarz Słowa — przepis z modelu AI, złożony przez most${naglowek ? ` (${naglowek.replace(/[^\p{L}\p{N} -]/gu, '').slice(0, 40)})` : ''}`];
    przepis.czesci.forEach((c, i) => {
        const w = c.wym;
        const prim = c.ksztalt === 'box' ? `box(${w[0]}, ${w[1]}, ${w[2]})`
            : c.ksztalt === 'cyl' ? `cyl(${w[0]}, ${w[1]}, segs=32)`
            : c.ksztalt === 'cone' ? `cone(${w[0]}, ${w[1]}, ${w[2]}, segs=32)`
            : c.ksztalt === 'sphere' ? `sphere(${w[0]}, segs=24, rings=12)`
            : `torus(${w[0]}, ${w[1]}, segs=32, rings=12)`;
        const obrot = c.obrot.some((v) => v !== 0) ? ` | rot(${c.obrot.join(', ')})` : '';
        const blask = c.blask > 0 ? `, emissive=${lista(c.kolor.map((v) => r3(v * c.blask)))}` : '';
        linie.push(`c${i + 1} = ${prim}${obrot} | move(${c.poz.join(', ')}) | mat("m${i + 1}", color=${lista(c.kolor)}, metallic=${c.metal}, roughness=${c.szorstkosc}${blask})`);
    });
    return `${linie.join('\n')}\n`;
}

/** 💎 Zalążek: kryształ na podstawce, kolor i proporcje z hasza słowa (ten sam wynik dla tego samego słowa). */
export function zalazek(slowo) {
    const h = crypto.createHash('sha256').update(String(slowo)).digest();
    const u = (i) => h[i] / 255;
    const kolor = [0.35 + 0.6 * u(0), 0.35 + 0.6 * u(1), 0.35 + 0.6 * u(2)].map(r3);
    const wys = r3(0.35 + 0.25 * u(3));
    return {
        czesci: [
            { ksztalt: 'cyl', wym: [0.16, 0.05], poz: [0, 0, 0.025], obrot: [0, 0, 0], kolor: [0.3, 0.27, 0.24], metal: 0.2, szorstkosc: 0.7, blask: 0 },
            { ksztalt: 'cone', wym: [0.09, 0, wys], poz: [0, 0, r3(0.05 + wys / 2)], obrot: [0, 0, 0], kolor, metal: 0.1, szorstkosc: 0.1, blask: 0.6 },
            { ksztalt: 'cone', wym: [0.06, 0, r3(wys * 0.6)], poz: [0.08, 0.02, r3(0.04 + wys * 0.3)], obrot: [0, 15, 0], kolor, metal: 0.1, szorstkosc: 0.1, blask: 0.5 },
            { ksztalt: 'cone', wym: [0.05, 0, r3(wys * 0.5)], poz: [-0.07, -0.04, r3(0.04 + wys * 0.25)], obrot: [-12, -10, 0], kolor, metal: 0.1, szorstkosc: 0.1, blask: 0.5 },
        ],
    };
}

export default { sprawdzPrzepis, skompiluj, zalazek, KSZTALTY, MAKS_CZESCI };
