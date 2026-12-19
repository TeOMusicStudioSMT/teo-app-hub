/**
 * 🏃 Pokój z biegu — łańcuch Nocnej Zmiany (Suweren 2026-12-18: „playbook dla ekipy nocnej, która będzie rozkminiała nowe
 * pokoje na danych z biegu — w biegach będą się pojawiały nowe rozwiązania”). Playbook: `services/PLAYBOOK_POKOJ_Z_BIEGU.md`.
 *
 * Jedno ogniwo = jeden przebieg:
 *   1. START — wybór pokoju startowego (`wybierzStart`): pokój z `projekty-ai`, w którym jeszcze nikt nie biegł, ma
 *      pierwszeństwo; potem na zmianę Mini Katedra i najrzadziej odwiedzany pokój z puli. Tak nowe pokoje trafiają do biegów.
 *   2. BIEG — `NocnyBieg.zacznij` (świeża przeglądarka, nagranie, Zebra 16:9 i 9:16, wpis w Księdze + projekt pokoju).
 *   3. POKÓJ — projekt, który Towarzysz zostawił w Księdze z DANYCH TEGO BIEGU (wrażenia, najciekawsze, najtrudniejsze) →
 *      `Budowniczy.pokojZProjektu` → generator → podgląd → 📥 Izba zgód. ✓ Suwerena buduje pokój w `projekty-ai`,
 *      a od następnej nocy krok 1 wpuszcza w niego Towarzysza.
 *
 * ⚠️ NIC NIE BUDUJE SIĘ BEZ ✓: łańcuch kończy się propozycją w Izbie. Publikacja filmów też nie (Impresariat, osobna zgoda).
 * ⚠️ JEDEN NARAZ: bieg zajmuje przeglądarkę, model i nagrywarkę (drugi = 409, tak jak Nocny Bieg).
 * ⚠️ DUCH PO RESTARCIE: łańcuch „robi” bez pracy w pamięci = błąd z powodem (jak Nocny Bieg).
 * Sondaż dla Nocnej Zmiany: `GET /api/pokoj-z-biegu/:id` → `stan: trwa | gotowe | blad`.
 */
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { podmien } from './PokojeSwiatow.js';
import { SWIAT_PROJEKTOW } from './KsiegaAI.js';

export const DOM = { swiat: 'one-jo-puso', pokoj: 'mini-katedra' };
export const MAX_LANCUCHOW = 100;
const ID = /^pzb-\d{8}-\d{6}-[a-f0-9]{6}$/;
const SLOWO = /^[a-z0-9][a-z0-9-]{0,63}$/;
const blad = (kod, message) => Object.assign(new Error(message), { kod });

/**
 * Pokój startowy — czyste (test).
 * @param {{ numer: number, pokojeProjektow: string[], odwiedziny: Record<string, number> }} o
 *   numer = który to łańcuch (0, 1, …); odwiedziny = ile razy dany pokój z puli był już startem.
 */
export function wybierzStart({ numer = 0, pokojeProjektow = [], odwiedziny = {} } = {}) {
    const pula = pokojeProjektow.filter((p) => SLOWO.test(p));
    if (!pula.length) return { ...DOM, dlaczego: 'pula projekty-ai pusta — start w Mini Katedrze' };
    const nowy = pula.find((p) => !odwiedziny[p]);
    if (nowy) return { swiat: SWIAT_PROJEKTOW, pokoj: nowy, dlaczego: 'nowy pokój z puli — pierwszy bieg w nim' };
    if (numer % 2 === 0) return { ...DOM, dlaczego: 'na zmianę: Mini Katedra' };
    const rzadki = [...pula].sort((a, b) => (odwiedziny[a] ?? 0) - (odwiedziny[b] ?? 0))[0];
    return { swiat: SWIAT_PROJEKTOW, pokoj: rzadki, dlaczego: `na zmianę: najrzadziej odwiedzany pokój z puli (${odwiedziny[rzadki] ?? 0}×)` };
}

/** Parametry łańcucha — czyste (test). Silnik/model/limit/język idą do biegu; świat+pokój tylko razem (ręczny start). */
export function oczyscParametry(b = {}) {
    const p = {};
    for (const k of ['silnik', 'model', 'limit', 'jezyk', 'maxMinut', 'muzyka']) if (b[k] !== undefined && b[k] !== null && b[k] !== '') p[k] = b[k];
    const swiat = b.swiat ? String(b.swiat).trim() : '', pokoj = b.pokoj ? String(b.pokoj).trim() : '';
    if (!!swiat !== !!pokoj) throw blad(400, 'Świat i pokój podaje się razem (albo wcale — wtedy łańcuch wybiera sam).');
    if (swiat && (!SLOWO.test(swiat) || !SLOWO.test(pokoj))) throw blad(400, 'Świat i pokój: małe litery, cyfry i „-”.');
    return { bieg: p, start: swiat ? { swiat, pokoj, dlaczego: 'wskazany ręcznie' } : null };
}

