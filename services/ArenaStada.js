/**
 * 📜🔮 Arena Stada — ACH SQUER, etap C (Suweren 2026-12-19: „zadania dla stada pod projekty stricte dla tej gry”).
 * TeOgochi Budowniczy (jego karta i model przydziału) pisze dla areny RooM Companion paczkę treści:
 *   📜 zagadki rundy — cel z cechami Z LIST GRY (rodzaj, materiał, żywioł) + tytuł i wiersz PL/EN (wiersz nie zdradza materiału),
 *   🔮 wróżby Kuli — jedno zdanie nastroju przed zdarzeniem Kuli (mechanika gry bez zmian).
 * Paczka → 📥 Izba zgód (źródło `arena-stado`, ✓/✕ także z telefonu) → dopiero ✓ dopisuje ją do `public/arena/stado.json`
 * gry (i `dist/arena/stado.json`, gdy gra zbudowana). Gra czyta plik przy starcie areny (poza salą multiplayer).
 *
 * ⚠️ WALIDACJA TO KOD GRY: `sprawdzZagadke`/`sprawdzWrozbe` z `src/arena/stado.ts`, liczone w procesie generatora
 *    (`scripts/budowniczy/generator.mjs`, tryby arenaKatalog / arenaSprawdz) — most ich nie przepisuje.
 * ⚠️ TWORZYWA MODEL NIE ZNA (Suweren 2026-12-20: modele uparcie wpisywały „złoty”, „kryształowej” w wiersz): prompt nie ma
 *    listy materiałów ani pola `material`; most dobiera tworzywo PO odpowiedzi (`dobierzTworzywa`: hasz dnia i tytułu),
 *    materiał od modelu nadpisuje. Zakaz słów-tworzyw w wierszu dalej pilnuje gra.
 * ⚠️ RAZ NA DZIEŃ liczy most (`stan.json`); drugi raz = `{nic: true, powod}` (kształt Nocnej Zmiany). `wymus` omija.
 * ⚠️ Model mówi tylko JSON-em. Wpisy, które odpadły, idą w jedną poprawkę z błędami; zostaje to, co przeszło
 *    (paczka bez ani jednej zagadki i wróżby = błąd wprost, nic do Izby).
 * ⚠️ ✓ SPRAWDZA OD NOWA (zasady gry mogły się zmienić) i nie dubluje tytułów ani wróżb już będących w pliku.
 */
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import { podmien } from './PokojeSwiatow.js';
import { wyciagnijJson } from './BudowniczyPokojow.js';

export const ZAGADEK = 3, WROZB = 5;
const DZIEN = (d) => d.toISOString().slice(0, 10);
const blad = (kod, message, dodatki = {}) => Object.assign(new Error(message), { kod, ...dodatki });
const klucz = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, ' ').trim();

