/**
 * 🏗️ Budowniczy Pokojów — TeOgochi od pokojów RooM Companion (Suweren 2026-12-17: „nowe Jajo TeOgochi specjalnie od
 * takich pokoji… niech buduje 1 dziennie i dokłada do puli… cotygodniowe jak i dzienne dodatki do istniejących roomów…
 * nowe postacie, które zaczepiają kontestanta zbędnymi wskazówkami lub prowadzą przez nowy quest”).
 *
 * Trzy prace, każda kończy się w 📥 Izbie zgód — nic nie wchodzi do gry bez ✓ Suwerena:
 *   🏗️ pokój dnia   — model pisze PROJEKT (tytuł, opis, wygląd z listy, 1–2 zagadki z listy), a pokój rozstawia GENERATOR
 *                     gry (ten sam co Kreator i Księga), więc każdy da się przejść. Projekt ląduje w Księdze („czeka”),
 *                     ✓ = `KsiegaAI.zbudowany` → świat `projekty-ai` (pula pokojów), ✕ = projekt odrzucony.
 *   ✨ dodatek dnia — rekwizyty i światło do istniejącego pokoju drogą Stada Światów (`zaproponuj {autor: 'budowniczy'}`):
 *                     te same limity, obrysy, zrzuty „teraz / po” i ta sama Izba (źródło `swiaty`).
 *   🎭 postać tygodnia — patrz `postacTygodnia` (zaczepiacz albo przewodnik questa).
 *
 * ⚠️ RAZ NA DZIEŃ / TYDZIEŃ liczy most (`stan.json`), nie zegar ściany: drugi raz tego samego dnia = `{nic: true, powod}`
 *    (kształt, który Nocna Zmiana rozumie jako „nie było czego robić”). `wymus: true` omija to tylko z ręki Suwerena.
 * ⚠️ GENERATOR TO KOD GRY (.ts) — liczy się w osobnym procesie (`scripts/budowniczy/generator.mjs`), most go nie importuje.
 * ⚠️ Model mówi tylko słowami (JSON). Zły projekt = jedna poprawka z listą błędów, potem błąd wprost.
 */
import { podmien } from './PokojeSwiatow.js';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { oczyscBlueprint, SWIAT_PROJEKTOW } from './KsiegaAI.js';

export const AUTOR = 'budowniczy';
const DZIEN = (d) => d.toISOString().slice(0, 10);
/** Poniedziałek tygodnia (ISO) jako klucz „raz na tydzień”. */
export function tydzien(d) {
    const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
    return DZIEN(x);
}
const blad = (kod, message, dodatki = {}) => Object.assign(new Error(message), { kod, ...dodatki });
/** FNV-1a — ten sam hasz co `ziarnoZ` gry (czyste). */
export function ziarnoZ(tekst) {
    let h = 0x811c9dc5;
    for (const z of String(tekst)) { h ^= z.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
}

/** Wyciąga pierwszy obiekt JSON z odpowiedzi modelu (bez <think> i płotków) — czyste. */
export function wyciagnijJson(tekst) {
    const t = String(tekst ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '');
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b <= a) return null;
    try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; }
}

/** Manifest do podglądu: ten sam pokój, ale w świecie startowym gry (wyjście i tak prowadzi do Mini Katedry) — czyste. */
export const manifestPodgladu = (m) => ({ ...m, swiat: 'one-jo-puso' });

/** Prompt pokoju dnia — czyste (test). */
export function promptPokoju({ katalog, tytulyPuli = [], dzien }) {
    return [
        `Dzień: ${dzien}. Zaprojektuj JEDEN nowy pokój do gry RooM Companion (eskapada: gracz albo Towarzysz AI szuka wyjścia).`,
        'Pokój rozstawi generator gry — Ty dajesz tylko PROJEKT słowami. Wybierz wygląd i 1–2 zagadki WYŁĄCZNIE z list:',
        `WYGLĄDY (motyw): ${katalog.motywy.map((m) => `${m.id} (${m.nazwa})`).join(', ')}`,
        `ZAGADKI (mechaniki): ${katalog.mechaniki.map((m) => `${m.id} (${m.nazwa})`).join(', ')}`,
        tytulyPuli.length ? `W puli są już (nie powtarzaj tytułów ani klimatu): ${tytulyPuli.slice(0, 30).join('; ')}` : 'Pula jest pusta — to pierwszy pokój.',
        'Oddaj TYLKO JSON: {"tytul": "3–60 znaków", "opis": "1–2 zdania klimatu, do 300 znaków", "tytulEn": "ten sam tytuł po angielsku", "opisEn": "ten sam opis po angielsku", "motyw": "<id wyglądu>", "mechaniki": ["<id>", "<id?>"]}',
    ].join('\n');
}

