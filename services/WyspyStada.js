/**
 * 🏝️ WYSPY STADA (Suweren 2026-12-25: „Stado może przygotowywać po jednej krainie dziennie”).
 *
 * TeOgochi wymyślają Wyspę Dnia do TeoQuest. MODEL PISZE I WYBIERA Z LIST (zguba, legenda, nazwy, wrogowie, krajobraz, pora), a MAPĘ,
 * TEREN I SIŁĘ WROGÓW UKŁADA KOD. Zasady, listy, prośba i brama są w GRZE (`src/dzien/przepis.mjs`, `src/dane/wyspa-dnia.json`,
 * `src/dzien/proba.ts`): most czyta je w chwili pracy, bliźniaka nie ma.
 *
 * Droga: raz na noc jedna wyspa (autorzy na zmianę, tylko wykluci) albo `POST /api/teoquest/wyspy/zaproponuj {temat?, autor?}` → historia,
 * potem miejsca i walki, a poprawki tylko w zepsutych polach → korekta językowa → 🚦 BRAMA: gra sama sprawdza, że da się dojść do wszystkiego, że krąg otwierają
 * dopiero latarnie i że AUTO wygrywa trzema różnymi drużynami (za trudna mieszanka = łagodniejsza wyspa, `sila`) → dwa zdjęcia z gry → 📥 Izba
 * zgód (źródło `wyspy`, ✓/✕ także z telefonu) → ✓ wkłada przepis do `public|dist/wyspy-dnia/dzis.json`. Od tej chwili to dzisiejsza wyspa,
 * także dla gości i w następnej paczce gry. Szkic można przejść przy Katedrze: `/apki/teoquest/?wyspa=<id>`. Bez decyzji 7 dni = `wygasla`.
 */
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import { pathToFileURL } from 'url';
import { execFile } from 'child_process';
import { slug } from './LupyStada.js';