/** Prompt paczki — czyste (test). */
export function promptPaczki({ katalog, tytuly = [], dzien, zagadek = ZAGADEK, rodzaje = katalog.rodzajeWrozb }) {
    const lista = (c) => katalog.cechy[c].map((id) => `${id} (${katalog.slowa?.[id] ?? id})`).join(', ');
    return [
        `Dzień: ${dzien}. Piszesz treści do ACH SQUER — areny 8×8 w grze RooM Companion. Gracz wytwarza przedmiot i kładzie go na Piedestale;`,
        'przedmiot ma trzy cechy: rodzaj, żywioł i tworzywo. Ty wybierasz RODZAJ i ŻYWIOŁ celu; tworzywo dobiera Katedra i jest tajemnicą — nie znasz go i nie zgadujesz.',
        `CECHY (używaj WYŁĄCZNIE tych id): rodzaj: ${lista('rodzaj')}; zywiol: ${lista('zywiol')}.`,
        `Napisz ${zagadek} ZAGADKI rundy: tytuł (3–60 znaków) i wiersz 1–2 zdania (20–320 znaków) PL i EN. Wiersz to klimat i trop rodzaju/żywiołu —`,
        'NIE nazywaj ŻADNEGO tworzywa: ani materiału celu, ani innego (złoty, srebrny, kryształ, drewno, metal, żelazo, rdza, kamień, gold, silver, wood, metal, iron, rust, stone…) —',
        'inny materiał w wierszu to fałszywy trop. Mów o kształcie, użyciu, żywiole, miejscu. Różne cele, bez powtórek. Pisz poprawną polszczyzną (ą, ę, ó, ś, ź, ż).',
        rodzaje.length ? `Napisz ${rodzaje.length} WRÓŻB Kuli — DOKŁADNIE po jednej do każdego zdarzenia: ${rodzaje.join(', ')} (to tylko id w polu "rodzaj").` : 'Wróżb już nie trzeba (oddaj "wrozby": []).',
        'Wróżba to OBRAZ NASTROJU tuż przed zdarzeniem — pełne zdanie (co najmniej 4 słowa, 8–140 znaków) PL i EN: dźwięk, światło, cień, zapach, posadzka, Kula.',
        'Wróżba NIE nazywa zdarzenia ani zasad gry (tura, ruch, pole, cel, premia, nagroda, pułapka, skrót, podpowiedź, przeniesienie, znalezisko…) i nie ma liczb — gracz ma przeczuwać, nie wiedzieć.',
        'Przykład tonu (nie przepisuj): {"rodzaj": "pulapka", "pl": "Posadzka nagle cichnie, jakby wstrzymała oddech.", "en": "The floor falls silent, as if holding its breath."}.',
        tytuly.length ? `Na arenie są już zagadki (nie powtarzaj tytułów): ${tytuly.slice(0, 40).join('; ')}` : 'Na arenie nie ma jeszcze zagadek Stada.',
        'Oddaj TYLKO JSON: {"zagadki": [{"tytul": "", "tytulEn": "", "wiersz": "", "wierszEn": "", "cel": {"rodzaj": "<id>", "zywiol": "<id>"}}], "wrozby": [{"rodzaj": "<id>", "pl": "", "en": ""}]}',
    ].join('\n');
}

/** 🔒 Tworzywo celu dobiera most, nie model — hasz dnia i tytułu, materiał od modelu nadpisany — czyste (test). */
export function dobierzTworzywa(paczka, materialy, dzien) {
    if (!paczka || typeof paczka !== 'object' || !Array.isArray(materialy) || !materialy.length) return paczka;
    const zagadki = (Array.isArray(paczka.zagadki) ? paczka.zagadki : []).map((z) => {
        if (!z || typeof z !== 'object') return z;
        const h = crypto.createHash('sha256').update(`${dzien}|${klucz(z.tytul)}`).digest().readUInt32BE(0);
        return { ...z, cel: { ...(z.cel && typeof z.cel === 'object' ? z.cel : {}), material: materialy[h % materialy.length] } };
    });
    return { ...paczka, zagadki };
}

/** Wynik walidacji gry → przyjęte + błędy z numerami (do poprawki modelu) — czyste (test). */
export function rozdzielWynik(w) {
    const zagadki = [], wrozby = [], bledy = [];
    (w?.zagadki ?? []).forEach((x, i) => (x.zagadka ? zagadki.push(x.zagadka) : bledy.push(`zagadka ${i + 1}: ${x.bledy.join('; ')}`)));
    (w?.wrozby ?? []).forEach((x, i) => (x.wrozba ? wrozby.push(x.wrozba) : bledy.push(`wróżba ${i + 1}: ${x.bledy.join('; ')}`)));
    return { zagadki, wrozby, bledy };
}