/** Sprawdza projekt modelu względem katalogu gry — czyste (test). */
export function sprawdzProjekt(surowy, katalog, ziarno) {
    if (!surowy || typeof surowy !== 'object') return { blueprint: null, bledy: ['odpowiedź nie jest obiektem JSON'] };
    const w = oczyscBlueprint(surowy, ziarno);
    const bledy = [...w.bledy];
    const motywy = new Set(katalog.motywy.map((m) => m.id));
    if (w.blueprint && !motywy.has(w.blueprint.motyw)) bledy.push(`motyw „${w.blueprint.motyw}” spoza listy: ${[...motywy].join(', ')}`);
    return { blueprint: bledy.length ? null : w.blueprint, bledy };
}

/**
 * @param {{ katalog: string, ksiega: any, generator: { katalog: () => Promise<any>, zbuduj: (o:any) => Promise<any> },
 *   pisz: (o:{system:string, prompt:string, model:string}) => Promise<string>, model: () => string, karta?: () => Promise<string|null>,
 *   czyWyklute: () => Promise<boolean>, zrzut?: Function, stado?: { zaproponuj: Function, propozycje?: Function }, pokojeSwiata?: (swiat:string) => Promise<string[]>,
 *   postacie?: any, szyna?: any, teraz?: () => Date }} cfg
 */
