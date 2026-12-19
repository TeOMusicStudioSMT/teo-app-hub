/**
 * 📜 Księga Wpisów i Projektów AI (Suweren 2026-12-17) — RooM Companion, gra `_OtakOs_Apki/swiaty-katedry`.
 *
 * Na koniec biegu Towarzysz (model AI) wpisuje się do Księgi: wrażenia, najciekawsze, najtrudniejsze. Fakty biegu
 * (podpis modelu, kroki, odkrycia, pokoje) i data idą z GRY, nie z odpowiedzi modelu. W tym samym kroku zostawia
 * BLUEPRINT następnego pokoju = zamówienie Kreatora {tytuł, opis, motyw, 1–2 mechaniki} + ziarno z gry.
 *
 * ⚠️ Most NIE generuje pokoju: generator żyje w grze (`src/silnik/generator.ts`). „🔨 Zbuduj” w grze liczy manifest
 *    z blueprintu i przysyła go tutaj → `PokojeSwiatow.utworz` (walidator, spójność z dyskiem, łańcuch, dist).
 *    Most sprawdza, że manifest należy do TEGO projektu (id, świat, `autor_zmiany` = „Kreator <kod blueprintu>”).
 * ⚠️ Projekt czeka na człowieka albo na przełącznik „AI od razu buduje pokój” w grze (domyślnie wyłączony).
 *
 * Pliki: `<katalog>/wpisy.json` {wpisy}, `<katalog>/projekty.json` {projekty}; zapis po kolei, atomowo.
 * Stany projektu: czeka → zbudowany | odrzucony.
 */
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { podmien } from './PokojeSwiatow.js';

const TU = path.dirname(fileURLToPath(import.meta.url));
const POLSKIE = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/;

/** 🌐 Domyślna nakładka EN: generator gry w osobnym procesie EN (ten sam co Budowniczego). */
async function nakladkaEnDomyslna(o) {
    const { generatorWProcesie } = await import('./BudowniczyPokojow.js');
    return generatorWProcesie({ skrypt: path.join(TU, '..', 'scripts', 'budowniczy', 'generator.mjs') }).nakladkaEn(o);
}

export const SWIAT_PROJEKTOW = 'projekty-ai';
/** Mechaniki Kreatora gry (`MECHANIKI` w src/silnik/generator.ts) — bliźniak; nowa mechanika w grze → dopisz tu. */
export const MECHANIKI = ['zagadka', 'pokretlo', 'kurs', 'receptura', 'znicz', 'skarb', 'lustra'];
export const LIMITY = { wpisow: 500, projektow: 300, wrazenia: 600, pole: 300, tytul: 60, opis: 300, pokojow: 20 };
const WERSJA_GENERATORA = 1;
const ID_POKOJU = /^[a-z0-9][a-z0-9-]{0,47}$/;
const ID_ESKAPADY = /^esk-[a-z0-9-]{1,80}$/;

const blad = (kod, message, dodatki = {}) => Object.assign(new Error(message), { kod, ...dodatki });
const napis = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const calkowita = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null);

export const kodBlueprintu = (b, ziarno) => `g${WERSJA_GENERATORA}.${b.motyw}.${b.mechaniki.join('+')}.${ziarno >>> 0}`;

/** Czyste (test): blueprint + ziarno → {blueprint, bledy}. Wspólne dla gry (finał biegu) i Budowniczego. */
export function oczyscBlueprint(b, ziarnoSurowe) {
    const bp = { tytul: napis(b?.tytul, LIMITY.tytul), opis: napis(b?.opis, LIMITY.opis), motyw: String(b?.motyw ?? ''), mechaniki: Array.isArray(b?.mechaniki) ? b.mechaniki.map(String) : [] };
    // 🌐 słowa po angielsku — nieobowiązkowe (nakładka EN pokoju); z polskimi literami to nie angielski
    const tytulEn = napis(b?.tytulEn, LIMITY.tytul), opisEn = napis(b?.opisEn, LIMITY.opis);
    if (tytulEn.length >= 3 && !POLSKIE.test(tytulEn)) bp.tytulEn = tytulEn;
    if (opisEn && !POLSKIE.test(opisEn)) bp.opisEn = opisEn;
    const ziarno = Number.isInteger(ziarnoSurowe) && ziarnoSurowe >= 0 && ziarnoSurowe <= 0xffffffff ? ziarnoSurowe : null;
    const zle = [];
    if (bp.tytul.length < 3) zle.push('blueprint.tytul: 3–60 znaków');
    if (!/^[a-z]{2,24}$/.test(bp.motyw)) zle.push('blueprint.motyw: id wyglądu');
    if (bp.mechaniki.length < 1 || bp.mechaniki.length > 2 || new Set(bp.mechaniki).size !== bp.mechaniki.length || bp.mechaniki.some((m) => !MECHANIKI.includes(m))) zle.push(`blueprint.mechaniki: 1–2 różne z ${MECHANIKI.join(', ')}`);
    if (ziarno === null) zle.push('ziarno: liczba całkowita 0…4294967295 (z gry)');
    return { blueprint: zle.length ? null : bp, bledy: zle };
}

