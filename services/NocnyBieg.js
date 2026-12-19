/**
 * 🌙 Nocny Bieg — RooM Companion bez człowieka (Suweren 2026-12-17: „własny bieg (świeży czat), nagrał, zmontował w Zebra
 * News, cały proces w Nocnej Zmianie”).
 *
 * Droga: most otwiera grę w ŚWIEŻEJ przeglądarce (puppeteer, nowy profil = czysta pamięć Towarzysza, jak nowy czat) pod
 * `/apki/swiaty-katedry/?towarzysz=1&nocny=1` → gra sama nagrywa każdy pokój jako eskapadę (ta sama nagrywarka co z
 * przyciskiem 🔴), na koniec pisze wpis do Księgi i projekt następnego pokoju → most zleca Zebrze komentarz i montaż
 * każdego odcinka i czeka na filmy. Publikacja (YouTube, teostory) NIE dzieje się tutaj — zostaje za ✓ Suwerena.
 *
 * ⚠️ JEDEN NARAZ: bieg zajmuje przeglądarkę, model i nagrywarkę. Drugi = 409.
 * ⚠️ GRA NIE DOSTAJE KLUCZY: silniki chmury idą przez most i Skarbiec (`/api/towarzysz/*`), lokalny przez Ollamę mostu.
 *    Do przeglądarki wkładamy tylko ustawienia Towarzysza (silnik, model, „sparowano”) — i tylko na origin mostu.
 * ⚠️ PRZEGLĄDARKA BEZ OKNA: na Windows rysuje kartą (ANGLE D3D11, ~60 kl./s); swiftshader (procesor) dawał ~4 kl./s i
 *    pełne nagranie „z lagami” — `OTAKOS_NOCNY_GL=swiftshader` wraca do niego. `okno: true` = widoczne okno z kartą.
 * ⚠️ DUCH PO RESTARCIE: bieg „robi” bez pracy w pamięci = błąd z powodem (przeglądarka padła razem z mostem).
 * 🎼 SZTAFETA MUZYCZNA (Krok M1, 2026-12-19): Towarzysz w wpisie Księgi zamawia brzmienie (`wpis.muzyka`); po montażu most
 *    robi z niego utwór lokalnym ACE-Music Flash (`cfg.muzyka.zrobUtwor` → album „RooM Companion”), wpina go w projekt
 *    pokoju (`ksiega.ustawUtwor`), a NASTĘPNY bieg dostaje go w adresie gry (`?muzyka=`) — gra go we wszystkich pokojach,
 *    więc słychać go też w nagraniu i montażu Zebry. `muzyka: false` = bez nowego utworu. Utwór nie wyszedł = bieg i tak
 *    jest gotowy, powód w `uwagaMuzyki`.
 * Sondaż dla Nocnej Zmiany: `GET /api/nocny-bieg/:id` → `stan: trwa | gotowe | blad` (kształt `czekajNa: 'sondaz'`).
 */
import { podmien } from './PokojeSwiatow.js';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