export function utworzBudowniczego(cfg) {
    const KAT = cfg.katalog, PLIK_STANU = path.join(KAT, 'stan.json'), PROP = path.join(KAT, 'propozycje'), ZRZUTY = path.join(KAT, 'zrzuty');
    const teraz = cfg.teraz ?? (() => new Date());
    const wiesc = (tresc, rodzaj = 'praca') => cfg.szyna?.nadaj?.({ agent: 'Budowniczy Pokojów', rodzaj, tresc })?.catch?.(() => {});
    let kolejka = Promise.resolve();
    const poKolei = (fn) => { const ta = kolejka.catch(() => {}).then(fn); kolejka = ta.catch(() => {}); return ta; };
    const czytajJson = async (p, dom) => { try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return dom; } };
    async function zapiszJson(p, v) {
        await fs.mkdir(path.dirname(p), { recursive: true });
        const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(v, null, 2));
        await podmien(tmp, p);
    }
    const stan = () => czytajJson(PLIK_STANU, {});
    const plikProp = (id) => path.join(PROP, `${id}.json`);
    const idOk = (id) => /^b-[a-f0-9]{8}$/.test(String(id));

    async function systemPrompt(zadanie) {
        const karta = (await cfg.karta?.().catch(() => null)) ?? 'Jesteś Budowniczy — TeOgochi Katedry OtakOS, buduje pokoje gry RooM Companion.';
        return `${karta}\n\n${zadanie}`;
    }

    /** Model → projekt; jedna poprawka z błędami. */
    async function projektZModelu(katalog, tytulyPuli, ziarno) {
        const model = cfg.model();
        const system = await systemPrompt('TERAZ PROJEKTUJESZ POKÓJ DNIA. Odpowiadasz tylko JSON-em.');
        let prompt = promptPokoju({ katalog, tytulyPuli, dzien: DZIEN(teraz()) });
        let bledy = [];
        for (let proba = 0; proba < 2; proba++) {
            const tekst = await cfg.pisz({ system, prompt, model });
            const w = sprawdzProjekt(wyciagnijJson(tekst), katalog, ziarno);
            if (w.blueprint) return { blueprint: w.blueprint, model };
            bledy = w.bledy;
            prompt = `${prompt}\n\nTWÓJ POPRZEDNI PROJEKT ODPADŁ: ${bledy.join('; ')}. Popraw i oddaj sam JSON.`;
        }
        throw blad(422, `model dwa razy nie oddał dobrego projektu: ${bledy.join('; ')}`);
    }

    /** Zrzut pokoju do Izby (nie wyszedł = propozycja i tak idzie, z uwagą). */
    async function podglad(prop) {
        if (!cfg.zrzut) return;
        try {
            const znak = `${prop.id}-pokoj`;
            // podgląd w świecie, który na pewno istnieje: `projekty-ai` powstaje dopiero z pierwszym ✓ (gra: swiat.json 404)
            const w = await cfg.zrzut({ zapytanie: `probaJson=${encodeURIComponent(JSON.stringify(manifestPodgladu(prop.manifest)))}&znak=${znak}`, plik: path.join(ZRZUTY, `${znak}.png`), warunek: `(() => { const g = window.__gra; return !!g && g.znak === ${JSON.stringify(znak)} && (g.stan === 'blad' || (g.stan === 'gra' && !!g.bryly && g.bryly.gotowe + g.bryly.bledy.length === g.bryly.wszystkie)); })()` });
            prop.zrzut = typeof w === 'string' ? w : w?.plik ?? null;
        } catch (e) { prop.uwagaZrzutu = `bez podglądu: ${e.message.slice(0, 200)}`; }
    }

    /**
     * 🏃 Pokój z biegu (Suweren 2026-12-18, playbook „pokój z biegu”): projekt, który Towarzysz zostawił w Księdze na koniec
     * Nocnego Biegu → generator → podgląd → 📥 Izba zgód (ten sam ✓/✕ co pokój dnia). Bez limitu dnia (liczy się bieg,
     * nie kalendarz) i bez Jaja — projektantem jest Towarzysz, nie Budowniczy. Ten sam projekt drugi raz = ta sama propozycja.
     * ⚠️ Nie buduje pokoju: buduje dopiero ✓ Suwerena (`decyduj → ksiega.zbudowany`).
     */
    function pokojZProjektu({ projekt: idProjektu, zBiegu = null } = {}) {
        return poKolei(async () => {
            if (!/^p-\d{8}-[a-f0-9]{6}$/.test(String(idProjektu))) throw blad(400, 'Złe id projektu z Księgi.');
            const juz = (await propozycje()).find((p) => p.projekt === idProjektu && p.stan !== 'blad');
            if (juz) return { propozycja: juz, juz: true };
            const wszystkie = (await cfg.ksiega.stan()).projekty ?? [];
            const p = wszystkie.find((x) => x.id === idProjektu);
            if (!p) throw blad(404, `W Księdze nie ma projektu „${idProjektu}”.`);
            if (p.stan !== 'czeka') throw blad(409, `Projekt „${p.tytul}” jest już ${p.stan}.`);
            const id = `b-${crypto.randomBytes(4).toString('hex')}`;
            const blueprint = { tytul: p.tytul, opis: p.opis, motyw: p.motyw, mechaniki: p.mechaniki, ...(p.tytulEn ? { tytulEn: p.tytulEn } : {}), ...(p.opisEn ? { opisEn: p.opisEn } : {}) };
            // 2026-12-18 na żywo: bieg w „Archiwum” zaprojektował znowu sanktuarium + lustra + zagadka — Izba ma to widzieć wprost
            const podobne = wszystkie.filter((x) => x.id !== p.id && x.stan === 'zbudowany' && x.motyw === p.motyw && [...x.mechaniki].sort().join('+') === [...p.mechaniki].sort().join('+')).map((x) => x.tytul).slice(0, 5);
            const prop = { id, rodzaj: 'pokoj', zrodlo: 'bieg', stan: 'robi', podobne, utworzono: teraz().toISOString(), dzien: DZIEN(teraz()), model: p.model, projekt: p.id, kod: p.kod, blueprint, manifest: null, zrzut: null, powod: null, uwagaZrzutu: null, zBiegu };
            await zapiszJson(plikProp(id), prop);
            try {
                const g = await cfg.generator.zbuduj({ blueprint, ziarno: p.ziarno, id: p.id });
                // projekt zostaje „czeka” w Księdze: zły generator to błąd kodu gry, nie projektu — Suweren może go zbudować w grze
                if (!g?.ok) throw blad(422, `generator nie postawił pokoju: ${(g?.bledy ?? []).slice(0, 4).join('; ')}`);
                Object.assign(prop, { manifest: g.manifest, nazwa: g.manifest.nazwa });
                await podglad(prop);
                prop.stan = 'do_zgody';
                await wiesc(`🏃 Pokój z biegu „${p.tytul}” (${p.motyw} · ${p.mechaniki.join(' + ')}, ${p.model}) czeka w 📥 Izbie zgód.`);
            } catch (e) {
                Object.assign(prop, { stan: 'blad', powod: e.message });
                await wiesc(`🏃 ⚠️ pokój z biegu: ${e.message}`, 'blad');
            }
            await zapiszJson(plikProp(id), prop);
            return { propozycja: prop };
        });
    }

    /** 🏗️ Pokój dnia → Księga („czeka”) → generator → zrzut → Izba zgód. */
    async function pokojDnia({ wymus = false } = {}) {
        const dzien = DZIEN(teraz());
        const s = await stan();
        if (!wymus && s.pokojDnia === dzien) return { nic: true, powod: `pokój na ${dzien} już jest (${s.ostatniPokoj ?? '—'})` };
        if (!(await cfg.czyWyklute())) throw blad(409, 'Budowniczy nie jest jeszcze wykluty — wykluj jego Jajo w Domu TeOgochi.');
        if ((await propozycje()).some((p) => p.rodzaj === 'pokoj' && p.stan === 'robi')) throw blad(409, 'Budowniczy już stawia pokój — jeden naraz.');
        const id = `b-${crypto.randomBytes(4).toString('hex')}`;
        const prop = { id, rodzaj: 'pokoj', stan: 'robi', utworzono: teraz().toISOString(), dzien, model: null, projekt: null, blueprint: null, manifest: null, zrzut: null, powod: null, uwagaZrzutu: null };
        await zapiszJson(plikProp(id), prop);
        await zapiszJson(PLIK_STANU, { ...s, pokojDnia: dzien, ostatniPokoj: id });
        try {
            const katalog = await cfg.generator.katalog();
            const pula = (await cfg.ksiega.stan()).projekty ?? [];
            const ziarno = ziarnoZ(`${dzien}|${id}`);
            const { blueprint, model } = await projektZModelu(katalog, pula.map((p) => p.tytul), ziarno);
            const { projekt } = await cfg.ksiega.dodajProjekt({ blueprint, ziarno, model, autor: '🏗️ Budowniczy' });
            const g = await cfg.generator.zbuduj({ blueprint, ziarno, id: projekt.id });
            if (!g?.ok) { await cfg.ksiega.odrzuc(projekt.id).catch(() => {}); throw blad(422, `generator nie postawił pokoju: ${(g?.bledy ?? []).slice(0, 4).join('; ')}`); }
            Object.assign(prop, { model, blueprint, projekt: projekt.id, kod: projekt.kod, manifest: g.manifest, nazwa: g.manifest.nazwa });
            await podglad(prop);
            prop.stan = 'do_zgody';
            await wiesc(`🏗️ Pokój dnia „${blueprint.tytul}” (${blueprint.motyw} · ${blueprint.mechaniki.join(' + ')}) czeka w 📥 Izbie zgód.`);
        } catch (e) {
            Object.assign(prop, { stan: 'blad', powod: e.message });
            await wiesc(`🏗️ ⚠️ pokój dnia: ${e.message}`, 'blad');
        }
        await zapiszJson(plikProp(id), prop);
        return { propozycja: prop };
    }

    /** ✨ Dodatek dnia: następny pokój po kolei (pula + świat główny) → Stado Światów z autorem Budowniczym. */
    async function dodatekDnia({ wymus = false, swiat = null, pokoj = null } = {}) {
        if (!cfg.stado) throw blad(501, 'Stado Światów nie jest podpięte.');
        const dzien = DZIEN(teraz());
        const s = await stan();
        if (!wymus && s.dodatekDnia === dzien) return { nic: true, powod: `dodatek na ${dzien} już był (${s.ostatniDodatek ?? '—'})` };
        let cel = swiat && pokoj ? { swiat, pokoj } : null;
        if (!cel) {
            const kandydaci = [];
            for (const sw of ['one-jo-puso', SWIAT_PROJEKTOW]) for (const p of (await cfg.pokojeSwiata?.(sw).catch(() => []) ?? [])) kandydaci.push({ swiat: sw, pokoj: p });
            if (!kandydaci.length) return { nic: true, powod: 'nie widzę pokojów do upiększenia' };
            cel = kandydaci[(s.dodatkow ?? 0) % kandydaci.length];
        }
        const prop = await cfg.stado.zaproponuj({ ...cel, autor: AUTOR });
        await zapiszJson(PLIK_STANU, { ...(await stan()), dodatekDnia: dzien, ostatniDodatek: `${cel.swiat}/${cel.pokoj}`, dodatkow: (s.dodatkow ?? 0) + 1 });
        await wiesc(`✨ Dodatek dnia: ${cel.swiat}/${cel.pokoj} — propozycja ${prop.id} trafi do 📥 Izby zgód.`);
        return { cel, propozycja: prop };
    }

    /** 🎭 Postać tygodnia — oddelegowana do modułu postaci (krok „postacie”). */
    async function postacTygodnia({ wymus = false, swiat = null, pokoj = null, rodzaj = null } = {}) {
        if (!cfg.postacie) throw blad(501, 'Postacie Budowniczego nie są podpięte.');
        const t = tydzien(teraz());
        const s = await stan();
        if (!wymus && s.postacTygodnia === t) return { nic: true, powod: `postać na tydzień od ${t} już jest (${s.ostatniaPostac ?? '—'})` };
        if (!(await cfg.czyWyklute())) throw blad(409, 'Budowniczy nie jest jeszcze wykluty — wykluj jego Jajo w Domu TeOgochi.');
        const w = await cfg.postacie.zaproponuj({ swiat, pokoj, rodzaj, model: cfg.model(), karta: await systemPrompt('TERAZ TWORZYSZ POSTAĆ DO POKOJU. Odpowiadasz tylko JSON-em.') });
        await zapiszJson(PLIK_STANU, { ...(await stan()), postacTygodnia: t, ostatniaPostac: w.propozycja?.id ?? null });
        return w;
    }

    async function propozycje() {
        const out = [];
        for (const f of await fs.readdir(PROP).catch(() => [])) if (f.endsWith('.json')) { const p = await czytajJson(path.join(PROP, f), null); if (p) out.push(p); }
        return out.sort((a, b) => String(b.utworzono).localeCompare(String(a.utworzono)));
    }

    function decyduj(id, akcja, { powod = null } = {}) {
        if (!idOk(id)) throw blad(400, 'Złe id propozycji.');
        return poKolei(async () => {
            const prop = await czytajJson(plikProp(id), null);
            if (!prop) throw blad(404, 'Nie ma takiej propozycji.');
            if (prop.stan !== 'do_zgody') return { stan: prop.stan, juz: true };
            const decyzja = { kiedy: teraz().toISOString(), powod: powod ? String(powod).slice(0, 500) : null };
            if (akcja === 'odrzuc') {
                await cfg.ksiega.odrzuc(prop.projekt).catch(() => {});
                Object.assign(prop, { stan: 'odrzucona', decyzja });
            } else if (akcja === 'przyjmij') {
                const w = await cfg.ksiega.zbudowany(prop.projekt, prop.manifest);
                Object.assign(prop, { stan: 'przyjeta', decyzja, pokoj: `${w.swiat}/${w.pokoj}` });
                await wiesc(`🏗️ ✓ „${prop.nazwa}” wszedł do puli pokojów (${w.swiat}/${w.pokoj}).`);
            } else throw blad(400, `Nieznana akcja „${akcja}”.`);
            await zapiszJson(plikProp(id), prop);
            return { stan: prop.stan, pokoj: prop.pokoj ?? null };
        });
    }

    /** Źródło Izby zgód — odczyt bez skutków ubocznych; ✓/✕ także z telefonu (nie wydaje GPU ani kredytu). */
    const zrodloIzby = {
        id: 'budowniczy', emoji: '🏗️', nazwa: 'Budowniczy Pokojów',
        czekajace: async () => (await propozycje()).filter((p) => p.stan === 'do_zgody' && p.rodzaj === 'pokoj').map((p) => ({
            id: p.id, kiedy: p.utworzono, tytul: `${p.zrodlo === 'bieg' ? '🏃 Pokój z biegu' : '🏗️ Pokój dnia'}: ${p.nazwa} (${p.blueprint?.motyw} · ${p.blueprint?.mechaniki?.join(' + ')})`,
            opis: [p.blueprint?.opis, p.zBiegu?.najtrudniejsze ? `najtrudniejsze w biegu: ${p.zBiegu.najtrudniejsze}` : null, p.zBiegu?.bieg ? `bieg ${p.zBiegu.bieg}` : null,
                p.podobne?.length ? `⚠️ ten sam wygląd i zagadki co w puli: ${p.podobne.join(', ')}` : null,
                `kod ${p.kod}`, `model ${p.model}`, p.uwagaZrzutu].filter(Boolean).join(' · ').slice(0, 700),
            obrazy: p.zrzut && fsSync.existsSync(p.zrzut) ? [p.zrzut] : [],
            akcje: [{ id: 'przyjmij', etykieta: '✓ do puli', zdalnie: true }, { id: 'odrzuc', etykieta: '✕ odrzuć', zdalnie: true }],
        })),
        decyduj: (id, akcja, o) => decyduj(id, akcja, o),
    };

    return { pokojDnia, pokojZProjektu, dodatekDnia, postacTygodnia, propozycje, decyduj, stan, zrodloIzby, postacie: cfg.postacie ?? null };
}