/**
 * ♟️ ACH SQUER (A3): wynik areny Kratko-Achy — druga faza biegu Towarzysza (czyste, test). Zły kształt = brak pola
 * (wpis i tak przechodzi: arena jest dodatkiem do faktów, nie warunkiem wpisu).
 */
export function oczyscArene(a) {
    if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
    if (!['wygrana', 'porazka', 'remis'].includes(a.wynik)) return null;
    return {
        wynik: a.wynik, zasady: a.zasady === 'ruch' || a.zasady === 'taktyczny' ? a.zasady : 'adventure',
        ziarno: calkowita(a.ziarno, 0xffffffff) ?? 0, tury: calkowita(a.tury, 1000) ?? 0,
        cel: napis(a.cel, 60), przedmiot: napis(a.przedmiot, 120),
        ruchyModelu: calkowita(a.ruchyModelu, 10_000) ?? 0, zapasy: calkowita(a.zapasy, 10_000) ?? 0,
        // 🏅 ACH SQUER A5d — tryb taktyczny: Chwała, miejsce w rankingu, odwiedzone budowle, wzorzec ruchu (strzałki)
        ...(a.zasady === 'taktyczny' ? {
            chwala: calkowita(a.chwala, 1000) ?? 0, miejsce: calkowita(a.miejsce, 4) ?? 0, budowle: calkowita(a.budowle, 3) ?? 0,
            ...(napis(a.wzorzec, 12) ? { wzorzec: napis(a.wzorzec, 12) } : {}),
        } : {}),
    };
}

/** Czyste (test): ciało POST z gry → {wpis, blueprint, ziarno} albo wyjątek 400 z listą błędów. */
export function oczyscZgloszenie(c) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) throw blad(400, 'zgłoszenie ma być obiektem JSON');
    const bledy = [];
    const f = c.fakty ?? {};
    const fakty = {
        model: napis(f.model, 160), kroki: calkowita(f.kroki, 100_000), odkrycia: calkowita(f.odkrycia, 100_000), koniec: napis(f.koniec, 200),
        pokoje: Array.isArray(f.pokoje) ? f.pokoje.map((p) => napis(p, 80)).filter(Boolean).slice(0, LIMITY.pokojow) : [],
    };
    const arena = oczyscArene(f.arena);
    if (arena) fakty.arena = arena;
    if (!fakty.model) bledy.push('fakty.model: podpis modelu');
    if (fakty.kroki === null) bledy.push('fakty.kroki: liczba całkowita ≥ 0');
    if (fakty.odkrycia === null) bledy.push('fakty.odkrycia: liczba całkowita ≥ 0');
    const w = c.wpis ?? {};
    const wpis = { wrazenia: napis(w.wrazenia, LIMITY.wrazenia), najciekawsze: napis(w.najciekawsze, LIMITY.pole), najtrudniejsze: napis(w.najtrudniejsze, LIMITY.pole) };
    if (wpis.wrazenia.length < 10) bledy.push('wpis.wrazenia: co najmniej 10 znaków');
    const swiat = String(c.swiat ?? ''), pokoj = String(c.pokoj ?? '');
    if (swiat && !ID_POKOJU.test(swiat)) bledy.push('swiat: zły id');
    if (pokoj && !ID_POKOJU.test(pokoj)) bledy.push('pokoj: zły id');
    const eskapada = c.eskapada == null ? null : String(c.eskapada);
    if (eskapada !== null && !ID_ESKAPADY.test(eskapada)) bledy.push('eskapada: zły id');
    const jezyk = c.jezyk === 'en' ? 'en' : 'pl';
    let blueprint = null;
    const ziarno = Number.isInteger(c.ziarno) && c.ziarno >= 0 && c.ziarno <= 0xffffffff ? c.ziarno : null;
    if (c.blueprint != null) {
        const w = oczyscBlueprint(c.blueprint, c.ziarno);
        bledy.push(...w.bledy);
        blueprint = w.blueprint;
    }
    if (bledy.length) throw blad(400, 'zgłoszenie do Księgi nie przeszło sprawdzenia', { bledy });
    return { fakty, wpis, swiat, pokoj, eskapada, jezyk, blueprint, ziarno, uwagaBlueprintu: blueprint ? null : napis(c.uwagaBlueprintu, 300) || null, muzyka: oczyscMuzyke(c.muzyka) };
}