/** Kto wymyśla i co wnosi. Kolejność = kolejność nocy. */
export const AUTORZY = { pionek: 'projektant gier: wyspa ma zaskoczyć i zachęcić, żeby po niej chodzić', kronikarz: 'kronikarz: opowiada małą historię miejsca', paleta: 'malarka: patrzy na barwy i kształty', aktor: 'aktor: każde miejsce ma charakter, jakby było postacią' };
export const IMIONA = { pionek: 'Pionek', kronikarz: 'Kronikarz', paleta: 'Paleta', aktor: 'Aktor' };
export const WAZNOSC_DNI = 7, XP_ZA_PRZYJECIE = 25, NAJWYZEJ_CZEKA = 3, ID = /^d-[0-9a-f]{8}$/, SILY = [1, 0.85, 0.7], MAP = 4;
const blad = (status, message) => Object.assign(new Error(message), { status });
const wylowJson = (t) => { const s = String(t ?? '').replace(/<think>[\s\S]*?<\/think>/gi, ''), a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; } };
/** Ta sama szansa co w grze: z ziarna, żeby wyspę dało się ułożyć drugi raz tak samo. */
export function losowy(ziarno) { let x = ziarno >>> 0; return () => { x = (x + 0x6d2b79f5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Wszystkie teksty wyspy z numerami: na nich pracuje korekta. */
export const linie = (p) => [['nazwa wyspy', p.nazwa], ['wstęp', p.wstep], ...p.legenda.map((x, i) => [`legenda ${i + 1}`, x]), ...p.miejsca.map((m) => ['miejsce', m.nazwa]), ...p.walki.flatMap((w) => [['tytuł walki', w.tytul], ['po walce', w.po]]), ['koniec', p.koniec]].map(([co, o], i) => ({ nr: i + 1, co, o }));
export const promptKorekty = (p) => `Popraw językowo teksty z gry, linia po linii: błędy gramatyczne po polsku (odmiana, rodzaj, szyk) i nienaturalny angielski. Nie zmieniaj sensu, nie dodawaj zdań.
${linie(p).map((x) => `${x.nr}. ${x.co}\n   PL: ${x.o.pl}\n   EN: ${x.o.en}`).join('\n')}

Oddaj SAM JSON: {"poprawki":[{"nr":1,"pl":"cała linia po polsku","en":"cała linia po angielsku"}]}. Tylko linie, które naprawdę tego potrzebują. Gdy wszystko jest dobrze: {"poprawki":[]}`;
/** Poprawki wchodzą pojedynczo i tylko te, po których wyspa dalej przechodzi zasady. */
export function wnies(przepis, poprawki, bledy) {
    let p = structuredClone(przepis), ile = 0; for (const x of (Array.isArray(poprawki) ? poprawki : []).slice(0, 12)) { const n = structuredClone(p), l = linie(n).find((y) => y.nr === Number(x?.nr)), pl = String(x?.pl ?? '').replace(/\s+/g, ' ').trim(), en = String(x?.en ?? '').replace(/\s+/g, ' ').trim(); if (!l || !pl || !en || (pl === l.o.pl && en === l.o.en) || pl.length > l.o.pl.length * 1.5 + 12) continue; Object.assign(l.o, { pl, en }); if (bledy(n).length) continue; p = n; ile++; }
    return { przepis: p, ile };
}
/** 🚦 Brama gry w osobnym procesie: mapa liczy się raz, przy wczytaniu, więc każda wyspa dostaje swój. */
export const bramaGry = (katalogGry) => (przepis, plik) => new Promise((ok) => {
    fsSync.writeFileSync(plik, JSON.stringify(przepis)); execFile(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(katalogGry, 'src', 'dzien', 'proba.ts'), plik], { cwd: katalogGry, timeout: 120_000, maxBuffer: 4e6, windowsHide: true }, (e, out, err) => { fsSync.rmSync(plik, { force: true }); try { ok(JSON.parse(String(out).trim().split('\n').at(-1))); } catch { ok({ ok: false, bledy: [`brama gry nie odpowiedziała: ${String(err || e?.message || '').slice(0, 300)}`], drog: [], walki: [] }); } });
});

/** @param cfg {katalog, katalogGry, pisz({system, prompt, model, ksztalt}), model(agent), karta(agent), czyWyklute(agent), zrzut?({zapytanie, plik}), brama?(przepis, plik), nagroda?, jajo?, teraz?, los?} */
export function utworzWyspyStada(cfg) {
    const teraz = cfg.teraz ?? Date.now, PROP = path.join(cfg.katalog, 'propozycje'), ZDJECIA = path.join(cfg.katalog, 'zdjecia'), USTAW = path.join(cfg.katalog, 'ustawienia.json'), brama = cfg.brama ?? bramaGry(cfg.katalogGry), pracuje = new Set();
    let kolejka = Promise.resolve(), zajete = false; const poKolei = (f) => { const p = kolejka.then(f, f); kolejka = p.catch(() => {}); return p; };
    const czas = () => new Date(teraz()).toISOString(), czytaj = async (p, zap) => { try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return zap; } };
    async function pisz(p, o) { await fs.mkdir(path.dirname(p), { recursive: true }); const tmp = `${p}.${process.pid}.tmp`; await fs.writeFile(tmp, JSON.stringify(o, null, 2)); await fs.rename(tmp, p); }
    async function zasady() {
        const Q = path.join(cfg.katalogGry, 'src', 'dzien', 'przepis.mjs'), dane = (n) => path.join(cfg.katalogGry, 'src', 'dane', n); if (!fsSync.existsSync(Q)) throw blad(409, 'Ta wersja gry TeoQuest nie zna jeszcze Wyspy Dnia.');
        const M = await import(`${pathToFileURL(Q).href}?v=${fsSync.statSync(Q).mtimeMs}`), [D, kanon, wzor] = await Promise.all(['wyspa-dnia.json', 'kanon.json', 'wyspa-pierwsza.json'].map(async (n) => JSON.parse(await fs.readFile(dane(n), 'utf8')))); return { M, D, kanon, wzor, bledy: (p) => M.bledyPrzepisu(p, D, kanon) };
    }
    const plik = (id) => { if (!ID.test(String(id))) throw blad(400, 'Złe id wyspy.'); return path.join(PROP, `${id}.json`); }, miejsca = () => ['public', 'dist'].map((k) => path.join(cfg.katalogGry, k)).filter((k) => fsSync.existsSync(k)).map((k) => path.join(k, 'wyspy-dnia'));
    const dzisiejsza = async () => { for (const k of miejsca()) { const p = await czytaj(path.join(k, 'dzis.json'), null); if (p?.teoquest === 'wyspa-dnia') return p; } return null; };
    async function propozycje() {
        const w = []; for (const f of (await fs.readdir(PROP).catch(() => [])).filter((x) => /^d-[0-9a-f]{8}\.json$/.test(x))) { const p = await czytaj(path.join(PROP, f), null); if (!p) continue; if (p.stan === 'robi' && !pracuje.has(p.id)) Object.assign(p, { stan: 'blad', powod: 'przerwane: most wystartował od nowa w trakcie' }); if (p.stan === 'do_zgody' && Date.parse(p.utworzono) + WAZNOSC_DNI * 864e5 < teraz()) p.stan = 'wygasla'; w.push(p); }
        return w.sort((a, b) => String(b.utworzono).localeCompare(String(a.utworzono)));
    }
    async function szkic(id) { plik(id); const p = (await propozycje()).find((x) => x.id === id); if (!p?.przepis) throw blad(404, 'Nie ma takiej wyspy.'); return { przepis: p.przepis, stan: p.stan }; }
    async function nastepny(l) { const w = []; for (const a of Object.keys(AUTORZY)) if (await cfg.czyWyklute(a)) w.push(a); if (!w.length) throw blad(409, `Żaden z autorów (${Object.keys(AUTORZY).join(', ')}) nie jest jeszcze wykluty.`); const kiedy = (a) => l.find((p) => p.autor === a)?.utworzono ?? ''; return w.sort((a, b) => kiedy(a).localeCompare(kiedy(b)))[0]; }
    /** Mapę i siłę poprawia kod, nie model: za trudna wyspa łagodnieje, a mapa bez przejścia układa się od nowa. */
    async function przezBrame(Z, przepis, los) {
        let p = przepis, w = null; const tmp = path.join(cfg.katalog, `brama-${p.id}.json`); await fs.mkdir(cfg.katalog, { recursive: true });
        for (let m = 0; m < MAP; m++) { for (const sila of SILY) { p = { ...p, ...(sila < 1 ? { sila } : {}) }; if (sila === 1) delete p.sila; w = await brama(p, tmp); if (w.ok) return { przepis: p, wynik: w, map: m + 1 }; if (!w.bledy.every((x) => x.startsWith('dzien-') && x.includes('AUTO wygrywa'))) break; } if (w.bledy.some((x) => /^brama gry|^próba się/.test(x))) break; const nazwy = p.miejsca, mapa = Z.M.ulozMape(p.sciezki, los, Z.D), ile = {}; p = { ...p, miejsca: mapa.map((x) => { const nr = (ile[x.co] = (ile[x.co] ?? -1) + 1); return { ...x, nazwa: nazwy.filter((n) => n.co === x.co)[nr].nazwa }; }) }; }
        throw new Error(`wyspa nie przeszła bramy gry: ${w.bledy.slice(0, 3).join('; ')}`);
    }
    async function zaproponuj({ autor = null, temat = null } = {}) {
        if (zajete) throw blad(409, 'Stado właśnie wymyśla wyspę.'); zajete = true;
        try {
            const Z = await zasady(), l = await propozycje(), czekaja = l.filter((p) => p.stan === 'do_zgody'); if (czekaja.length >= NAJWYZEJ_CZEKA) throw blad(409, `W Izbie zgód czekają już ${czekaja.length} wyspy. Najpierw zdecyduj o nich.`); if (temat !== null && (typeof temat !== 'string' || temat.length > 300)) throw blad(400, 'Temat: zwykły tekst do 300 znaków.');
            if (autor !== null && !Object.hasOwn(AUTORZY, autor)) throw blad(400, `Wymyśla jeden z: ${Object.keys(AUTORZY).join(', ')}.`); const kto = autor ?? await nastepny(l); if (!(await cfg.czyWyklute(kto))) throw blad(409, `TeOgochi „${kto}” nie jest jeszcze wykluty.`);
            const id = `d-${crypto.randomBytes(4).toString('hex')}`, model = cfg.model(kto), los = cfg.los ?? losowy(parseInt(id.slice(2), 16)), prop = { id, autor: kto, stan: 'robi', utworzono: czas(), model, temat: temat?.trim() || null, przepis: null, zrzuty: [], powod: null }; pracuje.add(id); await pisz(plik(id), prop);
            try {
                const znane = [Z.wzor, await dzisiejsza(), ...l.filter((p) => p.przepis && ['do_zgody', 'przyjeta'].includes(p.stan)).slice(0, 12).map((p) => p.przepis)].filter(Boolean).map((p) => p.nazwa.pl), system = `${(await cfg.karta(kto)) ?? `Jesteś ${kto}, TeOgochi Katedry OtakOS.`}\n\nTERAZ WYMYŚLASZ MAŁĄ WYSPĘ DO GRY. Mówisz konkretnie i z humorem. Odpowiadasz samym JSON-em.`;
                /* najpierw historia, potem reszta, a poprawki tylko w zepsutych polach: cała kolejność jest w grze (`wymysl`), więc próby i most chodzą tą samą drogą */ const n = await Z.M.wymysl({ D: Z.D, kanon: Z.kanon, rola: AUTORZY[kto], temat: prop.temat, znane: [...new Set(znane)], wzor: Z.wzor, los, id, dzien: czas().slice(0, 10), autor: IMIONA[kto], pisz: (o) => cfg.pisz({ system, model, ...o }) }); prop.wolan = n.wolan; prop.dziennik = n.dziennik; if (!n.przepis) throw new Error(`model po ${n.wolan} próbach nie oddał poprawnej wyspy: ${n.bledy.slice(0, 5).join('; ')}`); let p = n.przepis;
                /* korekta jest dodatkiem: gdy model milczy, zostaje tekst, który już przeszedł zasady */ try { const k = wnies(p, wylowJson(await cfg.pisz({ model, system: 'Jesteś korektorką. Znasz świetnie polski i angielski. Odpowiadasz samym JSON-em.', prompt: promptKorekty(p) }))?.poprawki, Z.bledy); p = k.przepis; prop.poprawek = k.ile; } catch (e) { prop.uwagaKorekty = e.message; }
                const b = await przezBrame(Z, p, los); prop.przepis = b.przepis; prop.brama = { drog: b.wynik.drog, walki: b.wynik.walki, map: b.map }; await pisz(plik(id), prop);
                if (cfg.zrzut) for (const widok of ['gora', 'brzeg']) try { prop.zrzuty.push(await cfg.zrzut({ zapytanie: `wyspa=${id}&podglad=${widok}`, plik: path.join(ZDJECIA, `${id}-${widok}.png`) })); } catch (e) { prop.uwagaZrzutu = `bez zdjęcia: ${e.message}`; break; }
                prop.stan = 'do_zgody';
            } catch (e) { Object.assign(prop, { stan: 'blad', powod: e.message }); } finally { pracuje.delete(id); }
            await pisz(plik(id), prop); return prop;
        } finally { zajete = false; }
    }
    /** 📜 Dziennik wysp: przyjęte wyspy zostają na Mapie Wysp gry. Spis powstaje z plików, które naprawdę leżą w grze. */
    async function spiszWyspy() { let ile = 0; for (const k of miejsca()) { const l = []; for (const f of (await fs.readdir(k).catch(() => [])).filter((x) => /^d-[0-9a-f]{8}\.json$/.test(x))) { const p = await czytaj(path.join(k, f), null); if (p?.teoquest === 'wyspa-dnia' && p.nazwa && p.wstep) l.push({ id: p.id, dzien: p.dzien, autor: p.autor, nazwa: p.nazwa, wstep: p.wstep }); } if (!l.length) continue; l.sort((a, b) => String(b.dzien).localeCompare(String(a.dzien))); await pisz(path.join(k, 'lista.json'), l); ile = l.length; } return ile; }
    /** ✓ = wyspa staje się dzisiejsza; poprzednia zostaje w katalogu pod swoim id. */
    const wloz = async (p) => { const dokad = miejsca(); if (!dokad.length) throw blad(409, 'Gra TeoQuest nie ma katalogu public ani dist.'); const dz = { ...p, dzien: czas().slice(0, 10) }; for (const k of dokad) { await pisz(path.join(k, `${p.id}.json`), dz); await pisz(path.join(k, 'dzis.json'), dz); } await spiszWyspy(); };
    const decyduj = (id, akcja, { powod = null } = {}) => poKolei(async () => {
        plik(id); const prop = (await propozycje()).find((p) => p.id === id); if (!prop) throw blad(404, 'Nie ma takiej propozycji.'); if (prop.stan !== 'do_zgody') return { stan: prop.stan, juz: true }; if (!['przyjmij', 'odrzuc'].includes(akcja)) throw blad(400, `Nieznana akcja „${akcja}”.`);
        const tak = akcja === 'przyjmij', n = prop.przepis.nazwa.pl; if (tak) await wloz(prop.przepis); Object.assign(prop, { stan: tak ? 'przyjeta' : 'odrzucona', decyzja: { kiedy: czas(), powod: powod ? String(powod).slice(0, 500) : null } }); await pisz(plik(id), prop);
        try { await cfg.jajo?.decyzja?.({ zrodlo: 'wyspy', obiekt: id, tytul: `Wyspa Dnia „${n}” od ${prop.autor}`, werdykt: tak ? 'zatwierdz' : 'odrzuc', opis: prop.przepis.wstep.pl, ...(powod ? { uwagi: powod } : {}) }); if (tak) { await cfg.nagroda?.({ id: prop.autor, xp: XP_ZA_PRZYJECIE, klucz: `wyspa:${id}`, powod: `Wyspa Dnia w TeoQuest: ${n}` }); await cfg.jajo?.wiesc?.({ tresc: `🏝️ Z mgły wynurzyła się „${n}” od ${prop.autor}. Czeka na Mapie Wysp w TeoQuest.`, rodzaj: 'wyspy', skad: 'Wyspy Stada' }); } } catch { /* JaJo i XP są opcjonalne */ }
        return { stan: prop.stan };
    });
    const procent = (b) => { const w = b?.walki?.map((x) => x.wygrane) ?? []; return w.length ? `AUTO wygrywa od ${Math.round(Math.min(...w) * 100)}% do ${Math.round(Math.max(...w) * 100)}% walk` : ''; };
    const zrodloIzby = { id: 'wyspy', emoji: '🏝️', nazwa: 'Wyspa Dnia (TeoQuest)', decyduj, czekajace: async () => (await propozycje()).filter((p) => p.stan === 'do_zgody').map((p) => { const w = p.przepis; return { id: p.id, kiedy: p.utworzono, tytul: `Wyspa Dnia „${w.nazwa.pl}” od ${p.autor}`, opis: [`po angielsku: ${w.nazwa.en}`, w.wstep.pl, `Legenda: ${w.legenda.map((x) => x.pl).join(' ')}`, `Koniec: ${w.koniec.pl}`, `Miejsca: ${w.miejsca.map((m) => m.nazwa.pl).join(', ')}`, `Brama gry: do wszystkiego da się dojść, ${procent(p.brama)}`, `Przejdź szkic przy Katedrze: /apki/teoquest/?wyspa=${p.id}`, p.uwagaZrzutu].filter(Boolean).join('\n'), obrazy: p.zrzuty.filter((x) => fsSync.existsSync(x)), akcje: [{ id: 'przyjmij', etykieta: '✓ wynurz ją z mgły', zdalnie: true }, { id: 'odrzuc', etykieta: '✕ odrzuć', zdalnie: true }] }; }) };
    /** 🌙 Raz na noc, między 3 a 7: najwyżej jedna wyspa. */
    async function nocnyPrzebieg() { const u = { wlaczony: true, ostatniaNoc: null, ...(await czytaj(USTAW, {})) }, d = new Date(teraz()), dzis = d.toISOString().slice(0, 10); if (!u.wlaczony || u.ostatniaNoc === dzis || d.getHours() < 3 || d.getHours() >= 7 || cfg.zajete?.()) return null; await pisz(USTAW, { ...u, ostatniaNoc: dzis }); try { return await zaproponuj(); } catch (e) { return { blad: e.message }; } }
    const startPetli = () => (process.env.OTAKOS_WYSPY_STADA === '0' ? null : (void spiszWyspy().catch((e) => console.warn('[Wyspy Stada] dziennik wysp:', e.message)), setInterval(() => { nocnyPrzebieg().catch(() => {}); }, 10 * 60_000)));
    return { propozycje, szkic, zaproponuj, decyduj, dzisiejsza, spiszWyspy, zrodloIzby, nocnyPrzebieg, startPetli, pracuje: () => zajete };
}
/** Trasy (Straż `/api/teoquest/`: maszyna; z telefonu decyzje idą przez Izbę zgód). */
export function zamontujTrasyWysp(app, W) {
    const odp = (res, p) => p.then((d) => res.json({ success: true, ...d })).catch((e) => res.status(e.status ?? 500).json({ success: false, message: e.message }));
    app.get('/api/teoquest/wyspy', (_req, res) => odp(res, Promise.all([W.propozycje(), W.dzisiejsza()]).then(([propozycje, dzis]) => ({ propozycje, dzis }))));
    app.post('/api/teoquest/wyspy/zaproponuj', (req, res) => odp(res, W.zaproponuj({ autor: req.body?.autor ?? null, temat: req.body?.temat ?? null }).then((propozycja) => ({ propozycja }))));
    app.get('/api/teoquest/wyspy/:id', (req, res) => odp(res, W.szkic(req.params.id)));
}