export function zamontujTrasyBudowniczego(app, B) {
    // propozycja, która padła w środku (model, generator), to BŁĄD dla wołającego — Nocna Zmiana nie może zapisać „OK”
    const padla = (w) => (w?.propozycja?.stan === 'blad' ? Promise.reject(Object.assign(new Error(w.propozycja.powod ?? 'propozycja padła'), { kod: 422 })) : w);
    const odp = (res, p) => p.then(padla).then((w) => res.json({ success: true, ...w })).catch((e) => res.status(e.kod ?? 400).json({ success: false, message: e.message, bledy: e.bledy }));
    app.get('/api/budowniczy', (_req, res) => odp(res, (async () => ({ stan: await B.stan(), propozycje: (await B.propozycje()).slice(0, 30), postacie: B.postacie ? (await B.postacie.propozycje()).slice(0, 30) : [] }))()));
    app.post('/api/budowniczy/pokoj', (req, res) => odp(res, B.pokojDnia({ wymus: req.body?.wymus === true })));
    app.post('/api/budowniczy/dodatek', (req, res) => odp(res, B.dodatekDnia({ wymus: req.body?.wymus === true, swiat: req.body?.swiat ?? null, pokoj: req.body?.pokoj ?? null })));
    app.post('/api/budowniczy/postac', (req, res) => odp(res, B.postacTygodnia({ wymus: req.body?.wymus === true, swiat: req.body?.swiat ?? null, pokoj: req.body?.pokoj ?? null, rodzaj: req.body?.rodzaj ?? null })));
    app.post('/api/budowniczy/postac/:id/:akcja', (req, res) => odp(res, B.postacie ? B.postacie.decyduj(req.params.id, req.params.akcja, req.body ?? {}) : Promise.reject(Object.assign(new Error('postacie niepodpięte'), { kod: 501 }))));
    app.post('/api/budowniczy/:id/:akcja', (req, res) => odp(res, B.decyduj(req.params.id, req.params.akcja, req.body ?? {})));
}

