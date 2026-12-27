/**
 * 🏟️ ARENY STADA (Suweren 2026-12-27: „żeby Stado AI mogło codziennie generować 1 nową Arenę Wyzwań”) — gra One Jo-Puso.
 *
 * Arena to pokład z czwórką schowanych ludzi. MODEL PISZE nazwę i zapowiedź (pl + en) i WYBIERA z list kształt pokładu i trudność.
 * ZAŁOGĘ ROZSTAWIA KOD, a liczbę strzałów ustala bot, który rozgrywa arenę. Kształty, zasady i bot są w GRZE
 * (`src/minigames/abordaz/{arena.ts,proba.mjs}`): most pyta je w osobnym procesie, własnej kopii nie ma.
 *
 * Droga: raz na noc jedna arena (autorzy na zmianę, tylko wykluci) albo `POST /api/jo-puso/areny/zaproponuj {temat?, autor?}` → brama gry
 * (zła = lista błędów wraca do modelu, dwie poprawki) → zdjęcie pokładu → 📥 Izba zgód (źródło `areny`, ✓/✕ także z telefonu) → ✓ wkłada ją
 * do `public|dist/areny/dzis.json`. Szkic przy Katedrze: `/apki/one-jo-puso/?arena=<id>`. Bez decyzji 7 dni = `wygasla`.
 */
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';

export const AUTORZY = { pionek: 'projektant gier: pokład ma być zagadką, do której chce się wrócić', kronikarz: 'kronikarz: w jednym zdaniu mieści całą historię statku', paleta: 'malarka: widzi światło, drewno i farbę na burcie', aktor: 'aktor: każdy statek ma charakter i swoje humory' };
export const IMIONA = { pionek: 'Pionek', kronikarz: 'Kronikarz', paleta: 'Paleta', aktor: 'Aktor' };
export const WAZNOSC_DNI = 7, XP_ZA_PRZYJECIE = 15, NAJWYZEJ_CZEKA = 3, PROB = 3, ID = /^r-[0-9a-f]{8}$/;
const TRUDNOSCI = { 1: 'spokojna', 2: 'zwykła', 3: 'trudna' }, blad = (status, message) => Object.assign(new Error(message), { status });
const wylowJson = (t) => { const s = String(t ?? '').replace(/<think>[\s\S]*?<\/think>/gi, ''), a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; } };
const dwa = { type: 'object', properties: { pl: { type: 'string' }, en: { type: 'string' } }, required: ['pl', 'en'] };
export const ksztaltOdpowiedzi = (ksztalty) => ({ type: 'object', properties: { nazwa: dwa, opis: dwa, ksztalt: { type: 'string', enum: ksztalty }, trudnosc: { type: 'integer', enum: [1, 2, 3] } }, required: ['nazwa', 'opis', 'ksztalt', 'trudnosc'] });
export const prosba = ({ autor, ksztalty, znane, temat }) => `Wymyśl Arenę Wyzwań do gry żeglarskiej One Jo-Puso. Arena to pokład statku, na którym schowało się czterech ludzi: bosman, kucharz, oko z lunetą i kapitan. Gracz ma ich znaleźć.
Jesteś ${AUTORZY[autor]}.${temat ? `\nTemat od Suwerena: ${temat}` : ''}

Kształty pokładu do wyboru:
${Object.entries(ksztalty).map(([k, o]) => `- ${k}: ${o}`).join('\n')}

Zasady:
- nazwa: 2–5 słów (najwyżej 42 znaki), pasuje do wybranego kształtu
- opis: jedno albo dwa krótkie zdania (najwyżej 170 znaków): kto tu pływa i czemu się schowali. Konkret i humor. Nie zdradzaj, gdzie kto stoi, bo tego nie wiesz
- pl i en mówią to samo; angielski ma brzmieć naturalnie, nie jak kalka
- własne nazwy, żadnych postaci ani miejsc z cudzych książek, filmów i komiksów
- trudnosc: 1 spokojna, 2 zwykła, 3 trudna${znane.length ? `\n- te areny już były, wymyśl coś innego: ${znane.join(', ')}` : ''}

Oddaj SAM JSON: {"nazwa":{"pl":"…","en":"…"},"opis":{"pl":"…","en":"…"},"ksztalt":"…","trudnosc":2}`;
/** Czego brama gry nie wie: czy model naprawdę napisał dwa języki i czy nie powtórzył nazwy. */
export function bledySlow(o, znane = []) {
    const b = [], r = (x) => String(x ?? '').trim().toLowerCase(); if (!o || typeof o !== 'object') return ['odpowiedź nie jest poprawnym JSON-em'];
    if (r(o.opis?.pl) && r(o.opis?.pl) === r(o.opis?.en)) b.push('opis.en: ma być po angielsku, a jest kopią polskiego'); if (/[ąćęłńśźż]/i.test(`${o.nazwa?.en ?? ''} ${o.opis?.en ?? ''}`)) b.push('nazwa.en i opis.en: po angielsku, bez polskich liter'); if (znane.some((z) => r(z) === r(o.nazwa?.pl))) b.push('nazwa: taka arena już była'); return b;
}
/** 🚦 Brama gry w osobnym procesie. Bez pomysłu oddaje listę kształtów. */
export const bramaGry = (katalogGry) => (pomysl = null, plik = null) => new Promise((ok, nie) => {
    if (pomysl) fsSync.writeFileSync(plik, JSON.stringify(pomysl));
    execFile(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(katalogGry, 'src', 'minigames', 'abordaz', 'proba.mjs'), ...(pomysl ? [plik] : [])], { cwd: katalogGry, timeout: 60_000, maxBuffer: 1e6, windowsHide: true }, (e, out, err) => { if (plik) fsSync.rmSync(plik, { force: true }); try { ok(JSON.parse(String(out).trim().split('\n').at(-1))); } catch { nie(new Error(`brama gry nie odpowiedziała: ${String(err || e?.message || '').slice(0, 300)}`)); } });
});