/** Dokłada przyjęte wpisy do pliku gry bez dubli (tytuł PL / tekst PL) — czyste (test). */
export function dolozDoPliku(plik, { zagadki, wrozby }, { autor, zrodlo }) {
    const p = { zagadki: Array.isArray(plik?.zagadki) ? [...plik.zagadki] : [], wrozby: Array.isArray(plik?.wrozby) ? [...plik.wrozby] : [] };
    const tytuly = new Set(p.zagadki.map((z) => klucz(z.tytul))), teksty = new Set(p.wrozby.map((w) => klucz(w.pl)));
    const dodane = { zagadki: 0, wrozby: 0, dubli: 0 };
    zagadki.forEach((z, i) => {
        if (tytuly.has(klucz(z.tytul))) { dodane.dubli++; return; }
        tytuly.add(klucz(z.tytul)); dodane.zagadki++;
        p.zagadki.push({ ...z, id: `${zrodlo}-z${i + 1}`, autor });
    });
    wrozby.forEach((w, i) => {
        if (teksty.has(klucz(w.pl))) { dodane.dubli++; return; }
        teksty.add(klucz(w.pl)); dodane.wrozby++;
        p.wrozby.push({ ...w, id: `${zrodlo}-w${i + 1}`, autor });
    });
    return { plik: p, dodane };
}

/**
 * @param {{ katalog: string, gra: string, generator: { arenaKatalog: () => Promise<any>, arenaSprawdz: (p:any) => Promise<any> },
 *   pisz: (o:{system:string, prompt:string, model:string}) => Promise<string>, model: () => string, karta?: () => Promise<string|null>,
 *   czyWyklute?: () => Promise<boolean>, szyna?: any, teraz?: () => Date, autor?: string }} cfg
 */