/** Generator gry w osobnym procesie (node, kod .ts gry). */
export function generatorWProcesie({ node = process.execPath, skrypt, env = {} }) {
    const uruchom = (wejscie) => new Promise((ok, nie) => {
        const p = spawn(node, ['--no-warnings', skrypt], { env: { ...process.env, ...env }, windowsHide: true });
        let out = '', err = '';
        const t = setTimeout(() => { p.kill(); nie(new Error('generator nie odpowiedział w 60 s')); }, 60_000);
        p.stdout.on('data', (d) => { out += d; });
        p.stderr.on('data', (d) => { err += d; });
        p.on('error', (e) => { clearTimeout(t); nie(e); });
        p.on('close', (kod) => {
            clearTimeout(t);
            if (kod !== 0) return nie(new Error(`generator padł (${kod}): ${err.slice(-300)}`));
            try { ok(JSON.parse(out)); } catch { nie(new Error(`generator oddał nie-JSON: ${out.slice(0, 200)}`)); }
        });
        p.stdin.end(JSON.stringify(wejscie));
    });
    return {
        katalog: () => uruchom({ tryb: 'katalog' }), zbuduj: (o) => uruchom({ tryb: 'zbuduj', ...o }),
        // 🌐 {blueprint, ziarno, id, pl} → {ok, nakladka} — ten sam pokój po angielsku (proces EN, polskie hasła)
        nakladkaEn: (o) => uruchom({ tryb: 'nakladkaEn', jezyk: 'en', ...o }),
        // 📜🔮 ACH SQUER C: cechy przedmiotu z gry i walidacja zagadek/wróżb Stada (services/ArenaStada.js)
        arenaKatalog: () => uruchom({ tryb: 'arenaKatalog' }),
        arenaSprawdz: (paczka) => uruchom({ tryb: 'arenaSprawdz', paczka }),
    };
}

export default { utworzBudowniczego, zamontujTrasyBudowniczego, generatorWProcesie, promptPokoju, sprawdzProjekt, wyciagnijJson, ziarnoZ, tydzien, AUTOR };