/**
 * 🎼 Czyste (test): brzmienie utworu sztafety z odpowiedzi Towarzysza → {tytul, opis} albo null. Nieobowiązkowe —
 * zły kształt nie odrzuca wpisu (to tylko zamówienie muzyki dla następnego biegu, Krok M1).
 */
export function oczyscMuzyke(m) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
    const opis = napis(m.opis, LIMITY.opis);
    return opis.length >= 10 ? { tytul: napis(m.tytul, LIMITY.tytul), opis } : null;
}

/** Adres utworu z albumu sztafety (`muzyka:RooM Companion/…`) — ten sam kształt, co MUZYKA w grze. */
export const ADRES_UTWORU = /^muzyka:[^\\:*?"<>|]{1,300}\.(mp3|ogg|wav|m4a)$/i;
export const GLOSNOSC_UTWORU = 0.5;

export function utworzKsiegeAI(cfg) {
    const katalog = cfg.katalog;
    const pokoje = cfg.pokoje;            // PokojeSwiatow (utworz)
    const szyna = cfg.szyna ?? null;
    const teraz = cfg.teraz ?? (() => new Date());
    const pWpisow = path.join(katalog, 'wpisy.json'), pProjektow = path.join(katalog, 'projekty.json');

    let kolejka = Promise.resolve();
    const poKolei = (praca) => { const ta = kolejka.catch(() => {}).then(praca); kolejka = ta.catch(() => {}); return ta; };
    const czytaj = async (plik, pole) => { try { const d = JSON.parse(await fs.readFile(plik, 'utf8')); return Array.isArray(d?.[pole]) ? d[pole] : []; } catch { return []; } };
    async function zapisz(plik, pole, lista) {
        await fs.mkdir(katalog, { recursive: true });
        const tmp = `${plik}.${process.pid}.${Date.now()}.tmp`;
        await fs.writeFile(tmp, `${JSON.stringify({ [pole]: lista }, null, 2)}\n`, 'utf8');
        await podmien(tmp, plik);
    }
    const noweId = (przed) => `${przed}-${teraz().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex')}`;
    const wiesc = async (tresc) => { try { await szyna?.nadaj?.({ agent: 'swiaty', rodzaj: 'ksiega', tresc }); } catch { /* wieść */ } };

    return {
        async stan() { return { wpisy: await czytaj(pWpisow, 'wpisy'), projekty: await czytaj(pProjektow, 'projekty') }; },

        /** Wpis (+ projekt) z gry. */
        dodaj(cialo) {
            const z = oczyscZgloszenie(cialo);
            return poKolei(async () => {
                const czas = teraz().toISOString();
                const wpis = { id: noweId('w'), czas, ...z.fakty, ...z.wpis, swiat: z.swiat, pokoj: z.pokoj, eskapada: z.eskapada, jezyk: z.jezyk, projekt: null, uwagaBlueprintu: z.uwagaBlueprintu, muzyka: z.muzyka, utwor: null };
                let projekt = null;
                if (z.blueprint) {
                    projekt = { id: noweId('p'), czas, wpis: wpis.id, ...z.blueprint, ziarno: z.ziarno >>> 0, kod: kodBlueprintu(z.blueprint, z.ziarno), model: z.fakty.model, stan: 'czeka', pokoj: null, zbudowano: null, muzyka: z.muzyka, utwor: null };
                    wpis.projekt = projekt.id;
                    await zapisz(pProjektow, 'projekty', [projekt, ...await czytaj(pProjektow, 'projekty')].slice(0, LIMITY.projektow));
                }
                await zapisz(pWpisow, 'wpisy', [wpis, ...await czytaj(pWpisow, 'wpisy')].slice(0, LIMITY.wpisow));
                await wiesc(`📜 ${z.fakty.model} wpisał się do Księgi (${z.fakty.kroki} kroków)${projekt ? ` i zostawił projekt „${projekt.tytul}”` : ''}.`);
                return { wpis, projekt };
            });
        },

        /** 🏗️ Projekt bez wpisu (Budowniczy Pokojów): blueprint + ziarno → projekt „czeka” z autorem. */
        dodajProjekt({ blueprint, ziarno, model, autor }) {
            const w = oczyscBlueprint(blueprint, ziarno);
            if (!w.blueprint) throw blad(400, 'projekt nie przeszedł sprawdzenia', { bledy: w.bledy });
            return poKolei(async () => {
                const czas = teraz().toISOString();
                const projekt = { id: noweId('p'), czas, wpis: null, autor: napis(autor, 60) || null, ...w.blueprint, ziarno: ziarno >>> 0, kod: kodBlueprintu(w.blueprint, ziarno), model: napis(model, 160) || '—', stan: 'czeka', pokoj: null, zbudowano: null };
                await zapisz(pProjektow, 'projekty', [projekt, ...await czytaj(pProjektow, 'projekty')].slice(0, LIMITY.projektow));
                await wiesc(`🏗️ ${projekt.autor ?? 'Budowniczy'} zostawił projekt „${projekt.tytul}”.`);
                return { projekt };
            });
        },

        /** 🔨 Gra zbudowała pokój z blueprintu → most go stawia (świat projektów). */
        zbudowany(id, manifest) {
            return poKolei(async () => {
                const lista = await czytaj(pProjektow, 'projekty');
                const p = lista.find((x) => x.id === id);
                if (!p) throw blad(404, `nie ma projektu „${id}”`);
                if (p.stan !== 'czeka') throw blad(409, `projekt jest już ${p.stan}`);
                if (manifest?.id !== p.id || manifest?.swiat !== SWIAT_PROJEKTOW) throw blad(400, `manifest ma mieć id „${p.id}” i świat „${SWIAT_PROJEKTOW}”`);
                if (!String(manifest.autor_zmiany ?? '').startsWith(`Kreator ${p.kod}`)) throw blad(400, `manifest nie pochodzi z tego blueprintu (oczekiwano „Kreator ${p.kod}”)`);
                // 🌐 nakładka EN (Suweren 2026-12-18): bez niej pokój w angielskiej grze stałby po polsku. Nie wyszła = pokój
                // i tak staje (po polsku), a powód idzie w wieść — nie blokujemy ✓ tłumaczeniem.
                // 🎼 utwór sztafety (już wygenerowany) wygrywa z muzyką, którą generator dobrał do wyglądu
                if (p.utwor) manifest = { ...manifest, muzyka: { plik: p.utwor, glosnosc: manifest.muzyka?.glosnosc ?? GLOSNOSC_UTWORU } };
                let nakladkaEn = null, uwagaEn = null;
                try {
                    const bp = { tytul: p.tytul, opis: p.opis, motyw: p.motyw, mechaniki: p.mechaniki, ...(p.tytulEn ? { tytulEn: p.tytulEn } : {}), ...(p.opisEn ? { opisEn: p.opisEn } : {}) };
                    const n = await (cfg.nakladkaEn ?? nakladkaEnDomyslna)({ blueprint: bp, ziarno: p.ziarno, id: p.id, pl: manifest });
                    if (n?.ok) nakladkaEn = n.nakladka; else uwagaEn = (n?.bledy ?? ['brak odpowiedzi']).join('; ');
                } catch (e) { uwagaEn = e.message; }
                const w = await pokoje.utworz(SWIAT_PROJEKTOW, p.id, manifest, {
                    nakladkaEn,
                    opis: `📜 Projekt AI (${p.model}): ${p.tytul}`,
                    swiatInfo: { nazwa: 'Projekty AI', opis: 'Pokoje zaprojektowane przez Towarzyszy AI w Księdze Projektów.', en: { nazwa: 'AI Projects', opis: 'Rooms designed by AI Companions in the Project Book.' } },
                });
                p.stan = 'zbudowany'; p.pokoj = p.id; p.zbudowano = teraz().toISOString();
                await zapisz(pProjektow, 'projekty', lista);
                await wiesc(`🔨 Zbudowany pokój z Księgi: ${p.tytul}.${uwagaEn ? ` 🌐 Bez wersji EN: ${uwagaEn}` : ''}`);
                return { projekt: p, swiat: SWIAT_PROJEKTOW, pokoj: p.id, dist: w.dist };
            });
        },

        /**
         * 🎼 Utwór sztafety gotowy (NocnyBieg po biegu) → wpis i jego projekt dostają `utwor`. Projekt jeszcze czeka =
         * `zbudowany` wpisze muzykę do manifestu; pokój już stoi = most dopisuje ją nową wersją (ta sama droga co każda
         * zmiana pokoju: walidator, biblioteka muzyki). Pokój nie przyjął = utwór zostaje na wpisie, powód w `uwaga`.
         */
        ustawUtwor(wpisId, adres) {
            if (!ADRES_UTWORU.test(String(adres ?? ''))) return Promise.reject(blad(400, `zły adres utworu „${adres}”`));
            return poKolei(async () => {
                const wpisy = await czytaj(pWpisow, 'wpisy');
                const w = wpisy.find((x) => x.id === wpisId);
                if (!w) throw blad(404, `nie ma wpisu „${wpisId}”`);
                w.utwor = adres;
                await zapisz(pWpisow, 'wpisy', wpisy);
                let projekt = null, uwaga = null;
                if (w.projekt) {
                    const lista = await czytaj(pProjektow, 'projekty');
                    projekt = lista.find((x) => x.id === w.projekt) ?? null;
                    if (projekt) {
                        projekt.utwor = adres;
                        await zapisz(pProjektow, 'projekty', lista);
                        if (projekt.stan === 'zbudowany' && pokoje?.pokoj && pokoje?.zapisz) {
                            try {
                                const b = await pokoje.pokoj(SWIAT_PROJEKTOW, projekt.pokoj);
                                await pokoje.zapisz(SWIAT_PROJEKTOW, projekt.pokoj, { ...b.manifest, muzyka: { plik: adres, glosnosc: b.manifest.muzyka?.glosnosc ?? GLOSNOSC_UTWORU } },
                                    { wersjaBazowa: b.wersja, autor: 'Sztafeta muzyczna', opis: '🎼 utwór sztafety z biegu' });
                            } catch (e) { uwaga = `pokój nie przyjął muzyki: ${e.message}`; }
                        }
                    }
                }
                return { wpis: w, projekt, uwaga };
            });
        },

        odrzuc(id) {
            return poKolei(async () => {
                const lista = await czytaj(pProjektow, 'projekty');
                const p = lista.find((x) => x.id === id);
                if (!p) throw blad(404, `nie ma projektu „${id}”`);
                if (p.stan !== 'czeka') throw blad(409, `projekt jest już ${p.stan}`);
                p.stan = 'odrzucony';
                await zapisz(pProjektow, 'projekty', lista);
                return { projekt: p };
            });
        },

        /** Wpis, który zamknął daną eskapadę (ostatnia strona Żywej Księgi) — albo null. */
        async wpisEskapady(eskapada) {
            return (await czytaj(pWpisow, 'wpisy')).find((w) => w.eskapada === eskapada) ?? null;
        },
    };
}

export function zamontujTrasyKsiegiAI(app, K) {
    const ok = (res, praca) => Promise.resolve().then(praca).then((w) => res.json({ success: true, ...w }))
        .catch((e) => res.status(Number.isInteger(e.kod) ? e.kod : 500).json({ success: false, message: e.message, ...(e.bledy ? { bledy: e.bledy } : {}) }));
    // ⚠️ Montować PRZED trasami pokojów: GET /api/swiaty-katedry/:swiat/:pokoj przesłoniłby /ksiega/…
    app.get('/api/swiaty-katedry/ksiega', (_req, res) => ok(res, () => K.stan()));
    app.post('/api/swiaty-katedry/ksiega', (req, res) => ok(res, () => K.dodaj(req.body)));
    app.get('/api/swiaty-katedry/ksiega/eskapada/:id', (req, res) => ok(res, async () => ({ wpis: await K.wpisEskapady(req.params.id) })));
    app.post('/api/swiaty-katedry/ksiega/projekt/:id/zbudowany', (req, res) => ok(res, () => K.zbudowany(req.params.id, req.body?.manifest)));
    app.post('/api/swiaty-katedry/ksiega/projekt/:id/odrzuc', (req, res) => ok(res, () => K.odrzuc(req.params.id)));
}