export function utworzArenaStada(cfg) {
    const KAT = cfg.katalog, PLIK_STANU = path.join(KAT, 'stan.json'), PROP = path.join(KAT, 'propozycje');
    const teraz = cfg.teraz ?? (() => new Date());
    const AUTOR = cfg.autor ?? '🏗️ Budowniczy';
    const plikGry = () => path.join(cfg.gra, 'public', 'arena', 'stado.json');
    const plikDist = () => path.join(cfg.gra, 'dist', 'arena', 'stado.json');
    const wiesc = (tresc, rodzaj = 'praca') => cfg.szyna?.nadaj?.({ agent: 'Arena Stada', rodzaj, tresc })?.catch?.(() => {});
    let kolejka = Promise.resolve();
    const poKolei = (fn) => { const ta = kolejka.catch(() => {}).then(fn); kolejka = ta.catch(() => {}); return ta; };
    const czytajJson = async (p, dom) => { try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return dom; } };
    async function zapiszJson(p, v) {
        await fs.mkdir(path.dirname(p), { recursive: true });
        const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(v, null, 2));
        await podmien(tmp, p);
    }
    const idOk = (id) => /^as-[a-f0-9]{8}$/.test(String(id));
    const plikProp = (id) => path.join(PROP, `${id}.json`);

    async function propozycje() {
        const out = [];
        for (const f of await fs.readdir(PROP).catch(() => [])) if (f.endsWith('.json')) { const p = await czytajJson(path.join(PROP, f), null); if (p) out.push(p); }
        return out.sort((a, b) => String(b.utworzono).localeCompare(String(a.utworzono)));
    }
    const naArenie = () => czytajJson(plikGry(), { zagadki: [], wrozby: [] });

    /** Model → paczka sprawdzona kodem gry; jedna poprawka tego, co odpadło. */
    async function paczkaZModelu(katalog, tytuly) {
        const model = cfg.model();
        const karta = (await cfg.karta?.().catch(() => null)) ?? 'Jesteś Budowniczy — TeOgochi Katedry OtakOS, buduje światy gry RooM Companion.';
        const system = `${karta}\n\nTERAZ PISZESZ ZAGADKI I WRÓŻBY ARENY ACH SQUER. Odpowiadasz tylko JSON-em.`;
        const baza = promptPaczki({ katalog, tytuly, dzien: DZIEN(teraz()) });
        const zebrane = { zagadki: [], wrozby: [] };
        const brakujace = () => katalog.rodzajeWrozb.filter((r) => !zebrane.wrozby.some((w) => w.rodzaj === r));
        let prompt = baza, bledy = [];
        for (let proba = 0; proba < 2; proba++) {
            const j = dobierzTworzywa(wyciagnijJson(await cfg.pisz({ system, prompt, model })), katalog.cechy.material, DZIEN(teraz()));
            if (!j) { bledy = ['odpowiedź nie jest obiektem JSON']; }
            else {
                const w = rozdzielWynik(await cfg.generator.arenaSprawdz(j));
                zebrane.zagadki.push(...w.zagadki);
                // po jednej wróżbie na zdarzenie Kuli: druga do tego samego zdarzenia odpada, brakujące idą w poprawkę
                for (const x of w.wrozby) if (brakujace().includes(x.rodzaj)) zebrane.wrozby.push(x); else w.bledy.push(`wróżba „${x.rodzaj}” już jest — potrzebne: ${brakujace().join(', ') || 'nic'}`);
                bledy = w.bledy;
            }
            const brakZ = Math.max(0, ZAGADEK - zebrane.zagadki.length), brakW = brakujace();
            if (!brakZ && !brakW.length) break;
            prompt = `${promptPaczki({ katalog, tytuly: [...tytuly, ...zebrane.zagadki.map((z) => z.tytul)], dzien: DZIEN(teraz()), zagadek: brakZ, rodzaje: brakW })}\n\nTWOJE POPRZEDNIE WPISY ODPADŁY: ${bledy.join(' | ') || 'brak JSON-a'}. Napisz brakujące od nowa (${brakZ} zagadek, wróżby: ${brakW.join(', ') || 'żadnych'}), sam JSON.`;
        }
        if (!zebrane.zagadki.length && !zebrane.wrozby.length) throw blad(422, `model dwa razy nie oddał ani jednej dobrej zagadki ani wróżby: ${bledy.slice(0, 4).join('; ')}`);
        return { ...zebrane, model, bledy };
    }

    /** 📜🔮 Paczka dnia → 📥 Izba zgód. */
    function zaproponuj({ wymus = false } = {}) {
        return poKolei(async () => {
            const dzien = DZIEN(teraz());
            const s = await czytajJson(PLIK_STANU, {});
            if (!wymus && s.dzien === dzien) return { nic: true, powod: `paczka areny na ${dzien} już jest (${s.ostatnia ?? '—'})` };
            if (cfg.czyWyklute && !(await cfg.czyWyklute())) throw blad(409, 'Budowniczy nie jest jeszcze wykluty — wykluj jego Jajo w Domu TeOgochi.');
            if (!fsSync.existsSync(cfg.gra)) throw blad(500, `Nie widzę gry RooM Companion w ${cfg.gra}.`);
            const id = `as-${crypto.randomBytes(4).toString('hex')}`;
            const prop = { id, stan: 'robi', utworzono: teraz().toISOString(), dzien, model: null, zagadki: [], wrozby: [], uwagi: [], powod: null };
            await zapiszJson(plikProp(id), prop);
            await zapiszJson(PLIK_STANU, { ...s, dzien, ostatnia: id });
            try {
                const katalog = await cfg.generator.arenaKatalog();
                const obecne = await naArenie();
                const w = await paczkaZModelu(katalog, (obecne.zagadki ?? []).map((z) => z.tytul));
                Object.assign(prop, { model: w.model, zagadki: w.zagadki.slice(0, ZAGADEK), wrozby: w.wrozby.slice(0, WROZB), uwagi: w.bledy.slice(0, 6), stan: 'do_zgody' });
                await wiesc(`📜🔮 Arena: ${prop.zagadki.length} zagadek i ${prop.wrozby.length} wróżb Kuli (${w.model}) czeka w 📥 Izbie zgód.`);
            } catch (e) {
                Object.assign(prop, { stan: 'blad', powod: e.message });
                await wiesc(`📜 ⚠️ paczka areny: ${e.message}`, 'blad');
            }
            await zapiszJson(plikProp(id), prop);
            return { propozycja: prop };
        });
    }

    function decyduj(id, akcja, { powod = null } = {}) {
        if (!idOk(id)) throw blad(400, 'Złe id propozycji.');
        return poKolei(async () => {
            const prop = await czytajJson(plikProp(id), null);
            if (!prop) throw blad(404, 'Nie ma takiej propozycji.');
            if (prop.stan !== 'do_zgody') return { stan: prop.stan, juz: true };
            const decyzja = { kiedy: teraz().toISOString(), powod: powod ? String(powod).slice(0, 500) : null };
            if (akcja === 'odrzuc') Object.assign(prop, { stan: 'odrzucona', decyzja });
            else if (akcja === 'przyjmij') {
                // zasady gry mogły się zmienić od propozycji — sprawdzamy jeszcze raz
                const w = rozdzielWynik(await cfg.generator.arenaSprawdz({ zagadki: prop.zagadki, wrozby: prop.wrozby }));
                if (!w.zagadki.length && !w.wrozby.length) throw blad(422, `gra nie przyjmuje już tej paczki: ${w.bledy.slice(0, 3).join('; ')}`);
                const { plik, dodane } = dolozDoPliku(await naArenie(), w, { autor: AUTOR, zrodlo: id });
                await zapiszJson(plikGry(), plik);
                if (fsSync.existsSync(path.dirname(path.dirname(plikDist())))) await zapiszJson(plikDist(), plik);
                Object.assign(prop, { stan: 'przyjeta', decyzja, dodane, odpadly: w.bledy });
                await wiesc(`📜 ✓ Arena: +${dodane.zagadki} zagadek, +${dodane.wrozby} wróżb (razem ${plik.zagadki.length} / ${plik.wrozby.length}).`);
            } else throw blad(400, `Nieznana akcja „${akcja}”.`);
            await zapiszJson(plikProp(id), prop);
            return { stan: prop.stan, dodane: prop.dodane ?? null };
        });
    }

    /** Źródło Izby zgód — odczyt bez skutków ubocznych; ✓/✕ także z telefonu (nie wydaje modelu, GPU ani kredytu). */
    const zrodloIzby = {
        id: 'arena-stado', emoji: '📜', nazwa: 'Arena Stada (ACH SQUER)',
        czekajace: async () => (await propozycje()).filter((p) => p.stan === 'do_zgody').map((p) => ({
            id: p.id, kiedy: p.utworzono,
            tytul: `📜 Arena: ${p.zagadki.length} zagadek · 🔮 ${p.wrozby.length} wróżb Kuli (${p.model})`,
            opis: [
                ...p.zagadki.map((z) => `📜 „${z.tytul}” — ${z.wiersz} [${z.cel.rodzaj} · ${z.cel.material} · ${z.cel.zywiol}]`),
                ...p.wrozby.map((w) => `🔮 ${w.rodzaj}: ${w.pl}`),
            ].join('\n').slice(0, 1500),
            obrazy: [],
            akcje: [{ id: 'przyjmij', etykieta: '✓ na arenę', zdalnie: true }, { id: 'odrzuc', etykieta: '✕ odrzuć', zdalnie: true }],
        })),
        decyduj: (id, akcja, o) => decyduj(id, akcja, o),
    };

    const stan = async () => ({ ...(await czytajJson(PLIK_STANU, {})), naArenie: await naArenie().then((p) => ({ zagadki: p.zagadki?.length ?? 0, wrozby: p.wrozby?.length ?? 0 })) });
    return { zaproponuj, decyduj, propozycje, stan, zrodloIzby };
}

export function zamontujTrasyArenyStada(app, A) {
    const padla = (w) => (w?.propozycja?.stan === 'blad' ? Promise.reject(Object.assign(new Error(w.propozycja.powod ?? 'propozycja padła'), { kod: 422 })) : w);
    const odp = (res, p) => Promise.resolve().then(() => p()).then(padla).then((w) => res.json({ success: true, ...w })).catch((e) => res.status(e.kod ?? 400).json({ success: false, message: e.message }));
    app.get('/api/arena-stado', (_req, res) => odp(res, async () => ({ stan: await A.stan(), propozycje: (await A.propozycje()).slice(0, 30) })));
    app.post('/api/arena-stado/zaproponuj', (req, res) => odp(res, () => A.zaproponuj({ wymus: req.body?.wymus === true })));
    app.post('/api/arena-stado/:id/:akcja', (req, res) => odp(res, () => A.decyduj(req.params.id, req.params.akcja, req.body ?? {})));
}

export default { utworzArenaStada, zamontujTrasyArenyStada, promptPaczki, rozdzielWynik, dolozDoPliku, dobierzTworzywa };