/** @param cfg {katalog, katalogGry, pisz({system, prompt, model, ksztalt}), model(agent), karta(agent), czyWyklute(agent), zrzut?({zapytanie, plik}), brama?, zajete?, nagroda?, jajo?, teraz?} */
export function utworzArenyJoPuso(cfg) {
    const teraz = cfg.teraz ?? Date.now, PROP = path.join(cfg.katalog, 'propozycje'), USTAW = path.join(cfg.katalog, 'ustawienia.json'), brama = cfg.brama ?? bramaGry(cfg.katalogGry), pracuje = new Set();
    let kolejka = Promise.resolve(), zajete = false; const poKolei = (f) => { const p = kolejka.then(f, f); kolejka = p.catch(() => {}); return p; };
    const czas = () => new Date(teraz()).toISOString(), czytaj = async (p, zap) => { try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return zap; } };
    async function pisz(p, o) { await fs.mkdir(path.dirname(p), { recursive: true }); const tmp = `${p}.${process.pid}.tmp`; await fs.writeFile(tmp, JSON.stringify(o, null, 2)); await fs.rename(tmp, p); }
    const plik = (id) => { if (!ID.test(String(id))) throw blad(400, 'Złe id areny.'); return path.join(PROP, `${id}.json`); }, miejsca = () => ['public', 'dist'].map((k) => path.join(cfg.katalogGry, k)).filter((k) => fsSync.existsSync(k)).map((k) => path.join(k, 'areny'));
    const dzisiejsza = async () => { for (const k of miejsca()) { const a = await czytaj(path.join(k, 'dzis.json'), null); if (a?.poklad) return a; } return null; };
    async function propozycje() {
        const w = []; for (const f of (await fs.readdir(PROP).catch(() => [])).filter((x) => /^r-[0-9a-f]{8}\.json$/.test(x))) { const p = await czytaj(path.join(PROP, f), null); if (!p) continue; if (p.stan === 'robi' && !pracuje.has(p.id)) Object.assign(p, { stan: 'blad', powod: 'przerwane: most wystartował od nowa w trakcie' }); if (p.stan === 'do_zgody' && Date.parse(p.utworzono) + WAZNOSC_DNI * 864e5 < teraz()) p.stan = 'wygasla'; w.push(p); }
        return w.sort((a, b) => String(b.utworzono).localeCompare(String(a.utworzono)));
    }
    async function szkic(id) { plik(id); const p = (await propozycje()).find((x) => x.id === id); if (!p?.arena) throw blad(404, 'Nie ma takiej areny.'); return { arena: p.arena, stan: p.stan }; }
    async function nastepny(l) { const w = []; for (const a of Object.keys(AUTORZY)) if (await cfg.czyWyklute(a)) w.push(a); if (!w.length) throw blad(409, `Żaden z autorów (${Object.keys(AUTORZY).join(', ')}) nie jest jeszcze wykluty.`); const kiedy = (a) => l.find((p) => p.autor === a)?.utworzono ?? ''; return w.sort((a, b) => kiedy(a).localeCompare(kiedy(b)))[0]; }
    async function zaproponuj({ autor = null, temat = null } = {}) {
        if (zajete) throw blad(409, 'Stado właśnie układa arenę.'); zajete = true;
        try {
            if (!cfg.brama && !fsSync.existsSync(path.join(cfg.katalogGry, 'src', 'minigames', 'abordaz', 'proba.mjs'))) throw blad(409, 'Ta wersja gry One Jo-Puso nie zna jeszcze aren.');
            if (temat !== null && (typeof temat !== 'string' || temat.length > 300)) throw blad(400, 'Temat: zwykły tekst do 300 znaków.'); if (autor !== null && !Object.hasOwn(AUTORZY, autor)) throw blad(400, `Układa jeden z: ${Object.keys(AUTORZY).join(', ')}.`);
            const l = await propozycje(), czekaja = l.filter((p) => p.stan === 'do_zgody'); if (czekaja.length >= NAJWYZEJ_CZEKA) throw blad(409, `W Izbie zgód czekają już ${czekaja.length} areny. Najpierw zdecyduj o nich.`);
            const kto = autor ?? await nastepny(l); if (!(await cfg.czyWyklute(kto))) throw blad(409, `TeOgochi „${kto}” nie jest jeszcze wykluty.`);
            const id = `r-${crypto.randomBytes(4).toString('hex')}`, model = cfg.model(kto), prop = { id, autor: kto, stan: 'robi', utworzono: czas(), model, temat: temat?.trim() || null, arena: null, szansa: null, zrzuty: [], wolan: 0, powod: null }; pracuje.add(id); await pisz(plik(id), prop);
            try {
                const { ksztalty } = await brama(), byly = l.filter((p) => p.arena).slice(0, 12), znane = [...new Set([(await dzisiejsza())?.nazwa.pl, ...byly.map((p) => p.arena.nazwa.pl)].filter(Boolean))];
                /* trzy ostatnie kształty odpoczywają, żeby co noc był inny pokład */ const ostatnie = byly.slice(0, 3).map((p) => p.ksztalt), wolne = Object.fromEntries(Object.entries(ksztalty).filter(([k]) => !ostatnie.includes(k)));
                const system = `${(await cfg.karta(kto)) ?? `Jesteś ${kto}, TeOgochi Katedry OtakOS.`}\n\nTERAZ UKŁADASZ ARENĘ DO GRY. Piszesz konkretnie i z humorem. Odpowiadasz samym JSON-em.`, tresc = prosba({ autor: kto, ksztalty: wolne, znane, temat: prop.temat }), ksztalt = ksztaltOdpowiedzi(Object.keys(wolne)); let bledy = [], poprzednia = '';
                for (let n = 0; n < PROB; n++) {
                    const t = await cfg.pisz({ system, model, ksztalt, prompt: bledy.length ? `${tresc}\n\nPoprzednia odpowiedź: ${poprzednia.slice(0, 1500)}\nBłędy do poprawy:\n- ${bledy.join('\n- ')}` : tresc }); prop.wolan++; poprzednia = String(t ?? ''); const o = wylowJson(t); bledy = bledySlow(o, znane); if (o && !Object.hasOwn(wolne, o.ksztalt)) bledy.push(`ksztalt: jeden z ${Object.keys(wolne).join(', ')}`); if (bledy.length) continue;
                    const czysc = (d) => ({ pl: String(d?.pl ?? '').replace(/\s+/g, ' ').trim(), en: String(d?.en ?? '').replace(/\s+/g, ' ').trim() }), tmp = path.join(cfg.katalog, `brama-${id}.json`); let w = null;
                    /* gdy bot wygrywa za rzadko albo za często, winne jest rozstawienie, a to robi kod: losuje jeszcze raz, bez męczenia modelu */
                    for (let m = 0; m < 4; m++) { w = await brama({ id: `arena-${id}`, dzien: czas().slice(0, 10), autor: IMIONA[kto], nazwa: czysc(o.nazwa), opis: czysc(o.opis), ksztalt: o.ksztalt, trudnosc: o.trudnosc, ziarno: (parseInt(id.slice(2), 16) + m * 7919) >>> 0 }, tmp); if (!w.bledy.length || !w.bledy.every((x) => x.startsWith('szansa'))) break; }
                    bledy = w.bledy; if (!bledy.length) { Object.assign(prop, { arena: w.arena, szansa: w.szansa, ksztalt: o.ksztalt, trudnosc: [1, 2, 3].includes(o.trudnosc) ? o.trudnosc : 2 }); break; }
                }
                if (!prop.arena) throw new Error(`model po ${prop.wolan} próbach nie oddał poprawnej areny: ${bledy.slice(0, 4).join('; ')}`); await pisz(plik(id), prop);
                if (cfg.zrzut) try { prop.zrzuty.push(await cfg.zrzut({ zapytanie: `arena=${id}`, plik: path.join(cfg.katalog, 'zdjecia', `${id}.png`) })); } catch (e) { prop.uwagaZrzutu = `bez zdjęcia: ${e.message}`; }
                prop.stan = 'do_zgody';
            } catch (e) { Object.assign(prop, { stan: 'blad', powod: e.message }); } finally { pracuje.delete(id); }
            await pisz(plik(id), prop); return prop;
        } finally { zajete = false; }
    }
    const decyduj = (id, akcja, { powod = null } = {}) => poKolei(async () => {
        plik(id); const prop = (await propozycje()).find((p) => p.id === id); if (!prop) throw blad(404, 'Nie ma takiej propozycji.'); if (prop.stan !== 'do_zgody') return { stan: prop.stan, juz: true }; if (!['przyjmij', 'odrzuc'].includes(akcja)) throw blad(400, `Nieznana akcja „${akcja}”.`); const tak = akcja === 'przyjmij', n = prop.arena.nazwa.pl;
        if (tak) { const dokad = miejsca(); if (!dokad.length) throw blad(409, 'Gra One Jo-Puso nie ma katalogu public ani dist.'); const a = { ...prop.arena, dzien: czas().slice(0, 10) }; for (const k of dokad) { await pisz(path.join(k, `${id}.json`), a); await pisz(path.join(k, 'dzis.json'), a); } }
        Object.assign(prop, { stan: tak ? 'przyjeta' : 'odrzucona', decyzja: { kiedy: czas(), powod: powod ? String(powod).slice(0, 500) : null } }); await pisz(plik(id), prop);
        try { await cfg.jajo?.decyzja?.({ zrodlo: 'areny', obiekt: id, tytul: `Arena „${n}” od ${prop.autor}`, werdykt: tak ? 'zatwierdz' : 'odrzuc', opis: prop.arena.opis.pl, ...(powod ? { uwagi: powod } : {}) }); if (tak) { await cfg.nagroda?.({ id: prop.autor, xp: XP_ZA_PRZYJECIE, klucz: `arena:${id}`, powod: `Arena w One Jo-Puso: ${n}` }); await cfg.jajo?.wiesc?.({ tresc: `🏟️ Nowa arena w One Jo-Puso: „${n}” od ${prop.autor}.`, rodzaj: 'areny', skad: 'Areny Stada' }); } } catch { /* JaJo i XP są opcjonalne */ }
        return { stan: prop.stan };
    });
    const zrodloIzby = { id: 'areny', emoji: '🏟️', nazwa: 'Arena Wyzwań (One Jo-Puso)', decyduj, czekajace: async () => (await propozycje()).filter((p) => p.stan === 'do_zgody').map((p) => ({ id: p.id, kiedy: p.utworzono, tytul: `Arena „${p.arena.nazwa.pl}” od ${p.autor}`, opis: [`po angielsku: ${p.arena.nazwa.en}`, p.arena.opis.pl, p.arena.opis.en, `Trudność: ${TRUDNOSCI[p.trudnosc]}, strzałów: ${p.arena.strzaly}, bot wygrywa ${Math.round(p.szansa * 100)}% partii, nagroda: ${p.arena.nagroda.dublony} dublonów`, `Zagraj szkic przy Katedrze: /apki/one-jo-puso/?arena=${p.id}`, p.uwagaZrzutu].filter(Boolean).join('\n'), obrazy: p.zrzuty.filter((x) => fsSync.existsSync(x)), akcje: [{ id: 'przyjmij', etykieta: '✓ otwórz arenę', zdalnie: true }, { id: 'odrzuc', etykieta: '✕ odrzuć', zdalnie: true }] })) };
    /** 🌙 Raz na noc, między 3 a 7: najwyżej jedna arena. */
    async function nocnyPrzebieg() { const u = { wlaczony: true, ostatniaNoc: null, ...(await czytaj(USTAW, {})) }, d = new Date(teraz()), dzis = d.toISOString().slice(0, 10); if (!u.wlaczony || u.ostatniaNoc === dzis || d.getHours() < 3 || d.getHours() >= 7 || cfg.zajete?.()) return null; await pisz(USTAW, { ...u, ostatniaNoc: dzis }); try { return await zaproponuj(); } catch (e) { return { blad: e.message }; } }
    const startPetli = () => (process.env.OTAKOS_ARENY_STADA === '0' ? null : setInterval(() => { nocnyPrzebieg().catch(() => {}); }, 10 * 60_000));
    return { propozycje, szkic, zaproponuj, decyduj, dzisiejsza, zrodloIzby, nocnyPrzebieg, startPetli, pracuje: () => zajete };
}
/** Trasy (Straż `/api/jo-puso`: maszyna; z telefonu decyzje idą przez Izbę zgód). */
export function zamontujTrasyAren(app, A) {
    const odp = (res, p) => p.then((d) => res.json({ success: true, ...d })).catch((e) => res.status(e.status ?? 500).json({ success: false, message: e.message }));
    app.get('/api/jo-puso/areny', (_req, res) => odp(res, Promise.all([A.propozycje(), A.dzisiejsza()]).then(([propozycje, dzis]) => ({ propozycje, dzis }))));
    app.post('/api/jo-puso/areny/zaproponuj', (req, res) => odp(res, A.zaproponuj({ autor: req.body?.autor ?? null, temat: req.body?.temat ?? null }).then((propozycja) => ({ propozycja }))));
    app.get('/api/jo-puso/areny/:id', (req, res) => odp(res, A.szkic(req.params.id)));
}