/** Odwiedziny pokojów z puli z dotychczasowych łańcuchów — czyste (test). */
export function policzOdwiedziny(lancuchy) {
    const o = {};
    for (const l of lancuchy) if (l.start?.swiat === SWIAT_PROJEKTOW && l.stan !== 'blad') o[l.start.pokoj] = (o[l.start.pokoj] ?? 0) + 1;
    return o;
}

/**
 * @param {{ katalog: string, bieg: { zacznij: Function, bieg: Function },
 *   ksiega: { stan: Function }, budowniczy: { pokojZProjektu: Function },
 *   pokojeSwiata: (swiat: string) => Promise<string[]>, szyna?: any, odstepMs?: number, teraz?: () => Date }} cfg
 */
export function utworzPokojZBiegu(cfg) {
    const KAT = cfg.katalog, PLIK = path.join(KAT, 'lancuchy.json');
    const odstep = cfg.odstepMs ?? 30_000;
    const teraz = cfg.teraz ?? (() => new Date());
    const wPamieci = new Set();
    let zapis = Promise.resolve();
    const nadaj = (tresc, rodzaj = 'praca') => cfg.szyna?.nadaj?.({ agent: 'Pokój z biegu', rodzaj, tresc })?.catch?.(() => {});
    const spij = (ms) => new Promise((r) => setTimeout(r, ms));

    const czytaj = async () => { const l = await fs.readFile(PLIK, 'utf8').then((t) => JSON.parse(t), () => []); return Array.isArray(l) ? l : []; };
    function naDysk(fn) {
        const krok = zapis.then(async () => {
            const l = await czytaj();
            const w = fn(l);
            await fs.mkdir(KAT, { recursive: true });
            const tmp = `${PLIK}.${process.pid}.${Date.now()}.tmp`;
            await fs.writeFile(tmp, JSON.stringify(l.slice(-MAX_LANCUCHOW), null, 2));
            await podmien(tmp, PLIK);
            return w;
        });
        zapis = krok.catch(() => {});
        return krok;
    }
    const zmien = (id, fn) => naDysk((l) => { const x = l.find((y) => y.id === id); if (!x) throw blad(404, `Nie ma łańcucha ${id}.`); fn(x); return x; });
    const bezDucha = (x) => (x.stan === 'robi' && !wPamieci.has(x.id) ? { ...x, stan: 'blad', powod: x.powod ?? 'Łańcuch przerwany (restart mostu).' } : x);

    async function lista() { return (await czytaj()).map(bezDucha).reverse(); }
    async function lancuch(id) {
        if (!ID.test(String(id))) throw blad(400, 'Złe id łańcucha.');
        const x = (await czytaj()).find((y) => y.id === id);
        if (!x) throw blad(404, `Nie ma łańcucha ${id}.`);
        return bezDucha(x);
    }
    async function sondaz(id) {
        const x = await lancuch(id);
        return { stan: x.stan === 'robi' ? 'trwa' : x.stan, blad: x.powod ?? null, krok: x.etap, postep: x.postep ?? null, podsumowanie: x.podsumowanie ?? null, lancuch: x };
    }

    async function zacznij(body) {
        const { bieg: pBiegu, start: reczny } = oczyscParametry(body);
        if (wPamieci.size) throw blad(409, 'Pokój z biegu już trwa — jeden naraz.');
        const dotad = await czytaj();
        const start = reczny ?? wybierzStart({ numer: dotad.length, pokojeProjektow: await cfg.pokojeSwiata(SWIAT_PROJEKTOW).catch(() => []), odwiedziny: policzOdwiedziny(dotad) });
        // bieg rusza PRZED zapisem łańcucha: 409/400 z Nocnego Biegu wraca do wołającego wprost, bez martwego wpisu
        const b = await cfg.bieg.zacznij({ ...pBiegu, swiat: start.swiat, pokoj: start.pokoj });
        const d = teraz(), s = d.toISOString().replace(/\D/g, '');
        const id = `pzb-${s.slice(0, 8)}-${s.slice(8, 14)}-${crypto.randomBytes(3).toString('hex')}`;
        const x = { id, stan: 'robi', etap: 'bieg', start, bieg: b.id, utworzono: d.toISOString(), postep: null, wpis: null, projekt: null, propozycja: null, powod: null, podsumowanie: null };
        wPamieci.add(id);
        await naDysk((l) => { l.push(x); });
        nadaj(`🏃 ruszył: start ${start.swiat}/${start.pokoj} (${start.dlaczego}) · bieg ${b.id}`);
        void przebieg(id, b.id).finally(() => wPamieci.delete(id));
        return x;
    }

    async function przebieg(id, idBiegu) {
        try {
            let b;
            for (;;) {
                await spij(odstep);
                b = await cfg.bieg.bieg(idBiegu);
                const postep = `${b.etap} · ${b.kroki ?? 0} kroków · odcinki ${b.odcinki?.length ?? 0} · zmontowane ${(b.montaze ?? []).filter((m) => m.stan === 'gotowe').length}`;
                await zmien(id, (x) => { x.postep = postep; });
                if (b.stan !== 'robi') break;
            }
            if (b.stan === 'blad') throw new Error(`bieg padł: ${b.powod ?? 'bez powodu'}`);
            const filmy = `${(b.montaze ?? []).filter((m) => m.stan === 'gotowe').length}/${b.odcinki?.length ?? 0} odcinków zmontowanych`;
            if (!b.projekt) {
                // bieg i filmy są — brak projektu to wynik, nie awaria (model nie zostawił dobrego blueprintu)
                const pod = `bieg ${b.id}: ${filmy} · 📜 ${b.wpis ? 'wpis bez projektu' : 'bez wpisu'}${b.status ? ` (${String(b.status).slice(0, 200)})` : ''}`;
                await zmien(id, (x) => { x.stan = 'gotowe'; x.etap = 'koniec'; x.wpis = b.wpis ?? null; x.podsumowanie = pod; x.zakonczono = teraz().toISOString(); });
                nadaj(`🏃 ${pod}`);
                return;
            }
            await zmien(id, (x) => { x.etap = 'pokoj'; x.wpis = b.wpis; x.projekt = b.projekt; });
            const wpis = ((await cfg.ksiega.stan()).wpisy ?? []).find((w) => w.id === b.wpis) ?? null;
            const zBiegu = { bieg: b.id, start: `${b.parametry?.swiat}/${b.parametry?.pokoj}`, wpis: b.wpis, najciekawsze: wpis?.najciekawsze || null, najtrudniejsze: wpis?.najtrudniejsze || null, kroki: b.kroki ?? null };
            const w = await cfg.budowniczy.pokojZProjektu({ projekt: b.projekt.id, zBiegu });
            const prop = w?.propozycja;
            if (!prop || prop.stan === 'blad') throw new Error(`projekt „${b.projekt.tytul}” nie trafił do Izby: ${prop?.powod ?? 'brak propozycji'}`);
            const pod = `bieg ${b.id}: ${filmy} · 🏃 „${b.projekt.tytul}” czeka w 📥 Izbie zgód (${prop.id})`;
            await zmien(id, (x) => { x.stan = 'gotowe'; x.etap = 'koniec'; x.propozycja = prop.id; x.podsumowanie = pod; x.zakonczono = teraz().toISOString(); });
            nadaj(`🏃 ✅ ${pod}`);
        } catch (e) {
            await zmien(id, (x) => { x.stan = 'blad'; x.powod = e.message; x.zakonczono = teraz().toISOString(); }).catch(() => {});
            nadaj(`🏃 ⚠️ ${e.message}`, 'blad');
        }
    }

    return { zacznij, lista, lancuch, sondaz, trwa: () => wPamieci.size > 0, czekaj: () => zapis };
}

export function zamontujTrasyPokojuZBiegu(app, P) {
    const blad = (res, e) => res.status(Number.isInteger(e.kod) ? e.kod : 400).json({ success: false, message: e.message });
    app.get('/api/pokoj-z-biegu', async (_req, res) => { try { res.json({ success: true, trwa: P.trwa(), lancuchy: await P.lista() }); } catch (e) { blad(res, e); } });
    app.post('/api/pokoj-z-biegu', async (req, res) => {
        try { const x = await P.zacznij(req.body ?? {}); res.json({ success: true, lancuch: x, sondaz: `/api/pokoj-z-biegu/${x.id}` }); } catch (e) { blad(res, e); }
    });
    app.get('/api/pokoj-z-biegu/:id', async (req, res) => { try { res.json({ success: true, ...(await P.sondaz(req.params.id)) }); } catch (e) { blad(res, e); } });
}

export default { utworzPokojZBiegu, zamontujTrasyPokojuZBiegu, wybierzStart, oczyscParametry, policzOdwiedziny };