export const SWIAT_DOMYSLNY = 'one-jo-puso', POKOJ_DOMYSLNY = 'mini-katedra';
export const SILNIKI = ['lokalny', 'gemini', 'groq', 'gpt'];
const SLOWO = /^[a-z0-9][a-z0-9-]{0,63}$/;
const ID = /^nb-\d{8}-\d{6}-[a-f0-9]{6}$/;
/** Adres utworu — ten sam kształt, co `MUZYKA` w grze (`src/silnik/manifest.ts`). */
export const ADRES_MUZYKI = /^muzyka:[^\\:*?"<>|]{1,300}\.(mp3|ogg|wav|m4a)$/i;
export const MAX_BIEGOW = 50;

/**
 * 🌍 Język „na zmianę” (Suweren 2026-12-19: filmy „w wersji angielskiej dla szerszego grona” — PL i EN na przemian):
 * przeciwny do języka ostatniego biegu; bez historii EN. Czyste (test). `biegi` w kolejności zapisu (najstarszy pierwszy).
 */
export const JEZYKI_BIEGU = ['na-zmiane', 'pl', 'en'];
export function jezykNaZmiane(biegi = []) {
    const ostatni = [...biegi].reverse().find((b) => ['pl', 'en'].includes(b?.parametry?.jezyk))?.parametry.jezyk;
    return ostatni === 'en' ? 'pl' : 'en';
}

/** Parametry biegu z zapytania — czyste (test). Zły świat/pokój/silnik = wyjątek z powodem. */
export function oczyscParametry(b = {}) {
    const swiat = String(b.swiat ?? SWIAT_DOMYSLNY).trim(), pokoj = String(b.pokoj ?? POKOJ_DOMYSLNY).trim();
    if (!SLOWO.test(swiat) || !SLOWO.test(pokoj)) throw new Error('Świat i pokój: małe litery, cyfry i „-”.');
    const silnik = String(b.silnik ?? 'lokalny');
    if (!SILNIKI.includes(silnik)) throw new Error(`Silnik: ${SILNIKI.join(', ')}.`);
    const model = typeof b.model === 'string' ? b.model.trim().slice(0, 120) : '';
    if (silnik === 'lokalny' && !model) throw new Error('Silnik lokalny potrzebuje modelu Ollamy (np. gemma4:e4b).');
    const n = Math.round(Number(b.limit));
    const limit = Number.isFinite(n) && n > 0 ? Math.min(250, Math.max(10, n)) : 120;
    const m = Math.round(Number(b.maxMinut));
    const maxMinut = Number.isFinite(m) && m > 0 ? Math.min(240, Math.max(5, m)) : 90;
    return {
        swiat, pokoj, silnik, model, limit, maxMinut,
        jezyk: b.jezyk === 'en' ? 'en' : 'pl', okno: b.okno === true, montuj: b.montuj !== false,
        narrator: typeof b.narrator === 'string' && SLOWO.test(b.narrator) ? b.narrator : 'zebra',
        muzyka: b.muzyka !== false && b.muzyka !== 'nie',   // 🎼 Nocna Zmiana pisze „tak”/„nie”
        muzykaSztafety: typeof b.muzykaSztafety === 'string' && ADRES_MUZYKI.test(b.muzykaSztafety) ? b.muzykaSztafety : null,
    };
}

/** Adres gry dla biegu — czyste (test). */
export function zapytanieGry(p) {
    const q = new URLSearchParams({ jezyk: p.jezyk, swiat: p.swiat, pokoj: p.pokoj, towarzysz: '1', nocny: '1', limit: String(p.limit) });
    if (p.muzykaSztafety) q.set('muzyka', p.muzykaSztafety);
    return `/apki/swiaty-katedry/?${q}`;
}

/** Ustawienia Towarzysza wkładane do świeżej przeglądarki — czyste (test). Bez kluczy. */
export function ustawieniaGry(p, teraz = new Date()) {
    return { silnik: p.silnik, model: p.model, adres: '', skorka: 'pierwotna', postac: 'kapitan', cialoAI: 'los', zapamietajKlucz: false, sparowano: teraz.toISOString() };
}

/** 🎼 Utwór sztafety dla nowego biegu: ostatni bieg, który go zrobił — czyste (test). `biegi` od najstarszego. */
export function utworSztafety(biegi = []) {
    const a = [...biegi].reverse().find((b) => ADRES_MUZYKI.test(b?.utwor?.adres ?? ''))?.utwor.adres;
    return a ?? null;
}

/** Czy bieg w grze się domknął: koniec + Księga zrobiona + nagrywarka odesłała ostatni odcinek — czyste (test). */
export function biegDomkniety(b) {
    return !!(b && b.koniec && (b.final === 'gotowe' || b.final === 'blad') && !b.nagrywa);
}

/**
 * @param {{ katalog: string, adresMostu: string, otworz: (o:{okno:boolean}) => Promise<any>,
 *   zebra?: { zlec: Function, paczka: Function }, ksiega?: { stan: Function, ustawUtwor?: Function },
 *   muzyka?: { zrobUtwor: Function }, szyna?: any,
 *   odstepMs?: number, teraz?: () => Date }} cfg
 */
export function utworzNocnyBieg(cfg) {
    const KAT = cfg.katalog, PLIK = path.join(KAT, 'biegi.json');
    const odstep = cfg.odstepMs ?? 3000;
    const teraz = cfg.teraz ?? (() => new Date());
    const wPamieci = new Set();
    let zapis = Promise.resolve();
    const nadaj = (tresc, rodzaj = 'praca') => cfg.szyna?.nadaj?.({ agent: 'Nocny Bieg', rodzaj, tresc })?.catch?.(() => {});

    async function czytaj() {
        const l = await fs.readFile(PLIK, 'utf8').then((t) => JSON.parse(t), () => []);
        return Array.isArray(l) ? l : [];
    }
    function zmien(id, fn) {
        const krok = zapis.then(async () => {
            const l = await czytaj();
            const b = l.find((x) => x.id === id);
            if (!b) throw new Error(`Nie ma biegu ${id}.`);
            fn(b);
            await fs.mkdir(KAT, { recursive: true });
            const tmp = `${PLIK}.${process.pid}.tmp`;
            await fs.writeFile(tmp, JSON.stringify(l.slice(-MAX_BIEGOW), null, 2));
            await podmien(tmp, PLIK);   // Windows: EPERM, gdy plik ktoś właśnie czyta — ponawia
            return b;
        });
        zapis = krok.catch(() => {});
        return krok;
    }
    async function dodaj(b) {
        const krok = zapis.then(async () => {
            const l = await czytaj();
            l.push(b);
            await fs.mkdir(KAT, { recursive: true });
            await fs.writeFile(PLIK, JSON.stringify(l.slice(-MAX_BIEGOW), null, 2));
        });
        zapis = krok.catch(() => {});
        return krok;
    }
    /** Duch: „robi” bez pracy w tym procesie = przerwany. */
    const bezDucha = (b) => (b.stan === 'robi' && !wPamieci.has(b.id) ? { ...b, stan: 'blad', powod: b.powod ?? 'Bieg przerwany (restart mostu albo przeglądarka padła).' } : b);

    async function lista() { return (await czytaj()).map(bezDucha).reverse(); }
    async function bieg(id) {
        if (!ID.test(String(id))) throw new Error('Złe id biegu.');
        const b = (await czytaj()).find((x) => x.id === id);
        if (!b) throw new Error(`Nie ma biegu ${id}.`);
        return bezDucha(b);
    }
    /** Kształt sondażu Nocnej Zmiany. */
    async function sondaz(id) {
        const b = await bieg(id);
        return {
            stan: b.stan === 'robi' ? 'trwa' : b.stan === 'gotowe' ? 'gotowe' : 'blad', blad: b.powod ?? null, krok: b.etap,
            postep: `${b.kroki ?? 0} kroków · odcinki ${b.odcinki?.length ?? 0} · zmontowane ${(b.montaze ?? []).filter((m) => m.stan === 'gotowe').length}`,
            podsumowanie: b.podsumowanie ?? null, bieg: b,
        };
    }

    async function zacznij(body) {
        const p = oczyscParametry(body?.jezyk === 'na-zmiane' ? { ...body, jezyk: jezykNaZmiane(await czytaj()) } : body);
        if (body?.jezyk === 'na-zmiane') p.jezykNaZmiane = true;
        if (!p.muzykaSztafety && body?.muzykaSztafety !== null) p.muzykaSztafety = utworSztafety(await czytaj());
        if (wPamieci.size) throw Object.assign(new Error('Nocny Bieg już trwa — jeden naraz.'), { kod: 409 });
        const d = teraz(), dzien = d.toISOString().replace(/\D/g, '');
        const id = `nb-${dzien.slice(0, 8)}-${dzien.slice(8, 14)}-${crypto.randomBytes(3).toString('hex')}`;
        const b = { id, stan: 'robi', etap: 'start', parametry: p, start: d.toISOString(), kroki: 0, odcinki: [], koniec: null, final: null, montaze: [], wpis: null, projekt: null, utwor: null, uwagaMuzyki: null, powod: null, podsumowanie: null };
        wPamieci.add(id);
        await dodaj(b);
        nadaj(`🌙 ruszył: ${p.swiat}/${p.pokoj} · ${p.silnik}${p.model ? ` · ${p.model}` : ''} · limit ${p.limit} kroków · ${p.jezyk.toUpperCase()}${p.jezykNaZmiane ? ' (na zmianę)' : ''}${p.muzykaSztafety ? ' · 🎼 sztafeta' : ''}`);
        void przebieg(id, p).finally(() => wPamieci.delete(id));
        return b;
    }

    const spij = (ms) => new Promise((r) => setTimeout(r, ms));

    async function przebieg(id, p) {
        let przegladarka = null;
        try {
            przegladarka = await cfg.otworz({ okno: p.okno });
            const strona = await przegladarka.newPage();
            await strona.setViewport?.({ width: 1280, height: 720 });
            const origin = new URL(cfg.adresMostu).origin;
            // tylko na origin mostu i tylko gdy pusto — drzwi przeładowują stronę, a bieg żyje w sessionStorage gry
            await strona.evaluateOnNewDocument((o, u) => {
                if (location.origin !== o) return;
                if (!localStorage.getItem('room-companion:ustawienia')) localStorage.setItem('room-companion:ustawienia', u);
                if (localStorage.getItem('room-companion:ksiega-autobuduj') === null) localStorage.setItem('room-companion:ksiega-autobuduj', '0');
            }, origin, JSON.stringify(ustawieniaGry(p, teraz())));
            await zmien(id, (b) => { b.etap = 'bieg'; });
            await strona.goto(`${cfg.adresMostu}${zapytanieGry(p)}`, { waitUntil: 'load', timeout: 60_000 });
            const koniecCzasu = Date.now() + p.maxMinut * 60_000;
            let ostatni = null, zmiana = '';
            for (;;) {
                await spij(odstep);
                const g = await strona.evaluate(() => ({ stan: window.__gra?.stan ?? null, bledy: window.__gra?.bledy ?? [], bieg: window.__gra?.bieg ?? null })).catch(() => null);   // drzwi = nawigacja
                if (g?.stan === 'blad') throw new Error(`gra pokazała błąd: ${(g.bledy ?? []).join('; ').slice(0, 300) || 'bez opisu'}`);
                if (g?.bieg) {
                    ostatni = g.bieg;
                    const odcisk = `${ostatni.kroki}|${ostatni.odcinki?.length}|${ostatni.bledyOdcinkow?.length}|${ostatni.koniec}|${ostatni.final}`;
                    if (odcisk !== zmiana) { zmiana = odcisk; await zmien(id, (b) => { b.kroki = ostatni.kroki; b.odcinki = ostatni.odcinki ?? []; b.bledyOdcinkow = ostatni.bledyOdcinkow ?? []; b.koniec = ostatni.koniec || null; b.final = ostatni.final; b.status = ostatni.status || null; }); }
                    if (biegDomkniety(ostatni)) break;
                }
                if (Date.now() > koniecCzasu) {
                    // czas minął: odcinek, który się nagrywa, i tak jest w drodze — dajemy mu chwilę, potem zamykamy
                    await zmien(id, (b) => { b.koniec = b.koniec ?? `⏱️ Minęło ${p.maxMinut} min — przeglądarka zamknięta.`; });
                    break;
                }
            }
            await przegladarka.close().catch(() => {});
            przegladarka = null;
            const b0 = await bieg(id);
            nadaj(`🌙 bieg skończony: ${b0.kroki} kroków, ${b0.odcinki.length} odcinków · ${b0.koniec ?? ''}`);

            // 📜 Księga: wpis i projekt z tego biegu (gra wysłała je sama)
            let wpisBiegu = null;
            if (cfg.ksiega) {
                const k = await cfg.ksiega.stan().catch(() => null);
                // 2026-12-17 na żywo: bieg bez nagrania zostawił wpis z `eskapada: null` — wtedy wpis tego biegu = po starcie, te same kroki
                const wpis = (k?.wpisy ?? []).find((w) => w.eskapada && b0.odcinki.includes(w.eskapada))
                    ?? (k?.wpisy ?? []).find((w) => String(w.czas) >= b0.start && w.kroki === b0.kroki) ?? null;
                const projekt = wpis ? (k?.projekty ?? []).find((x) => x.wpis === wpis.id) ?? null : null;
                wpisBiegu = wpis;
                await zmien(id, (b) => { b.wpis = wpis?.id ?? null; b.projekt = projekt ? { id: projekt.id, tytul: projekt.tytul ?? null } : null; });
            }

            // 🦓 Zebra: komentarz + montaż każdego odcinka, po kolei
            if (p.montuj && cfg.zebra && b0.odcinki.length) {
                await zmien(id, (b) => { b.etap = 'montaz'; b.montaze = b0.odcinki.map((e) => ({ id: e, stan: 'czeka', powod: null })); });
                for (const e of b0.odcinki) {
                    let stanM = 'robi', powod = null;
                    try {
                        // gra odsyła nagranie chwilę po końcu — czekamy, aż paczka będzie gotowa (≤ 3 min)
                        for (let i = 0; i < 60; i++) { const q = await cfg.zebra.paczka(e); if (q.stan === 'gotowa') break; if (q.stan === 'blad') throw new Error(q.powod ?? 'paczka eskapady z błędem'); await spij(odstep); }
                        await cfg.zebra.zlec(e, { narrator: p.narrator, jezyk: p.jezyk });
                        for (let i = 0; i < 2400; i++) {   // ≤ ~2 h przy odstępie 3 s
                            await spij(odstep);
                            const z = (await cfg.zebra.paczka(e)).zebra;
                            if (z?.stan === 'gotowe') { stanM = 'gotowe'; break; }
                            if (z?.stan === 'blad') throw new Error(z.powod ?? 'montaż padł');
                        }
                        if (stanM !== 'gotowe') throw new Error('montaż nie skończył się w 2 h');
                    } catch (err) { stanM = 'blad'; powod = err.message; }
                    await zmien(id, (b) => { const m = b.montaze.find((x) => x.id === e); if (m) { m.stan = stanM; m.powod = powod; } });
                }
            }
            // 🎼 Sztafeta: utwór z zamówienia Towarzysza (po montażu — karta wolna od Zebry i przeglądarki)
            if (p.muzyka && cfg.muzyka) {
                let utwor = null, uwaga = null;
                if (!wpisBiegu) uwaga = 'bez wpisu w Księdze — nie ma zamówienia muzyki';
                else if (!wpisBiegu.muzyka?.opis) uwaga = 'Towarzysz nie zamówił muzyki w wpisie';
                else {
                    await zmien(id, (b) => { b.etap = 'muzyka'; });
                    nadaj(`🎼 sztafeta: robię utwór „${wpisBiegu.muzyka.tytul || 'bez tytułu'}” (${wpisBiegu.muzyka.opis.slice(0, 120)})`);
                    try {
                        const m = await cfg.muzyka.zrobUtwor({ opis: wpisBiegu.muzyka.opis, tytul: wpisBiegu.muzyka.tytul, zrodlo: { bieg: id, wpis: wpisBiegu.id, model: p.model || p.silnik } });
                        utwor = { adres: m.adres, tytul: m.tytul, nr: m.nr, liczylS: m.liczylS };
                        if (cfg.ksiega?.ustawUtwor) {
                            const u = await cfg.ksiega.ustawUtwor(wpisBiegu.id, m.adres).catch((e) => ({ uwaga: e.message }));
                            if (u?.uwaga) uwaga = u.uwaga;
                        }
                    } catch (e) { uwaga = e.message; }
                }
                await zmien(id, (b) => { b.utwor = utwor; b.uwagaMuzyki = uwaga; });
            }
            const b1 = await bieg(id);
            const zmontowane = b1.montaze.filter((m) => m.stan === 'gotowe').length;
            const podsumowanie = [
                `${b1.kroki} kroków`, `${b1.odcinki.length} odcinków`, p.montuj ? `zmontowane ${zmontowane}/${b1.odcinki.length}` : 'bez montażu',
                b1.bledyOdcinkow?.length ? `⚠️ ${b1.bledyOdcinkow.length} odcinek nie dotarł (${b1.bledyOdcinkow.map((x) => `${x.pokoj}: ${x.tekst}`).join('; ').slice(0, 300)})` : null,
                b1.wpis ? '📜 wpis w Księdze' : '📜 bez wpisu', b1.projekt ? `projekt „${b1.projekt.tytul}”` : null,
                p.muzykaSztafety ? '🎼 grał utwór sztafety' : null,
                b1.utwor ? `🎼 nowy utwór #${b1.utwor.nr} „${b1.utwor.tytul ?? ''}” (${b1.utwor.liczylS} s)` : null,
                b1.uwagaMuzyki ? `🎼 ⚠️ ${b1.uwagaMuzyki}` : null,
            ].filter(Boolean).join(' · ');
            const bezNiczego = !b1.odcinki.length && !b1.wpis;
            await zmien(id, (b) => {
                b.etap = 'koniec'; b.podsumowanie = podsumowanie; b.zakonczono = teraz().toISOString();
                b.stan = bezNiczego ? 'blad' : 'gotowe';
                if (bezNiczego) b.powod = b.powod ?? 'Bieg nie zostawił ani odcinka, ani wpisu (model? nagrywarka? zajrzyj w status gry).';
            });
            nadaj(`🌙 ${bezNiczego ? '⚠️' : '✅'} ${podsumowanie}`, bezNiczego ? 'blad' : 'praca');
        } catch (e) {
            await zmien(id, (b) => { b.stan = 'blad'; b.powod = e.message; b.zakonczono = teraz().toISOString(); }).catch(() => {});
            nadaj(`🌙 ⚠️ ${e.message}`, 'blad');
        } finally {
            if (przegladarka) await przegladarka.close().catch(() => {});
        }
    }

    const trwa = () => wPamieci.size > 0;
    return { zacznij, lista, bieg, sondaz, trwa, czekaj: () => zapis };
}

export function zamontujTrasyNocnegoBiegu(app, N) {
    const blad = (res, e) => res.status(e.kod ?? (/^Nie ma biegu/.test(e.message) ? 404 : 400)).json({ success: false, message: e.message });
    app.get('/api/nocny-bieg', async (_req, res) => { try { res.json({ success: true, trwa: N.trwa(), biegi: await N.lista(), silniki: SILNIKI }); } catch (e) { blad(res, e); } });
    app.post('/api/nocny-bieg', async (req, res) => {
        try { const b = await N.zacznij(req.body ?? {}); res.json({ success: true, bieg: b, sondaz: `/api/nocny-bieg/${b.id}` }); } catch (e) { blad(res, e); }
    });
    app.get('/api/nocny-bieg/:id', async (req, res) => { try { res.json({ success: true, ...(await N.sondaz(req.params.id)) }); } catch (e) { blad(res, e); } });
}

export default { utworSztafety, ADRES_MUZYKI, jezykNaZmiane, JEZYKI_BIEGU, utworzNocnyBieg, zamontujTrasyNocnegoBiegu, oczyscParametry, zapytanieGry, ustawieniaGry, biegDomkniety, SILNIKI };
